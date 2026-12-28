use std::collections::{HashMap, HashSet};

use crate::geometry::{
    get_notehead_stem_x, get_notehead_voices, get_system_geometry_at_x, get_system_voice_count,
    remove_staff_lines_for_guided_systems, voices_to_legacy_voice,
};
use crate::noteheads::{
    extract_guided_system_beams, rasterize_beam_spans_to_mask, to_raw_beam_span,
    RawDetectedBeamSpan,
};
use crate::preprocess::js_round;
use crate::stems_beams::is_system_polyphonic;
use crate::types::{
    ArcKind, ArcPlacement, BeamSide, GuidedArc, GuidedBarline, GuidedBeam, GuidedBeamSpan,
    GuidedNotehead, GuidedStaffSystem, StemDirection,
};

#[derive(Debug, Clone, Copy)]
struct ArcPt {
    x: i32,
    y_top: i32,
    y_bot: i32,
    y_mid: f64,
}

#[derive(Debug, Clone)]
struct ArcChain {
    start_x: i32,
    last_x: i32,
    last_y: f64,
    avg_h: f64,
    slope: f64,
    pts: Vec<ArcPt>,
}

#[derive(Debug, Clone, Copy)]
struct QuadFit {
    c0: f64,
    c1: f64,
    c2: f64,
    mid_x: f64,
    half_w: f64,
    rms: f64,
    max_err: f64,
}

impl QuadFit {
    #[inline]
    fn y_at(&self, x: f64) -> f64 {
        let u = (x - self.mid_x) / self.half_w;
        self.c0 + self.c1 * u + self.c2 * u * u
    }
}

fn fit_quadratic(pts: &[ArcPt]) -> Option<QuadFit> {
    if pts.len() < 6 {
        return None;
    }
    let x0 = pts[0].x as f64;
    let x1 = pts[pts.len() - 1].x as f64;
    let half_w = (x1 - x0) / 2.0;
    if half_w < 4.0 {
        return None;
    }
    let mid_x = (x0 + x1) / 2.0;

    // Normal equations for y = c0 + c1*u + c2*u^2 with u = (x - midX) / halfW in [-1, 1]
    let mut s0 = 0.0_f64;
    let mut s1 = 0.0_f64;
    let mut s2 = 0.0_f64;
    let mut s3 = 0.0_f64;
    let mut s4 = 0.0_f64;
    let mut sy = 0.0_f64;
    let mut suy = 0.0_f64;
    let mut su2y = 0.0_f64;
    for p in pts {
        let u = ((p.x as f64) - mid_x) / half_w;
        let u2 = u * u;
        s0 += 1.0;
        s1 += u;
        s2 += u2;
        s3 += u2 * u;
        s4 += u2 * u2;
        sy += p.y_mid;
        suy += u * p.y_mid;
        su2y += u2 * p.y_mid;
    }

    let mut m = [
        [s0, s1, s2, sy],
        [s1, s2, s3, suy],
        [s2, s3, s4, su2y],
    ];
    for col in 0..3 {
        let mut pivot = col;
        for r in (col + 1)..3 {
            if m[r][col].abs() > m[pivot][col].abs() {
                pivot = r;
            }
        }
        if m[pivot][col].abs() < 1e-8 {
            return None;
        }
        if pivot != col {
            m.swap(col, pivot);
        }
        let div = m[col][col];
        for c in col..4 {
            m[col][c] /= div;
        }
        for r in 0..3 {
            if r == col {
                continue;
            }
            let factor = m[r][col];
            for c in col..4 {
                m[r][c] -= factor * m[col][c];
            }
        }
    }

    let c0 = m[0][3];
    let c1 = m[1][3];
    let c2 = m[2][3];
    let y_at = |x: f64| -> f64 {
        let u = (x - mid_x) / half_w;
        c0 + c1 * u + c2 * u * u
    };

    let mut sum_sq = 0.0_f64;
    let mut max_err = 0.0_f64;
    for p in pts {
        let err = (p.y_mid - y_at(p.x as f64)).abs();
        sum_sq += err * err;
        if err > max_err {
            max_err = err;
        }
    }
    let rms = (sum_sq / (pts.len() as f64)).sqrt();
    Some(QuadFit {
        c0,
        c1,
        c2,
        mid_x,
        half_w,
        rms,
        max_err,
    })
}

#[derive(Debug, Clone, Copy)]
struct DetectedCurve {
    start_x: i32,
    start_y: f64,
    end_x: i32,
    end_y: f64,
    placement: ArcPlacement,
    bow: f64,
    rms: f64,
    span_x: i32,
    fit: QuadFit,
}

#[derive(Debug, Clone, Copy)]
struct AnchorPt {
    x: f64,
    y: f64,
}

pub fn detect_guided_step7_arcs(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    noteheads: &[GuidedNotehead],
    beams: &[GuidedBeam],
    existing_beam_spans: Option<&[GuidedBeamSpan]>,
) -> Vec<GuidedArc> {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let hu = height as usize;
    if w <= 0 || h <= 0 || bin.len() < wu * hu {
        return Vec::new();
    }

    let no_staff = remove_staff_lines_for_guided_systems(bin, width, height, systems);
    let mut beam_mask = vec![0u8; wu * hu];
    let mut raster_spans_by_sys: HashMap<String, Vec<RawDetectedBeamSpan>> = HashMap::new();

    if let Some(spans) = existing_beam_spans {
        rasterize_beam_spans_to_mask(&mut beam_mask, width, height, spans);
        for sys in systems {
            let sys_spans: Vec<RawDetectedBeamSpan> = spans
                .iter()
                .filter(|sp| sp.system_id == sys.id)
                .map(to_raw_beam_span)
                .collect();
            raster_spans_by_sys.insert(sys.id.clone(), sys_spans);
        }
    } else {
        for sys in systems {
            let start_geom = get_system_geometry_at_x(sys, sys.left_x);
            let scan_start = js_round(sys.left_x + start_geom.line_gap * 1.5).max(0.0);
            let spans = extract_guided_system_beams(
                &no_staff,
                Some(&mut beam_mask),
                width,
                height,
                sys,
                scan_start,
                sys.right_x,
            );
            raster_spans_by_sys.insert(sys.id.clone(), spans);
        }
    }

    let mut no_beam_no_staff = no_staff;
    for i in 0..beam_mask.len() {
        if beam_mask[i] == 1 {
            no_beam_no_staff[i] = 0;
        }
    }

    let mut arcs: Vec<GuidedArc> = Vec::new();

    for sys in systems {
        let mut sys_bars: Vec<&GuidedBarline> = barlines
            .iter()
            .filter(|b| b.system_id == sys.id)
            .collect();
        sys_bars.sort_by(|a, b| a.x.total_cmp(&b.x));

        let mut sys_notes: Vec<&GuidedNotehead> = noteheads
            .iter()
            .filter(|n| n.system_id == sys.id)
            .collect();
        sys_notes.sort_by(|a, b| a.x.total_cmp(&b.x));

        let sys_beams: Vec<&GuidedBeam> = beams
            .iter()
            .filter(|b| b.system_id == sys.id)
            .collect();

        let empty_spans: Vec<RawDetectedBeamSpan> = Vec::new();
        let sys_raster_spans = raster_spans_by_sys
            .get(&sys.id)
            .map(|v| v.as_slice())
            .unwrap_or(&empty_spans);

        if sys_notes.len() < 2 {
            continue;
        }

        let sys_ref_x = (sys.left_x + sys.right_x) / 2.0;
        let sys_ref_geom = get_system_geometry_at_x(sys, sys_ref_x);
        let mut upper_limit_y = 2i32;
        let mut lower_limit_y = h - 3;

        for other in systems {
            if other.id == sys.id {
                continue;
            }
            let other_geom = get_system_geometry_at_x(other, sys_ref_x);
            if other_geom.lines[4] < sys_ref_geom.lines[0] {
                let mid = ((other_geom.lines[4] + sys_ref_geom.lines[0]) / 2.0).floor() as i32;
                if mid > upper_limit_y {
                    upper_limit_y = mid;
                }
            } else if other_geom.lines[0] > sys_ref_geom.lines[4] {
                let mid = ((sys_ref_geom.lines[4] + other_geom.lines[0]) / 2.0).ceil() as i32;
                if mid < lower_limit_y {
                    lower_limit_y = mid;
                }
            }
        }

        let sys_notes_owned: Vec<GuidedNotehead> = sys_notes.iter().map(|&n| n.clone()).collect();
        let is_poly_sys =
            get_system_voice_count(Some(sys)) >= 2 && is_system_polyphonic(sys, &sys_notes_owned);

        let mut beam_by_up_note_id: HashMap<&str, &GuidedBeam> = HashMap::new();
        let mut beam_by_down_note_id: HashMap<&str, &GuidedBeam> = HashMap::new();
        for &bm in &sys_beams {
            let target_map = match bm.stem_side {
                BeamSide::Up => &mut beam_by_up_note_id,
                BeamSide::Down => &mut beam_by_down_note_id,
            };
            for id in &bm.note_ids {
                target_map.entry(id.as_str()).or_insert(bm);
            }
        }

        let mut arc_img = no_beam_no_staff.clone();
        let mut bridge_mask = vec![0u8; wu * hu];

        let erase_rect = |arc_img: &mut [u8],
                          bridge_mask: &mut [u8],
                          x0: f64,
                          y0: f64,
                          x1: f64,
                          y1: f64,
                          mark_bridge: bool| {
            let ix0 = (x0.floor() as i32).max(0);
            let ix1 = (x1.ceil() as i32).min(w - 1);
            let iy0 = (y0.floor() as i32).max(0);
            let iy1 = (y1.ceil() as i32).min(h - 1);
            if ix1 < ix0 || iy1 < iy0 {
                return;
            }
            for y in iy0..=iy1 {
                let row = (y as usize) * wu;
                for x in ix0..=ix1 {
                    let idx = row + (x as usize);
                    arc_img[idx] = 0;
                    if mark_bridge {
                        bridge_mask[idx] = 1;
                    }
                }
            }
        };

        let erase_ellipse =
            |arc_img: &mut [u8], bridge_mask: &mut [u8], cx: f64, cy: f64, rx: f64, ry: f64| {
                let ix0 = ((cx - rx).floor() as i32).max(0);
                let ix1 = ((cx + rx).ceil() as i32).min(w - 1);
                let iy0 = ((cy - ry).floor() as i32).max(0);
                let iy1 = ((cy + ry).ceil() as i32).min(h - 1);
                if ix1 < ix0 || iy1 < iy0 {
                    return;
                }
                let inv_rx2 = 1.0 / (rx * rx).max(1.0);
                let inv_ry2 = 1.0 / (ry * ry).max(1.0);
                for y in iy0..=iy1 {
                    let dy = (y as f64) - cy;
                    let dy2 = dy * dy * inv_ry2;
                    let row = (y as usize) * wu;
                    for x in ix0..=ix1 {
                        let dx = (x as f64) - cx;
                        let dx2 = dx * dx * inv_rx2;
                        if dx2 + dy2 <= 1.0 {
                            let idx = row + (x as usize);
                            arc_img[idx] = 0;
                            bridge_mask[idx] = 1;
                        }
                    }
                }
            };

        for &nh in &sys_notes {
            let g = get_system_geometry_at_x(sys, nh.x).line_gap;
            erase_ellipse(&mut arc_img, &mut bridge_mask, nh.x, nh.y, g * 0.66, g * 0.52);
            if nh.dots > 0 {
                erase_rect(
                    &mut arc_img,
                    &mut bridge_mask,
                    nh.x + g * 0.65,
                    nh.y - g * 0.45,
                    nh.x + g * (0.95 + (nh.dots as f64) * 0.55),
                    nh.y + g * 0.45,
                    true,
                );
            }
            if matches!(nh.stem_direction, StemDirection::Up | StemDirection::Both) {
                let sx = get_notehead_stem_x(nh, BeamSide::Up, g);
                let half_w = (1.8_f64).max(g * 0.17);
                erase_rect(
                    &mut arc_img,
                    &mut bridge_mask,
                    sx - half_w,
                    nh.y - nh.stem_length - g * 0.08,
                    sx + half_w,
                    nh.y,
                    true,
                );
            }
            if matches!(nh.stem_direction, StemDirection::Down | StemDirection::Both) {
                let sx = get_notehead_stem_x(nh, BeamSide::Down, g);
                let d_len = if nh.stem_direction == StemDirection::Both {
                    nh.down_stem_length.unwrap_or(nh.stem_length)
                } else {
                    nh.stem_length
                };
                let half_w = (1.8_f64).max(g * 0.17);
                erase_rect(
                    &mut arc_img,
                    &mut bridge_mask,
                    sx - half_w,
                    nh.y,
                    sx + half_w,
                    nh.y + d_len + g * 0.08,
                    true,
                );
            }
        }

        for &bm in &sys_beams {
            let g = get_system_geometry_at_x(sys, (bm.start_x + bm.end_x) / 2.0).line_gap;
            let span = (bm.end_x - bm.start_x).max(1.0);
            let pad_a = if bm.stem_side == BeamSide::Down && bm.beam_level >= 2 {
                g * 0.8
            } else {
                g * 0.25
            };
            let pad_b = if bm.stem_side == BeamSide::Up && bm.beam_level >= 2 {
                g * 0.8
            } else {
                g * 0.25
            };
            let x0 = ((bm.start_x.min(bm.end_x) - g * 0.15).floor() as i32).max(0);
            let x1 = ((bm.start_x.max(bm.end_x) + g * 0.15).ceil() as i32).min(w - 1);
            if x1 < x0 {
                continue;
            }
            for x in x0..=x1 {
                let t = (((x as f64) - bm.start_x) / span).clamp(0.0, 1.0);
                let by = bm.start_y + (bm.end_y - bm.start_y) * t;
                let iy0 = ((by - pad_a).floor() as i32).max(0);
                let iy1 = ((by + pad_b).ceil() as i32).min(h - 1);
                if iy1 < iy0 {
                    continue;
                }
                let xu = x as usize;
                for y in iy0..=iy1 {
                    arc_img[(y as usize) * wu + xu] = 0;
                }
            }
        }

        for span in sys_raster_spans {
            let g = get_system_geometry_at_x(sys, (span.start_x + span.end_x) / 2.0).line_gap;
            let pad = (2.2_f64)
                .max(span.mean_thickness * 0.65)
                .max(g * 0.22);
            let x0 = ((span.start_x - 1.0).floor() as i32).max(0);
            let x1 = ((span.end_x + 1.0).ceil() as i32).min(w - 1);
            if x1 < x0 {
                continue;
            }
            for x in x0..=x1 {
                let by = span.y_at_x(x as f64);
                let iy0 = ((by - pad).floor() as i32).max(0);
                let iy1 = ((by + pad).ceil() as i32).min(h - 1);
                if iy1 < iy0 {
                    continue;
                }
                let xu = x as usize;
                for y in iy0..=iy1 {
                    arc_img[(y as usize) * wu + xu] = 0;
                }
            }
        }

        for &bar in &sys_bars {
            let g = get_system_geometry_at_x(sys, bar.x).line_gap;
            let half_w = (2.0_f64).max(g * 0.24);
            erase_rect(
                &mut arc_img,
                &mut bridge_mask,
                bar.x - half_w,
                (upper_limit_y.max(0)) as f64,
                bar.x + half_w,
                (lower_limit_y.min(h - 1)) as f64,
                true,
            );
        }

        // Bottom-up extraction of thin curved horizontal chains across the system content area
        let first_note_x = sys_notes[0].x;
        let scan_start = ((first_note_x - sys_ref_geom.line_gap * 1.2).floor() as i32).max(1);
        let scan_end = ((sys.right_x - 1.0).ceil() as i32).min(w - 2);
        let max_run_h = ((sys_ref_geom.line_gap * 0.42).ceil() as i32).max(3);
        let max_gap_general = 3i32;
        let max_gap_bridge = (js_round(sys_ref_geom.line_gap * 0.95) as i32).max(7);

        let mut active: Vec<ArcChain> = Vec::new();
        let mut finished: Vec<ArcChain> = Vec::new();

        let step_y = (js_round(sys_ref_geom.line_gap * 0.22) as i32).max(2);
        let has_bridge_between = |x_from: i32, x_to: i32, y_est: f64| -> bool {
            let y_base = js_round(y_est) as i32;
            for bx in (x_from + 1)..x_to {
                if bx < 0 || bx >= w {
                    continue;
                }
                let bxu = bx as usize;
                for dy in -step_y..=step_y {
                    let by = y_base + dy;
                    if by >= 0 && by < h && bridge_mask[(by as usize) * wu + bxu] == 1 {
                        return true;
                    }
                }
            }
            false
        };

        for x in scan_start..=scan_end {
            let geom = get_system_geometry_at_x(sys, x as f64);
            let y_scan0 = upper_limit_y.max((geom.top_y - geom.line_gap * 4.2).floor() as i32);
            let y_scan1 = lower_limit_y.min((geom.bottom_y + geom.line_gap * 4.2).ceil() as i32);

            let mut runs: Vec<ArcPt> = Vec::new();
            let xu = x as usize;
            let mut y = y_scan0;
            while y <= y_scan1 {
                if y >= 0 && y < h && arc_img[(y as usize) * wu + xu] == 1 {
                    let r_top = y;
                    while y <= y_scan1 && y >= 0 && y < h && arc_img[(y as usize) * wu + xu] == 1 {
                        y += 1;
                    }
                    let r_bot = y - 1;
                    let run_h = r_bot - r_top + 1;
                    if run_h >= 1 && run_h <= max_run_h {
                        runs.push(ArcPt {
                            x,
                            y_top: r_top,
                            y_bot: r_bot,
                            y_mid: ((r_top + r_bot) as f64) / 2.0,
                        });
                    }
                } else {
                    y += 1;
                }
            }

            let mut still_active: Vec<ArcChain> = Vec::with_capacity(active.len());
            for ch in active.drain(..) {
                if x - ch.last_x > max_gap_bridge {
                    finished.push(ch);
                } else {
                    still_active.push(ch);
                }
            }
            active = still_active;

            let mut matched = vec![false; active.len()];
            let mut new_chains: Vec<ArcChain> = Vec::new();
            for run in runs {
                let mut best_idx: Option<usize> = None;
                let mut best_score = f64::INFINITY;
                for (ch_idx, ch) in active.iter().enumerate() {
                    if matched[ch_idx] || x <= ch.last_x {
                        continue;
                    }
                    let dx = (x - ch.last_x) as f64;
                    let exp_y = ch.last_y + ch.slope * dx;
                    let dy = (run.y_mid - exp_y).abs();
                    let allowed_gap = x - ch.last_x <= max_gap_general
                        || has_bridge_between(ch.last_x, x, (ch.last_y + run.y_mid) / 2.0);
                    if !allowed_gap {
                        continue;
                    }
                    let max_dy = (3.2_f64).max(geom.line_gap * 0.38 + dx * 0.2);
                    if dy <= max_dy && dy < best_score {
                        best_score = dy;
                        best_idx = Some(ch_idx);
                    }
                }

                if let Some(ch_idx) = best_idx {
                    matched[ch_idx] = true;
                    let ch = &mut active[ch_idx];
                    let dx = (x - ch.last_x) as f64;
                    let inst_slope = ((run.y_mid - ch.last_y) / dx).clamp(-1.15, 1.15);
                    ch.slope = if ch.pts.len() <= 2 {
                        inst_slope * 0.7
                    } else {
                        ch.slope * 0.65 + inst_slope * 0.35
                    };
                    let run_h = (run.y_bot - run.y_top + 1) as f64;
                    ch.avg_h = ch.avg_h * 0.78 + run_h * 0.22;
                    ch.last_x = x;
                    ch.last_y = run.y_mid;
                    ch.pts.push(run);
                } else {
                    new_chains.push(ArcChain {
                        start_x: x,
                        last_x: x,
                        last_y: run.y_mid,
                        avg_h: (run.y_bot - run.y_top + 1) as f64,
                        slope: 0.0,
                        pts: vec![run],
                    });
                }
            }
            active.extend(new_chains);
        }
        finished.extend(active);

        // Merge split halves of a long slur separated by a wide stem/barline/notehead crossing
        let min_merge_frag = (js_round(sys_ref_geom.line_gap * 0.45) as i32).max(5);
        let mut candidates: Vec<ArcChain> = finished
            .into_iter()
            .filter(|ch| ch.last_x - ch.start_x + 1 >= min_merge_frag && ch.pts.len() >= 4)
            .collect();
        candidates.sort_by_key(|a| a.start_x);

        let mut merged_chains: Vec<ArcChain> = Vec::new();
        let mut consumed = vec![false; candidates.len()];
        for i in 0..candidates.len() {
            if consumed[i] {
                continue;
            }
            let mut cur = candidates[i].clone();
            let mut did_merge = true;
            while did_merge {
                did_merge = false;
                let mut best_idx: Option<usize> = None;
                let mut best_rms = f64::INFINITY;
                for j in (i + 1)..candidates.len() {
                    if consumed[j] {
                        continue;
                    }
                    let nxt = &candidates[j];
                    let gap_x = (nxt.start_x - cur.last_x) as f64;
                    if gap_x < -2.0 || gap_x > sys_ref_geom.line_gap * 1.6 {
                        continue;
                    }
                    let max_dy = sys_ref_geom.line_gap * 1.1;
                    if (nxt.pts[0].y_mid - cur.last_y).abs() > max_dy {
                        continue;
                    }
                    let mut combined_pts = Vec::with_capacity(cur.pts.len() + nxt.pts.len());
                    combined_pts.extend_from_slice(&cur.pts);
                    combined_pts.extend_from_slice(&nxt.pts);
                    combined_pts.sort_by_key(|p| p.x);
                    let Some(fit) = fit_quadratic(&combined_pts) else {
                        continue;
                    };
                    if fit.c2.abs() >= (2.0_f64).max(sys_ref_geom.line_gap * 0.18)
                        && fit.rms <= (1.8_f64).max(sys_ref_geom.line_gap * 0.16)
                        && fit.rms < best_rms
                    {
                        best_rms = fit.rms;
                        best_idx = Some(j);
                    }
                }
                if let Some(bj) = best_idx {
                    let nxt = &candidates[bj];
                    let mut combined_pts = Vec::with_capacity(cur.pts.len() + nxt.pts.len());
                    combined_pts.extend_from_slice(&cur.pts);
                    combined_pts.extend_from_slice(&nxt.pts);
                    combined_pts.sort_by_key(|p| p.x);
                    cur = ArcChain {
                        start_x: combined_pts[0].x,
                        last_x: combined_pts[combined_pts.len() - 1].x,
                        last_y: combined_pts[combined_pts.len() - 1].y_mid,
                        avg_h: (cur.avg_h + nxt.avg_h) / 2.0,
                        slope: nxt.slope,
                        pts: combined_pts,
                    };
                    consumed[bj] = true;
                    did_merge = true;
                }
            }
            merged_chains.push(cur);
        }

        // Validate extracted curves via normalized quadratic fit
        let mut curves: Vec<DetectedCurve> = Vec::new();
        for ch in &merged_chains {
            let span_x = ch.last_x - ch.start_x + 1;
            let mid_x = ((ch.start_x + ch.last_x) as f64) / 2.0;
            let g_mid = get_system_geometry_at_x(sys, mid_x).line_gap;
            if (span_x as f64) < (10.0_f64).max(g_mid * 1.05) {
                continue;
            }
            if (ch.pts.len() as f64) / (span_x as f64) < 0.42 {
                continue;
            }
            if ch.avg_h > (3.1_f64).max(g_mid * 0.36) {
                continue;
            }

            let Some(fit) = fit_quadratic(&ch.pts) else {
                continue;
            };

            let bow = fit.c2.abs();
            if bow < (2.2_f64).max(g_mid * 0.22) || bow > (36.0_f64).max(g_mid * 3.4) {
                continue;
            }
            if fit.rms > (1.85_f64).max(g_mid * 0.16) || fit.max_err > (3.8_f64).max(g_mid * 0.34) {
                continue;
            }
            if bow / (0.4_f64).max(fit.rms) < 2.2 {
                continue;
            }

            let start_y = fit.y_at(ch.start_x as f64);
            let end_y = fit.y_at(ch.last_x as f64);
            if (end_y - start_y).abs() / (span_x as f64) > 0.85 {
                continue;
            }

            let mut has_left = false;
            let mut has_apex = false;
            let mut has_right = false;
            for p in &ch.pts {
                let u = ((p.x as f64) - fit.mid_x) / fit.half_w;
                if u <= -0.28 {
                    has_left = true;
                } else if u >= 0.28 {
                    has_right = true;
                } else {
                    has_apex = true;
                }
            }
            if !has_left || !has_apex || !has_right {
                continue;
            }

            let placement = if fit.c2 > 0.0 {
                ArcPlacement::Above
            } else {
                ArcPlacement::Below
            };
            curves.push(DetectedCurve {
                start_x: ch.start_x,
                start_y,
                end_x: ch.last_x,
                end_y,
                placement,
                bow,
                rms: fit.rms,
                span_x,
                fit,
            });
        }

        // Deduplicate overlapping detected curves (keep longer / tighter fit)
        curves.sort_by(|a, b| b.span_x.cmp(&a.span_x).then_with(|| a.rms.total_cmp(&b.rms)));
        let mut dedup_curves: Vec<DetectedCurve> = Vec::new();
        for c in curves {
            let overlaps = dedup_curves.iter().any(|k| {
                if k.placement != c.placement {
                    return false;
                }
                let ov = k.end_x.min(c.end_x) - k.start_x.max(c.start_x);
                if (ov as f64) < (k.span_x.min(c.span_x) as f64) * 0.6 {
                    return false;
                }
                let test_x = ((k.start_x.max(c.start_x) + k.end_x.min(c.end_x)) as f64) / 2.0;
                let g = get_system_geometry_at_x(sys, test_x).line_gap;
                (k.fit.y_at(test_x) - c.fit.y_at(test_x)).abs() < g * 0.65
            });
            if !overlaps {
                dedup_curves.push(c);
            }
        }

        let get_note_anchor_candidates =
            |nh: &GuidedNotehead, placement: ArcPlacement| -> Vec<AnchorPt> {
                let g_nh = get_system_geometry_at_x(sys, nh.x).line_gap;
                let dir = if placement == ArcPlacement::Above {
                    -1.0
                } else {
                    1.0
                };
                let mut out = vec![AnchorPt {
                    x: nh.x,
                    y: nh.y + dir * g_nh * 0.62,
                }];
                let bm_ref = if placement == ArcPlacement::Above {
                    beam_by_up_note_id.get(nh.id.as_str()).copied()
                } else {
                    beam_by_down_note_id.get(nh.id.as_str()).copied()
                };
                if let Some(bm) = bm_ref {
                    let side = if placement == ArcPlacement::Above {
                        BeamSide::Up
                    } else {
                        BeamSide::Down
                    };
                    let sx = get_notehead_stem_x(nh, side, g_nh);
                    let sp = bm.end_x - bm.start_x;
                    let t = if sp.abs() > 1.0 {
                        (sx - bm.start_x) / sp
                    } else {
                        0.0
                    };
                    let by = bm.start_y + (bm.end_y - bm.start_y) * t;
                    out.push(AnchorPt {
                        x: sx,
                        y: by + dir * g_nh * 0.32,
                    });
                } else if placement == ArcPlacement::Above
                    && matches!(nh.stem_direction, StemDirection::Up | StemDirection::Both)
                {
                    out.push(AnchorPt {
                        x: get_notehead_stem_x(nh, BeamSide::Up, g_nh),
                        y: nh.y - nh.stem_length - g_nh * 0.18,
                    });
                } else if placement == ArcPlacement::Below
                    && matches!(nh.stem_direction, StemDirection::Down | StemDirection::Both)
                {
                    let d_len = if nh.stem_direction == StemDirection::Both {
                        nh.down_stem_length.unwrap_or(nh.stem_length)
                    } else {
                        nh.stem_length
                    };
                    out.push(AnchorPt {
                        x: get_notehead_stem_x(nh, BeamSide::Down, g_nh),
                        y: nh.y + d_len + g_nh * 0.18,
                    });
                }
                out
            };

        let mut used_pairs: HashSet<String> = HashSet::new();

        for curve in &dedup_curves {
            let g_start = get_system_geometry_at_x(sys, curve.start_x as f64).line_gap;
            let g_end = get_system_geometry_at_x(sys, curve.end_x as f64).line_gap;

            let mut best_start: Option<(&GuidedNotehead, f64)> = None;
            let mut best_end: Option<(&GuidedNotehead, f64)> = None;

            for &nh in &sys_notes {
                let anchors = get_note_anchor_candidates(nh, curve.placement);
                let nh_voices = get_notehead_voices(nh);
                let voice_bonus = if !is_poly_sys {
                    0.0
                } else if curve.placement == ArcPlacement::Above
                    && nh_voices.iter().any(|&v| v == 1 || v == 3)
                {
                    -0.35 * g_start
                } else if curve.placement == ArcPlacement::Below
                    && nh_voices.iter().any(|&v| v == 2 || v == 4)
                {
                    -0.35 * g_start
                } else {
                    0.0
                };

                for anc in anchors {
                    let dx_s = (anc.x - (curve.start_x as f64)).abs();
                    let dy_s = (anc.y - curve.start_y).abs();
                    if dx_s <= g_start * 2.2 && dy_s <= g_start * 2.15 {
                        let cost = (dx_s * 1.1).hypot(dy_s) + voice_bonus;
                        if best_start.map_or(true, |(_, c)| cost < c) {
                            best_start = Some((nh, cost));
                        }
                    }

                    let dx_e = (anc.x - (curve.end_x as f64)).abs();
                    let dy_e = (anc.y - curve.end_y).abs();
                    if dx_e <= g_end * 2.2 && dy_e <= g_end * 2.15 {
                        let cost = (dx_e * 1.1).hypot(dy_e) + voice_bonus;
                        if best_end.map_or(true, |(_, c)| cost < c) {
                            best_end = Some((nh, cost));
                        }
                    }
                }
            }

            let (Some((a, _)), Some((b, _))) = (best_start, best_end) else {
                continue;
            };
            if a.id == b.id || b.x - a.x < g_start * 0.4 {
                continue;
            }

            let placement_str = match curve.placement {
                ArcPlacement::Above => "above",
                ArcPlacement::Below => "below",
            };
            let pair_key = format!("{}|{}|{}", a.id, b.id, placement_str);
            if !used_pairs.insert(pair_key) {
                continue;
            }

            let bars_between = sys_bars
                .iter()
                .filter(|bar| bar.x > a.x + 2.0 && bar.x < b.x - 2.0)
                .count();
            let a_voices = get_notehead_voices(a);
            let b_voices = get_notehead_voices(b);
            let shared_voices: Vec<u8> = a_voices
                .iter()
                .copied()
                .filter(|v| b_voices.contains(v))
                .collect();
            let resolved_voices: Vec<u8> = if !shared_voices.is_empty() {
                shared_voices
            } else if is_poly_sys {
                if curve.placement == ArcPlacement::Below {
                    vec![2]
                } else {
                    vec![1]
                }
            } else {
                vec![*a_voices.first().unwrap_or(&1)]
            };
            let voice = voices_to_legacy_voice(&resolved_voices);

            let intervening_different_pitch = sys_notes.iter().any(|&mid| {
                mid.x > a.x + g_start * 0.5
                    && mid.x < b.x - g_end * 0.5
                    && mid.staff_pos != a.staff_pos
                    && (!is_poly_sys
                        || get_notehead_voices(mid)
                            .iter()
                            .any(|mv| resolved_voices.contains(mv)))
            });
            let kind = if a.staff_pos == b.staff_pos
                && bars_between <= 1
                && !intervening_different_pitch
                && (b.x - a.x).abs() <= g_start * 10.5
            {
                ArcKind::Tie
            } else {
                ArcKind::Slur
            };

            arcs.push(GuidedArc {
                id: format!("arc-{}-{}", sys.id, arcs.len() + 1),
                system_id: sys.id.clone(),
                kind,
                start_note_id: a.id.clone(),
                end_note_id: b.id.clone(),
                placement: curve.placement,
                arch_height: (js_round(curve.bow) as i32).max(8) as f64,
                voice: Some(voice),
                voices: Some(resolved_voices),
            });
        }
    }

    arcs
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{LocalAccidental, NoteType, NoteheadFill, Pitch, PitchStep, VoiceAssignment};

    fn sample_system() -> GuidedStaffSystem {
        GuidedStaffSystem {
            id: "sys-1".to_string(),
            left_x: 20.0,
            right_x: 380.0,
            left_top_y: 80.0,
            left_bottom_y: 120.0,
            right_top_y: 80.0,
            right_bottom_y: 120.0,
            line_thickness: 1.5,
            accolade_index: Some(1),
            track_index: Some(1),
            part_name: None,
            part_abbreviation: None,
            transpose: None,
            midi_program: None,
            staff_group_type: None,
            grand_staff_group_id: None,
            voice_count: Some(1),
            chords_enabled: None,
            lyrics_enabled: None,
        }
    }

    fn make_note(id: &str, x: f64, y: f64, staff_pos: i32) -> GuidedNotehead {
        GuidedNotehead {
            id: id.to_string(),
            system_id: "sys-1".to_string(),
            x,
            y,
            fill: NoteheadFill::Filled,
            staff_pos,
            preliminary_pitch: Pitch {
                step: PitchStep::G,
                alter: Some(0),
                octave: 4,
            },
            stem_direction: StemDirection::Up,
            stem_length: 30.0,
            beam_level: 0,
            up_stem_side: None,
            down_stem_side: None,
            down_stem_length: None,
            down_beam_level: None,
            dots: 0,
            note_type: NoteType::Quarter,
            duration_beats: 1.0,
            local_accidental: LocalAccidental::None,
            final_pitch: None,
            voice: Some(VoiceAssignment::Single(1)),
            voices: Some(vec![1]),
        }
    }

    #[test]
    fn detects_below_tie_between_equal_pitch_noteheads() {
        let width = 400u32;
        let height = 200u32;
        let mut bin = vec![0u8; (width * height) as usize];
        let sys = sample_system();

        // Draw 5 staff lines
        for i in 0..5 {
            let y = 80 + i * 10;
            for x in 20..=380 {
                bin[y * width as usize + x] = 1;
            }
        }

        // Draw curved tie below from x=110 to x=190 peaking downward at y=132
        for x in 110..=190 {
            let u = ((x as f64) - 150.0) / 40.0;
            let y_f = 132.0 - 10.0 * u * u;
            let y = y_f.round() as usize;
            bin[y * width as usize + x] = 1;
            bin[(y + 1) * width as usize + x] = 1;
        }

        let n1 = make_note("nh-1", 108.0, 110.0, 2);
        let n2 = make_note("nh-2", 192.0, 110.0, 2);
        let arcs = detect_guided_step7_arcs(&bin, width, height, &[sys], &[], &[n1, n2], &[], Some(&[]));

        assert_eq!(arcs.len(), 1);
        assert_eq!(arcs[0].kind, ArcKind::Tie);
        assert_eq!(arcs[0].placement, ArcPlacement::Below);
        assert_eq!(arcs[0].start_note_id, "nh-1");
        assert_eq!(arcs[0].end_note_id, "nh-2");
    }
}
