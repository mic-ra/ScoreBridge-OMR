use std::collections::{HashMap, HashSet};

use crate::geometry::{
    count_region_ink, get_system_geometry_at_x, recompute_guided_noteheads,
    remove_staff_lines_for_guided_systems, staff_pos_to_pitch, staff_pos_to_y, y_to_staff_pos,
};
use crate::header::{mask_confirmed_header_regions, resolve_guided_content_start_x};
use crate::preprocess::js_round;
use crate::types::{
    BarlineKind, ClefType, GuidedBarline, GuidedBeamSpan, GuidedClefItem, GuidedKeySignatureBox,
    GuidedLedgerLine, GuidedNotehead, GuidedStaffSystem, GuidedTimeSignature, LocalAccidental,
    NoteType, NoteheadFill, StemDirection,
};

pub const LEDGER_SCAN_STAFF_POSITIONS: [i32; 6] = [-6, -4, -2, 10, 12, 14];

#[derive(Debug, Clone, PartialEq)]
pub struct StemDetection {
    pub has_stem: bool,
    pub direction: StemDirection,
    pub stem_length: f64,
    pub tip_y: f64,
    pub stem_x: f64,
    pub down_stem_length: Option<f64>,
    pub down_tip_y: Option<f64>,
    pub down_stem_x: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RawDetectedBeamSpan {
    pub start_x: f64,
    pub end_x: f64,
    pub start_y: f64,
    pub end_y: f64,
    pub mean_thickness: f64,
    pub slope: f64,
    pub intercept: f64,
}

impl RawDetectedBeamSpan {
    #[inline]
    pub fn y_at_x(&self, x: f64) -> f64 {
        self.intercept + self.slope * x
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct NoteheadsResult {
    pub noteheads: Vec<GuidedNotehead>,
    pub ledger_lines: Vec<GuidedLedgerLine>,
    pub beam_spans: Vec<GuidedBeamSpan>,
}

pub fn has_vertical_stem(
    no_staff: &[u8],
    width: u32,
    height: u32,
    cx: f64,
    cy: f64,
    line_gap: f64,
) -> StemDetection {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let cy_int = js_round(cy) as i32;
    if w <= 0 || h <= 0 || cy_int < 0 || cy_int >= h {
        return StemDetection {
            has_stem: false,
            direction: StemDirection::None,
            stem_length: 0.0,
            tip_y: cy,
            stem_x: cx,
            down_stem_length: None,
            down_tip_y: None,
            down_stem_x: None,
        };
    }

    let min_stem_len = js_round(line_gap * 1.75) as i32;
    let max_stem_scan = js_round(line_gap * 5.2) as i32;
    let start_tolerance = 5i32.max(js_round(line_gap * 0.55) as i32);
    let max_gap = 3i32.min(2i32.max(js_round(line_gap * 0.18) as i32));
    let max_drift = 2i32.max(js_round(line_gap * 0.2) as i32);

    let pixel_on = |y: i32, x: i32| -> bool {
        if y < 0 || y >= h || x < 0 || x >= w {
            return false;
        }
        let idx = (y as usize) * wu + (x as usize);
        idx < no_staff.len() && no_staff[idx] == 1
    };

    let trace_stem_side = |band_start: i32, band_end: i32, dir_sign: i32| -> (i32, i32, i32) {
        let x_min_bound = 0i32.max(band_start - 1);
        let x_max_bound = (w - 1).min(band_end + 1);
        let mut best_len = 0i32;
        let mut best_ink = 0i32;
        let mut best_tip_x = band_start;

        let loop_start = band_start.max(0);
        let loop_end = band_end.min(w - 1);
        if loop_start <= loop_end {
            for x0 in loop_start..=loop_end {
                let mut cur_x = x0;
                let mut started = false;
                let mut first_ink_dy = 0i32;
                let mut last_ink_dy = 0i32;
                let mut ink_count = 0i32;
                let mut gap_run = 0i32;
                let mut tip_x = x0;

                for dy in 2..=max_stem_scan {
                    let y = cy_int + dir_sign * dy;
                    if y < 0 || y >= h {
                        break;
                    }

                    let mut hit = false;
                    let mut next_x = cur_x;
                    if pixel_on(y, cur_x) {
                        hit = true;
                    } else if started {
                        let y_next = y + dir_sign;
                        let has_next_y = y_next >= 0 && y_next < h;
                        let mut best_cand_score = -1i32;
                        for step in [-1i32, 1i32] {
                            let cand_x = cur_x + step;
                            if cand_x < x_min_bound || cand_x > x_max_bound {
                                continue;
                            }
                            if (cand_x - x0).abs() > max_drift {
                                continue;
                            }
                            if !pixel_on(y, cand_x) {
                                continue;
                            }
                            let continues_next = if has_next_y && pixel_on(y_next, cand_x) {
                                2
                            } else {
                                0
                            };
                            let close_to_base = if (cand_x - x0).abs() <= (cur_x - x0).abs() {
                                1
                            } else {
                                0
                            };
                            let score = continues_next + close_to_base;
                            if score > best_cand_score {
                                best_cand_score = score;
                                next_x = cand_x;
                                hit = true;
                            }
                        }
                    }

                    if hit {
                        cur_x = next_x;
                        if !started {
                            started = true;
                            first_ink_dy = dy;
                            ink_count = 1;
                        } else {
                            ink_count += 1;
                        }
                        last_ink_dy = dy;
                        tip_x = cur_x;
                        gap_run = 0;
                    } else if !started {
                        if dy >= start_tolerance {
                            break;
                        }
                    } else {
                        gap_run += 1;
                        if ink_count <= 3 {
                            if dy < start_tolerance {
                                started = false;
                                first_ink_dy = 0;
                                last_ink_dy = 0;
                                ink_count = 0;
                                gap_run = 0;
                                cur_x = x0;
                            } else {
                                break;
                            }
                        } else if gap_run > max_gap {
                            break;
                        }
                    }
                }

                if started && last_ink_dy >= min_stem_len && ink_count >= min_stem_len {
                    let active_span = (last_ink_dy - first_ink_dy + 1).max(1);
                    if (ink_count as f64) / (active_span as f64) >= 0.65
                        && (ink_count > best_ink
                            || (ink_count == best_ink && last_ink_dy > best_len))
                    {
                        best_ink = ink_count;
                        best_len = last_ink_dy;
                        best_tip_x = tip_x;
                    }
                }
            }
        }

        (
            best_len,
            best_ink,
            if best_len > 0 { best_tip_x } else { band_start },
        )
    };

    let right_x_start = js_round(cx + line_gap * 0.25) as i32;
    let right_x_end = js_round(cx + line_gap * 0.8) as i32;
    let (up_len, _up_ink, up_tip_x) = trace_stem_side(right_x_start, right_x_end, -1);

    let left_x_start = js_round(cx - line_gap * 0.8) as i32;
    let left_x_end = js_round(cx - line_gap * 0.25) as i32;
    let (down_len, _down_ink, down_tip_x) = trace_stem_side(left_x_start, left_x_end, 1);

    let has_up = up_len >= min_stem_len;
    let has_down = down_len >= min_stem_len;

    if has_up && has_down {
        StemDetection {
            has_stem: true,
            direction: StemDirection::Both,
            stem_length: up_len as f64,
            tip_y: (cy_int - up_len).max(0) as f64,
            stem_x: up_tip_x as f64,
            down_stem_length: Some(down_len as f64),
            down_tip_y: Some((cy_int + down_len).min(h - 1) as f64),
            down_stem_x: Some(down_tip_x as f64),
        }
    } else if has_up {
        StemDetection {
            has_stem: true,
            direction: StemDirection::Up,
            stem_length: up_len as f64,
            tip_y: (cy_int - up_len).max(0) as f64,
            stem_x: up_tip_x as f64,
            down_stem_length: None,
            down_tip_y: None,
            down_stem_x: None,
        }
    } else if has_down {
        StemDetection {
            has_stem: true,
            direction: StemDirection::Down,
            stem_length: down_len as f64,
            tip_y: (cy_int + down_len).min(h - 1) as f64,
            stem_x: down_tip_x as f64,
            down_stem_length: None,
            down_tip_y: None,
            down_stem_x: None,
        }
    } else {
        StemDetection {
            has_stem: false,
            direction: StemDirection::None,
            stem_length: 0.0,
            tip_y: cy,
            stem_x: cx,
            down_stem_length: None,
            down_tip_y: None,
            down_stem_x: None,
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct BeamPoint {
    x: i32,
    y_top: i32,
    y_bot: i32,
}

#[derive(Debug, Clone)]
struct BeamChain {
    start_x: i32,
    last_x: i32,
    last_y: f64,
    avg_h: f64,
    slope: f64,
    pts: Vec<BeamPoint>,
}

#[derive(Debug, Clone, Copy)]
struct BeamRun {
    y_top: i32,
    y_bot: i32,
    h: i32,
    y_mid: f64,
}

pub fn extract_guided_system_beams(
    no_staff: &[u8],
    mut beam_mask: Option<&mut [u8]>,
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    x_start: f64,
    x_end: f64,
) -> Vec<RawDetectedBeamSpan> {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return Vec::new();
    }
    let wu = width as usize;

    let mid_geom = get_system_geometry_at_x(sys, (x_start + x_end) / 2.0);
    let line_gap = mid_geom.line_gap;
    let min_h = (3.0f64).max(js_round(line_gap * 0.26)) as i32;
    let max_h = ((min_h + 2) as f64).max(js_round(line_gap * 0.92)) as i32;
    let max_bridge_gap = (4.0f64).max(js_round(line_gap * 0.42)) as i32;
    let min_span = (10.0f64).max(js_round(line_gap * 1.48)) as i32;
    let min_pts = (8.0f64).max(js_round(line_gap * 0.92)) as usize;

    let mut active: Vec<BeamChain> = Vec::new();
    let mut finished: Vec<BeamChain> = Vec::new();

    let scan_start = (x_start.floor() as i32).max(0);
    let scan_end = (x_end.ceil() as i32).min(w - 1);

    for x in scan_start..=scan_end {
        let geom = get_system_geometry_at_x(sys, x as f64);
        let y_scan0 = ((geom.top_y - geom.line_gap * 3.8).floor() as i32).max(0);
        let y_scan1 = ((geom.bottom_y + geom.line_gap * 3.8).ceil() as i32).min(h - 1);
        let xu = x as usize;

        let mut runs: Vec<BeamRun> = Vec::new();
        let mut y = y_scan0;
        while y <= y_scan1 {
            if no_staff[(y as usize) * wu + xu] == 1 {
                let r_top = y;
                while y <= y_scan1 && no_staff[(y as usize) * wu + xu] == 1 {
                    y += 1;
                }
                let r_bot = y - 1;
                let run_h = r_bot - r_top + 1;
                if run_h >= min_h && run_h <= max_h {
                    runs.push(BeamRun {
                        y_top: r_top,
                        y_bot: r_bot,
                        h: run_h,
                        y_mid: (r_top + r_bot) as f64 / 2.0,
                    });
                }
            } else {
                y += 1;
            }
        }

        let mut still_active = Vec::with_capacity(active.len());
        for ch in active.drain(..) {
            if x - ch.last_x > max_bridge_gap {
                finished.push(ch);
            } else {
                still_active.push(ch);
            }
        }
        active = still_active;

        let mut matched_indices: HashSet<usize> = HashSet::new();
        let max_dy = (2.2f64).max(line_gap * 0.26);
        let max_dh = (3.0f64).max(line_gap * 0.36);

        for run in runs {
            let mut best_idx: Option<usize> = None;
            let mut best_dist = f64::INFINITY;

            for (idx, ch) in active.iter().enumerate() {
                if matched_indices.contains(&idx) || x <= ch.last_x {
                    continue;
                }
                let dx = (x - ch.last_x) as f64;
                let expected_y = ch.last_y + ch.slope * dx;
                let dy = (run.y_mid - expected_y).abs();
                if dy <= max_dy && ((run.h as f64) - ch.avg_h).abs() <= max_dh && dy < best_dist {
                    best_dist = dy;
                    best_idx = Some(idx);
                }
            }

            if let Some(idx) = best_idx {
                matched_indices.insert(idx);
                let ch = &mut active[idx];
                let dx = (x - ch.last_x) as f64;
                let inst_slope = ((run.y_mid - ch.last_y) / dx).clamp(-0.45, 0.45);
                ch.slope = if ch.pts.len() <= 2 {
                    inst_slope * 0.65
                } else {
                    ch.slope * 0.72 + inst_slope * 0.28
                }
                .clamp(-0.45, 0.45);
                ch.avg_h = ch.avg_h * 0.75 + (run.h as f64) * 0.25;
                ch.last_x = x;
                ch.last_y = run.y_mid;
                ch.pts.push(BeamPoint {
                    x,
                    y_top: run.y_top,
                    y_bot: run.y_bot,
                });
            } else {
                active.push(BeamChain {
                    start_x: x,
                    last_x: x,
                    last_y: run.y_mid,
                    avg_h: run.h as f64,
                    slope: 0.0,
                    pts: vec![BeamPoint {
                        x,
                        y_top: run.y_top,
                        y_bot: run.y_bot,
                    }],
                });
            }
        }
    }

    finished.extend(active);

    let pad = (1.0f64).max(js_round(line_gap * 0.16)) as i32;
    let mut out = Vec::new();

    for ch in finished {
        let span = ch.last_x - ch.start_x + 1;
        if span < min_span || ch.pts.len() < min_pts {
            continue;
        }
        if (ch.pts.len() as f64) / (span as f64) < 0.52 {
            continue;
        }
        let mean_h = ch
            .pts
            .iter()
            .map(|p| (p.y_bot - p.y_top + 1) as f64)
            .sum::<f64>()
            / (ch.pts.len() as f64);
        if mean_h < (2.7f64).max(line_gap * 0.26) || mean_h > line_gap * 0.88 {
            continue;
        }

        // Verify ink continuity along interpolated spine (bridges narrow stem crossings cleanly)
        let mut spine_hits = 0usize;
        let mut p_idx = 0usize;
        for x in ch.start_x..=ch.last_x {
            while p_idx + 1 < ch.pts.len() && ch.pts[p_idx + 1].x < x {
                p_idx += 1;
            }
            let p0 = ch.pts[p_idx];
            let p1 = ch.pts[(p_idx + 1).min(ch.pts.len() - 1)];
            let t = if p1.x > p0.x {
                (x - p0.x) as f64 / (p1.x - p0.x) as f64
            } else {
                0.0
            };
            let y_top = (p0.y_top as f64) + ((p1.y_top - p0.y_top) as f64) * t;
            let y_bot = (p0.y_bot as f64) + ((p1.y_bot - p0.y_bot) as f64) * t;
            let ry0 = ((y_top - 1.0).floor() as i32).max(0);
            let ry1 = ((y_bot + 1.0).ceil() as i32).min(h - 1);
            let mut hit = false;
            let xu = x as usize;
            for y in ry0..=ry1 {
                if no_staff[(y as usize) * wu + xu] == 1 {
                    hit = true;
                    break;
                }
            }
            if hit {
                spine_hits += 1;
            }
        }

        if (spine_hits as f64) / (span as f64) < 0.80 {
            continue;
        }

        // Linear regression fit along beam spine for crisp endpoint alignment
        let mut sum_x = 0.0f64;
        let mut sum_y = 0.0f64;
        let mut sum_xx = 0.0f64;
        let mut sum_xy = 0.0f64;
        let n_pts = ch.pts.len() as f64;
        for pt in &ch.pts {
            let ym = (pt.y_top + pt.y_bot) as f64 / 2.0;
            let xf = pt.x as f64;
            sum_x += xf;
            sum_y += ym;
            sum_xx += xf * xf;
            sum_xy += xf * ym;
        }
        let denom = n_pts * sum_xx - sum_x * sum_x;
        let raw_slope = if denom.abs() > 1e-4 {
            (n_pts * sum_xy - sum_x * sum_y) / denom
        } else {
            0.0
        };
        let slope = raw_slope.clamp(-0.42, 0.42);
        let intercept = (sum_y / n_pts) - slope * (sum_x / n_pts);
        let y_at_x = |xf: f64| intercept + slope * xf;

        // Linearity & curvature check: reject curved slurs/ties while keeping straight beams
        let mut sum_err = 0.0f64;
        let mut max_err = 0.0f64;
        for pt in &ch.pts {
            let ym = (pt.y_top + pt.y_bot) as f64 / 2.0;
            let err = (ym - y_at_x(pt.x as f64)).abs();
            sum_err += err;
            if err > max_err {
                max_err = err;
            }
        }
        let mean_err = sum_err / n_pts;
        if mean_err > (1.05f64).max(line_gap * 0.085) || max_err > (2.2f64).max(line_gap * 0.18) {
            continue;
        }

        if ch.pts.len() >= 6 {
            let third = (ch.pts.len() / 3).max(2);
            let mid_end = (ch.pts.len().saturating_sub(third)).max(third + 1);
            let avg_segment = |from: usize, to: usize| -> (f64, f64) {
                let mut sx = 0.0f64;
                let mut sy = 0.0f64;
                let cnt = to.saturating_sub(from).max(1) as f64;
                for pt in &ch.pts[from..to.min(ch.pts.len())] {
                    sx += pt.x as f64;
                    sy += (pt.y_top + pt.y_bot) as f64 / 2.0;
                }
                (sx / cnt, sy / cnt)
            };
            let p_left = avg_segment(0, third);
            let p_mid = avg_segment(third, mid_end);
            let p_right = avg_segment(mid_end, ch.pts.len());
            let span13 = (p_right.0 - p_left.0).max(1.0);
            let straight_mid_y = p_left.1 + ((p_right.1 - p_left.1) * (p_mid.0 - p_left.0)) / span13;
            let sag = (p_mid.1 - straight_mid_y).abs();
            let slope_left = (p_mid.1 - p_left.1) / (p_mid.0 - p_left.0).max(1.0);
            let slope_right = (p_right.1 - p_mid.1) / (p_right.0 - p_mid.0).max(1.0);
            if sag > (1.6f64).max(line_gap * 0.13) || (slope_left - slope_right).abs() > 0.18 {
                continue;
            }
        }

        out.push(RawDetectedBeamSpan {
            start_x: ch.start_x as f64,
            end_x: ch.last_x as f64,
            start_y: y_at_x(ch.start_x as f64),
            end_y: y_at_x(ch.last_x as f64),
            mean_thickness: mean_h,
            slope,
            intercept,
        });

        if let Some(mask) = beam_mask.as_deref_mut() {
            let mut mp_idx = 0usize;
            let fill_start = (ch.start_x - 1).max(0);
            let fill_end = (ch.last_x + 1).min(w - 1);
            for x in fill_start..=fill_end {
                while mp_idx + 1 < ch.pts.len() && ch.pts[mp_idx + 1].x < x {
                    mp_idx += 1;
                }
                let p0 = ch.pts[mp_idx];
                let p1 = ch.pts[(mp_idx + 1).min(ch.pts.len() - 1)];
                let clamped_x = x.clamp(p0.x, p1.x);
                let t = if p1.x > p0.x {
                    (clamped_x - p0.x) as f64 / (p1.x - p0.x) as f64
                } else {
                    0.0
                };
                let y_top = (p0.y_top as f64) + ((p1.y_top - p0.y_top) as f64) * t;
                let y_bot = (p0.y_bot as f64) + ((p1.y_bot - p0.y_bot) as f64) * t;
                let my0 = ((y_top - pad as f64).floor() as i32).max(0);
                let my1 = ((y_bot + pad as f64).ceil() as i32).min(h - 1);
                let xu = x as usize;
                for y in my0..=my1 {
                    mask[(y as usize) * wu + xu] = 1;
                }
            }
        }
    }

    out
}

pub fn mark_guided_system_beams(
    no_staff: &[u8],
    beam_mask: &mut [u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    x_start: f64,
    x_end: f64,
) -> Vec<RawDetectedBeamSpan> {
    extract_guided_system_beams(no_staff, Some(beam_mask), width, height, sys, x_start, x_end)
}

pub fn to_raw_beam_span(span: &GuidedBeamSpan) -> RawDetectedBeamSpan {
    let dx = (span.end_x - span.start_x).max(1.0);
    let slope = (span.end_y - span.start_y) / dx;
    let intercept = span.start_y - slope * span.start_x;
    RawDetectedBeamSpan {
        start_x: span.start_x,
        end_x: span.end_x,
        start_y: span.start_y,
        end_y: span.end_y,
        mean_thickness: span.mean_thickness,
        slope,
        intercept,
    }
}

pub fn rasterize_beam_spans_to_mask(
    beam_mask: &mut [u8],
    width: u32,
    height: u32,
    beam_spans: &[GuidedBeamSpan],
) {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return;
    }
    let wu = width as usize;
    for span in beam_spans {
        let dx = (span.end_x - span.start_x).max(1.0);
        let half_h = (2.0f64).max(span.mean_thickness * 0.5 + 1.5);
        let x0 = ((span.start_x - 1.0).floor() as i32).max(0);
        let x1 = ((span.end_x + 1.0).ceil() as i32).min(w - 1);
        for x in x0..=x1 {
            let cy = span.start_y + ((span.end_y - span.start_y) * ((x as f64) - span.start_x)) / dx;
            let y0 = ((cy - half_h).floor() as i32).max(0);
            let y1 = ((cy + half_h).ceil() as i32).min(h - 1);
            let xu = x as usize;
            for y in y0..=y1 {
                beam_mask[(y as usize) * wu + xu] = 1;
            }
        }
    }
}

pub fn detect_guided_ledger_lines(
    no_staff: &[u8],
    beam_mask: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    clefs: &[GuidedClefItem],
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
) -> Vec<GuidedLedgerLine> {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return Vec::new();
    }
    let wu = width as usize;
    let mut result: Vec<GuidedLedgerLine> = Vec::new();

    for sys in systems {
        let sys_ref_x = (sys.left_x + sys.right_x) / 2.0;
        let sys_ref_geom = get_system_geometry_at_x(sys, sys_ref_x);
        let line_thick = (1.0f64).max(if sys.line_thickness > 0.0 {
            sys.line_thickness
        } else {
            2.0
        });
        let max_ledger_thick = (2i32).max((line_thick * 1.9).ceil() as i32);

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

        let mut sys_bars: Vec<&GuidedBarline> =
            barlines.iter().filter(|b| b.system_id == sys.id).collect();
        sys_bars.sort_by(|a, b| a.x.total_cmp(&b.x));
        let start_gap = get_system_geometry_at_x(sys, sys.left_x).line_gap;
        let first_interior_bar = sys_bars
            .iter()
            .find(|b| b.x > sys.left_x + start_gap * 4.0)
            .map(|b| b.x)
            .unwrap_or(sys.right_x);
        let content_start_x = resolve_guided_content_start_x(
            no_staff,
            width,
            height,
            sys,
            systems,
            first_interior_bar,
            clefs,
            key_boxes,
            time_signature,
            time_signatures,
        );

        let mut boundaries: Vec<f64> = sys_bars
            .iter()
            .map(|b| b.x)
            .filter(|&bx| bx > content_start_x + 12.0)
            .collect();
        if boundaries.is_empty() || boundaries[boundaries.len() - 1] < sys.right_x - 18.0 {
            boundaries.push(sys.right_x);
        }

        let mut prev_x = content_start_x;
        for end_x in boundaries {
            let mid_geom = get_system_geometry_at_x(sys, (prev_x + end_x) / 2.0);
            let g = mid_geom.line_gap;
            if end_x - prev_x < g * 1.4 {
                prev_x = end_x;
                continue;
            }

            let scan_x0 = ((prev_x + g * 0.3).floor() as i32).max(2);
            let scan_x1 = ((end_x - g * 0.3).ceil() as i32).min(w - 3);
            let span_w = scan_x1 - scan_x0 + 1;
            if span_w < (js_round(g * 0.9) as i32) {
                prev_x = end_x;
                continue;
            }
            let span_wu = span_w as usize;

            let clear_off = (3.0f64).max(js_round(g * 0.45)) as i32;
            let mut col_kind = vec![0u8; span_wu]; // 0 = empty, 1 = body/thick crossing, 2 = thin ledger pixel

            for staff_pos in LEDGER_SCAN_STAFF_POSITIONS {
                col_kind.fill(0);

                for lx in 0..span_wu {
                    let x = scan_x0 + (lx as i32);
                    let xu = x as usize;
                    let ly = js_round(staff_pos_to_y(sys, x as f64, staff_pos)) as i32;
                    if ly < upper_limit_y || ly > lower_limit_y || ly < 2 || ly >= h - 2 {
                        continue;
                    }
                    if beam_mask[(ly as usize) * wu + xu] == 1 {
                        continue;
                    }

                    let mut y_hit = -1i32;
                    for dy in -1..=1 {
                        let yy = ly + dy;
                        if yy >= 0 && yy < h {
                            let idx = (yy as usize) * wu + xu;
                            if no_staff[idx] == 1 && beam_mask[idx] == 0 {
                                y_hit = yy;
                                break;
                            }
                        }
                    }
                    if y_hit < 0 {
                        continue;
                    }

                    let mut top = y_hit;
                    while top > 0
                        && no_staff[((top - 1) as usize) * wu + xu] == 1
                        && y_hit - top < max_ledger_thick + 2
                    {
                        top -= 1;
                    }
                    let mut bot = y_hit;
                    while bot < h - 1
                        && no_staff[((bot + 1) as usize) * wu + xu] == 1
                        && bot - y_hit < max_ledger_thick + 2
                    {
                        bot += 1;
                    }
                    let run_h = bot - top + 1;
                    col_kind[lx] = if run_h <= max_ledger_thick { 2 } else { 1 };
                }

                // Group horizontal runs bridging tiny 1px-2px breaks
                let mut lx = 0usize;
                while lx < span_wu {
                    if col_kind[lx] == 0 {
                        lx += 1;
                        continue;
                    }
                    let start_lx = lx;
                    let mut last_non_zero_lx = lx;
                    let mut gap = 0usize;
                    let mut thin_cols = 0usize;
                    let mut first_body_lx: Option<usize> = None;
                    let mut last_body_lx: Option<usize> = None;

                    while lx < span_wu && gap <= 2 {
                        let k = col_kind[lx];
                        if k > 0 {
                            last_non_zero_lx = lx;
                            gap = 0;
                            if k == 2 {
                                thin_cols += 1;
                            } else {
                                if first_body_lx.is_none() {
                                    first_body_lx = Some(lx);
                                }
                                last_body_lx = Some(lx);
                            }
                        } else {
                            gap += 1;
                        }
                        lx += 1;
                    }

                    let seg_w = last_non_zero_lx - start_lx + 1;
                    let seg_x0 = scan_x0 + (start_lx as i32);
                    let seg_x1 = scan_x0 + (last_non_zero_lx as i32);

                    // Evaluate whitespace only on outer wings so thin ledger pixels inside a hollow notehead
                    // are not penalized by the notehead's top/bottom rims sitting at ly ± clearOff.
                    let mut left_thin_count = 0usize;
                    let mut right_thin_count = 0usize;
                    let mut wing_thin_cols = 0usize;
                    let mut clear_wing_cols = 0usize;

                    for i in start_lx..=last_non_zero_lx {
                        if col_kind[i] != 2 {
                            continue;
                        }
                        let is_outer_left = first_body_lx.map_or(false, |fb| i < fb);
                        let is_outer_right = last_body_lx.map_or(false, |lb| i > lb);
                        if first_body_lx.is_some() && !is_outer_left && !is_outer_right {
                            continue;
                        }
                        if is_outer_left {
                            left_thin_count += 1;
                        } else if is_outer_right {
                            right_thin_count += 1;
                        }
                        wing_thin_cols += 1;

                        let x = scan_x0 + (i as i32);
                        let xu = x as usize;
                        let ly = js_round(staff_pos_to_y(sys, x as f64, staff_pos)) as i32;
                        let above_empty = if ly - clear_off >= 0 && ly - clear_off < h {
                            no_staff[((ly - clear_off) as usize) * wu + xu] == 0
                        } else {
                            true
                        };
                        let below_empty = if ly + clear_off >= 0 && ly + clear_off < h {
                            no_staff[((ly + clear_off) as usize) * wu + xu] == 0
                        } else {
                            true
                        };
                        if above_empty && below_empty {
                            clear_wing_cols += 1;
                        }
                    }

                    let min_thin_req = (4.0f64).max(js_round(g * 0.35)) as usize;
                    let has_both_wings = left_thin_count >= 2 && right_thin_count >= 2;
                    let is_continuous_thin_line = first_body_lx.is_none()
                        && (thin_cols as f64) >= js_round(g * 0.9)
                        && (thin_cols as f64) / (seg_w.max(1) as f64) >= 0.55;
                    let wing_clear_ratio = if wing_thin_cols > 0 {
                        (clear_wing_cols as f64) / (wing_thin_cols as f64)
                    } else {
                        0.0
                    };

                    let passes_geometry = (seg_w as f64) >= g * 0.95
                        && (seg_w as f64) <= g * 3.8
                        && thin_cols >= min_thin_req
                        && (thin_cols as f64) / (seg_w.max(1) as f64) >= 0.25
                        && wing_clear_ratio >= 0.65
                        && (has_both_wings || is_continuous_thin_line);

                    if !passes_geometry {
                        continue;
                    }

                    // Reject slur apexes whose stroke continues vertically/diagonally on the same side beyond both ends
                    let ext_dx = (4.0f64).max(js_round(g * 0.45)) as i32;
                    let band = (5.0f64).max(js_round(g * 0.55)) as i32;
                    let ly_left = js_round(staff_pos_to_y(sys, seg_x0 as f64, staff_pos)) as i32;
                    let ly_right = js_round(staff_pos_to_y(sys, seg_x1 as f64, staff_pos)) as i32;
                    let mut left_up = 0usize;
                    let mut left_down = 0usize;
                    let mut right_up = 0usize;
                    let mut right_down = 0usize;

                    for dx in 1..=ext_dx {
                        let xl = seg_x0 - dx;
                        if xl >= 0 && xl < w {
                            let xlu = xl as usize;
                            for dy in 2..=band {
                                if ly_left - dy >= 0
                                    && ly_left - dy < h
                                    && no_staff[((ly_left - dy) as usize) * wu + xlu] == 1
                                {
                                    left_up += 1;
                                }
                                if ly_left + dy >= 0
                                    && ly_left + dy < h
                                    && no_staff[((ly_left + dy) as usize) * wu + xlu] == 1
                                {
                                    left_down += 1;
                                }
                            }
                        }
                        let xr = seg_x1 + dx;
                        if xr >= 0 && xr < w {
                            let xru = xr as usize;
                            for dy in 2..=band {
                                if ly_right - dy >= 0
                                    && ly_right - dy < h
                                    && no_staff[((ly_right - dy) as usize) * wu + xru] == 1
                                {
                                    right_up += 1;
                                }
                                if ly_right + dy >= 0
                                    && ly_right + dy < h
                                    && no_staff[((ly_right + dy) as usize) * wu + xru] == 1
                                {
                                    right_down += 1;
                                }
                            }
                        }
                    }

                    if (left_down >= 2 && right_down >= 2) || (left_up >= 2 && right_up >= 2) {
                        continue;
                    }

                    let seg_mid_x = (seg_x0 + seg_x1) as f64 / 2.0;
                    let seg_y = js_round(staff_pos_to_y(sys, seg_mid_x, staff_pos));
                    result.push(GuidedLedgerLine {
                        id: format!("ll-{}-{}", sys.id, result.len() + 1),
                        system_id: sys.id.clone(),
                        x0: seg_x0 as f64,
                        x1: seg_x1 as f64,
                        y: seg_y,
                        staff_pos,
                    });
                }
            }

            prev_x = end_x;
        }
    }

    result
}

pub fn mask_thin_ledger_lines_in_place(
    target: &mut [u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    ledger_lines: &[GuidedLedgerLine],
) {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return;
    }
    let wu = width as usize;
    let sys_map: HashMap<&str, &GuidedStaffSystem> =
        systems.iter().map(|s| (s.id.as_str(), s)).collect();

    for ll in ledger_lines {
        let Some(&sys) = sys_map.get(ll.system_id.as_str()) else {
            continue;
        };
        let thickness = if sys.line_thickness > 0.0 {
            sys.line_thickness
        } else {
            2.0
        };
        let max_ledger_thick = (2i32).max((thickness * 1.9).ceil() as i32);
        let x0 = ((ll.x0 - 1.0).floor() as i32).max(0);
        let x1 = ((ll.x1 + 1.0).ceil() as i32).min(w - 1);

        for x in x0..=x1 {
            let xu = x as usize;
            let ly = js_round(staff_pos_to_y(sys, x as f64, ll.staff_pos)) as i32;
            if ly < 1 || ly >= h - 1 {
                continue;
            }

            let mut y_hit = -1i32;
            for dy in -1..=1 {
                let yy = ly + dy;
                if yy >= 0 && yy < h && target[(yy as usize) * wu + xu] == 1 {
                    y_hit = yy;
                    break;
                }
            }
            if y_hit < 0 {
                continue;
            }

            let mut top = y_hit;
            while top > 0
                && target[((top - 1) as usize) * wu + xu] == 1
                && y_hit - top < max_ledger_thick + 2
            {
                top -= 1;
            }
            let mut bot = y_hit;
            while bot < h - 1
                && target[((bot + 1) as usize) * wu + xu] == 1
                && bot - y_hit < max_ledger_thick + 2
            {
                bot += 1;
            }
            // Erase only thin horizontal ledger strokes (preserves filled notehead interiors and hollow notehead rims)
            if bot - top + 1 <= max_ledger_thick {
                for yy in top..=bot {
                    target[(yy as usize) * wu + xu] = 0;
                }
            }
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct RawCand {
    cx: f64,
    cy: f64,
    fill: NoteheadFill,
    score: f64,
}

#[derive(Debug, Clone, Copy)]
struct HollowBand {
    cx: f64,
    cy: f64,
}

#[allow(clippy::too_many_arguments)]
pub fn detect_guided_step3_noteheads(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    clefs: &[GuidedClefItem],
    key_fifths: i8,
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
) -> Vec<GuidedNotehead> {
    detect_guided_step3_noteheads_with_ledger_lines(
        bin,
        width,
        height,
        systems,
        barlines,
        clefs,
        key_fifths,
        key_boxes,
        time_signature,
        time_signatures,
        None,
        None,
    )
    .noteheads
}

#[allow(clippy::too_many_arguments)]
pub fn detect_guided_step3_noteheads_with_ledger_lines(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    clefs: &[GuidedClefItem],
    key_fifths: i8,
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
    existing_ledger_lines: Option<&[GuidedLedgerLine]>,
    existing_beam_spans: Option<&[GuidedBeamSpan]>,
) -> NoteheadsResult {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;

    let raw_no_staff = remove_staff_lines_for_guided_systems(bin, width, height, systems);
    let no_staff = mask_confirmed_header_regions(
        &raw_no_staff,
        width,
        height,
        systems,
        barlines,
        clefs,
        key_boxes,
        time_signature,
        time_signatures,
    );
    let mut beam_mask = vec![0u8; wu * (height as usize)];
    let mut all_noteheads: Vec<GuidedNotehead> = Vec::new();
    let beam_spans: Vec<GuidedBeamSpan>;

    if let Some(existing) = existing_beam_spans {
        beam_spans = existing.to_vec();
        rasterize_beam_spans_to_mask(&mut beam_mask, width, height, &beam_spans);
    } else {
        let mut computed_spans = Vec::new();
        for sys in systems {
            let mut sys_bars: Vec<&GuidedBarline> =
                barlines.iter().filter(|b| b.system_id == sys.id).collect();
            sys_bars.sort_by(|a, b| a.x.total_cmp(&b.x));
            let start_gap = get_system_geometry_at_x(sys, sys.left_x).line_gap;
            let first_interior_bar = sys_bars
                .iter()
                .find(|b| b.x > sys.left_x + start_gap * 4.0)
                .map(|b| b.x)
                .unwrap_or(sys.right_x);
            let content_start_x = resolve_guided_content_start_x(
                &raw_no_staff,
                width,
                height,
                sys,
                systems,
                first_interior_bar,
                clefs,
                key_boxes,
                time_signature,
                time_signatures,
            );

            // Detect and mask out horizontal/sloped beams before scanning for noteheads
            let raw_spans = mark_guided_system_beams(
                &no_staff,
                &mut beam_mask,
                width,
                height,
                sys,
                content_start_x,
                sys.right_x,
            );
            for sp in raw_spans {
                computed_spans.push(GuidedBeamSpan {
                    id: format!("bs-{}-{}", sys.id, computed_spans.len() + 1),
                    system_id: sys.id.clone(),
                    start_x: sp.start_x,
                    end_x: sp.end_x,
                    start_y: sp.start_y,
                    end_y: sp.end_y,
                    mean_thickness: sp.mean_thickness,
                });
            }
        }
        beam_spans = computed_spans;
    }

    let mut no_beam_no_staff = no_staff.clone();
    for (dst, &bm) in no_beam_no_staff.iter_mut().zip(beam_mask.iter()) {
        if bm == 1 {
            *dst = 0;
        }
    }

    // Internal pre-pass: detect ledger lines on outer staffPos tracks (or reuse curated list)
    // and erase only thin strokes in working copy
    let ledger_lines: Vec<GuidedLedgerLine> = match existing_ledger_lines {
        Some(existing) => existing.to_vec(),
        None => detect_guided_ledger_lines(
            &no_beam_no_staff,
            &beam_mask,
            width,
            height,
            systems,
            barlines,
            clefs,
            key_boxes,
            time_signature,
            time_signatures,
        ),
    };
    mask_thin_ledger_lines_in_place(&mut no_beam_no_staff, width, height, systems, &ledger_lines);

    // Build a barline-masked copy for both notehead matching and stem verification so
    // thick repeat/final/double barlines never trigger stacked noteheads or impersonate stems
    // next to repeat dots.
    let mut barline_free_no_staff = no_staff.clone();
    let mut bar_zones_by_sys: HashMap<&str, Vec<(f64, f64)>> = HashMap::new();
    for sys in systems {
        let mut sys_bars: Vec<&GuidedBarline> =
            barlines.iter().filter(|b| b.system_id == sys.id).collect();
        sys_bars.sort_by(|a, b| a.x.total_cmp(&b.x));
        let mut zones: Vec<(f64, f64)> = Vec::new();
        for bar in sys_bars {
            let geom = get_system_geometry_at_x(sys, bar.x);
            let g = geom.line_gap.max(6.0);
            let is_repeat = matches!(bar.kind, BarlineKind::RepeatStart | BarlineKind::RepeatEnd);
            let search_l = match bar.kind {
                BarlineKind::Single => (5i32).max((g * 0.55).ceil() as i32),
                BarlineKind::Final => (8i32).max((g * 0.85).ceil() as i32),
                _ if is_repeat => (11i32).max((g * 1.25).ceil() as i32),
                _ => (8i32).max((g * 0.9).ceil() as i32),
            };
            let search_r = match bar.kind {
                BarlineKind::Single => (5i32).max((g * 0.55).ceil() as i32),
                BarlineKind::Final => (10i32).max((g * 1.15).ceil() as i32),
                _ if is_repeat => (11i32).max((g * 1.25).ceil() as i32),
                _ => (8i32).max((g * 0.9).ceil() as i32),
            };

            let x_lo = (js_round(bar.x) as i32 - search_l).max(0);
            let x_hi = (js_round(bar.x) as i32 + search_r).min(w - 1);
            let y_top = ((geom.top_y - g * 0.45).floor() as i32).max(0);
            let y_bot = ((geom.bottom_y + g * 0.45).ceil() as i32).min(h - 1);
            let pad = (js_round(g * 0.14) as i32).max(1);

            let mut det_min_x = f64::INFINITY;
            let mut det_max_x = f64::NEG_INFINITY;
            for x in x_lo..=x_hi {
                let mut min_space_ratio = 1.0f64;
                let mut sum_space_ratio = 0.0f64;
                for si in 0..4 {
                    let ya = (js_round(geom.lines[si] + pad as f64) as i32).max(0);
                    let yb = (js_round(geom.lines[si + 1] - pad as f64) as i32).min(h - 1);
                    let mut rows = 0usize;
                    let mut ink_rows = 0usize;
                    for y in ya..=yb {
                        rows += 1;
                        if no_staff[(y as usize) * wu + x as usize] == 1 {
                            ink_rows += 1;
                        }
                    }
                    let r = if rows > 0 {
                        ink_rows as f64 / rows as f64
                    } else {
                        0.0
                    };
                    if r < min_space_ratio {
                        min_space_ratio = r;
                    }
                    sum_space_ratio += r;
                }
                if min_space_ratio >= 0.5 && sum_space_ratio / 4.0 >= 0.72 {
                    let xf = x as f64;
                    if xf < det_min_x {
                        det_min_x = xf;
                    }
                    if xf > det_max_x {
                        det_max_x = xf;
                    }
                    for y in y_top..=y_bot {
                        let idx = (y as usize) * wu + x as usize;
                        no_beam_no_staff[idx] = 0;
                        barline_free_no_staff[idx] = 0;
                    }
                }
            }

            let base_l = match bar.kind {
                BarlineKind::Single => 3.0,
                BarlineKind::RepeatStart => g * 0.6,
                _ => g * 0.45,
            };
            let base_r = match bar.kind {
                BarlineKind::Single => 3.0,
                BarlineKind::Final | BarlineKind::RepeatEnd => g * 0.6,
                _ => g * 0.45,
            };
            let min_x = if det_min_x.is_finite() {
                (bar.x - base_l).min(det_min_x - 1.5)
            } else {
                bar.x - base_l
            };
            let max_x = if det_max_x.is_finite() {
                (bar.x + base_r).max(det_max_x + 1.5)
            } else {
                bar.x + base_r
            };
            zones.push((min_x, max_x));
        }
        bar_zones_by_sys.insert(sys.id.as_str(), zones);
    }

    let mut ledger_lines_by_sys: HashMap<&str, Vec<&GuidedLedgerLine>> = HashMap::new();
    for ll in &ledger_lines {
        ledger_lines_by_sys
            .entry(ll.system_id.as_str())
            .or_default()
            .push(ll);
    }

    for sys in systems {
        let mut sys_bars: Vec<&GuidedBarline> =
            barlines.iter().filter(|b| b.system_id == sys.id).collect();
        sys_bars.sort_by(|a, b| a.x.total_cmp(&b.x));
        let sys_ledgers = ledger_lines_by_sys
            .get(sys.id.as_str())
            .map(Vec::as_slice)
            .unwrap_or(&[]);
        let has_nearby_ledger = |cx: f64, cy: f64, g: f64| -> bool {
            sys_ledgers.iter().any(|ll| {
                cx >= ll.x0 - g * 0.45 && cx <= ll.x1 + g * 0.45 && (ll.y - cy).abs() <= g * 1.15
            })
        };

        let start_gap = get_system_geometry_at_x(sys, sys.left_x).line_gap;
        let first_interior_bar = sys_bars
            .iter()
            .find(|b| b.x > sys.left_x + start_gap * 4.0)
            .map(|b| b.x)
            .unwrap_or(sys.right_x);
        let content_start_x = resolve_guided_content_start_x(
            &raw_no_staff,
            width,
            height,
            sys,
            systems,
            first_interior_bar,
            clefs,
            key_boxes,
            time_signature,
            time_signatures,
        );

        let sys_bar_zones = bar_zones_by_sys
            .get(sys.id.as_str())
            .map(Vec::as_slice)
            .unwrap_or(&[]);
        let mut boundaries: Vec<(f64, Option<&GuidedBarline>)> = sys_bars
            .iter()
            .filter(|b| b.x > content_start_x + 12.0)
            .map(|&b| (b.x, Some(b)))
            .collect();
        if boundaries.is_empty() || boundaries[boundaries.len() - 1].0 < sys.right_x - 18.0 {
            boundaries.push((sys.right_x, None));
        }

        let mut prev_x = content_start_x;
        let mut prev_bar: Option<&GuidedBarline> = None;
        for (end_x, end_bar) in boundaries {
            let mid_geom = get_system_geometry_at_x(sys, (prev_x + end_x) / 2.0);
            let line_gap = mid_geom.line_gap;
            if end_x - prev_x < line_gap * 1.4 {
                prev_x = end_x;
                prev_bar = end_bar;
                continue;
            }

            let left_clear = match prev_bar.map(|b| b.kind) {
                None | Some(BarlineKind::Single) => 3.0,
                Some(BarlineKind::Final) | Some(BarlineKind::RepeatEnd) => {
                    (7.0f64).max((line_gap * 0.65).ceil())
                }
                Some(BarlineKind::RepeatStart) => (7.0f64).max((line_gap * 0.6).ceil()),
                Some(BarlineKind::Double) => (5.0f64).max((line_gap * 0.48).ceil()),
            };
            let right_clear = match end_bar.map(|b| b.kind) {
                None | Some(BarlineKind::Single) => 4.0,
                Some(BarlineKind::RepeatStart) => (7.0f64).max((line_gap * 0.65).ceil()),
                Some(BarlineKind::RepeatEnd) => (7.0f64).max((line_gap * 0.6).ceil()),
                Some(BarlineKind::Double) | Some(BarlineKind::Final) => {
                    (5.0f64).max((line_gap * 0.48).ceil())
                }
            };

            let rx = (3.2f64).max(line_gap * 0.52);
            let ry = (2.5f64).max(line_gap * 0.39);
            let x_start = ((rx.ceil() as i32) + 2).max((prev_x + left_clear).floor() as i32);
            let x_end = (w - (rx.ceil() as i32) - 2).min((end_x - right_clear).ceil() as i32);
            let step = if line_gap >= 18.0 { 2i32 } else { 1i32 };

            let mut raw: Vec<RawCand> = Vec::new();

            let bar_ledgers: Vec<&GuidedLedgerLine> = sys_ledgers
                .iter()
                .copied()
                .filter(|ll| ll.x1 >= (x_start as f64) - line_gap && ll.x0 <= (x_end as f64) + line_gap)
                .collect();
            let bar_extra_top = bar_ledgers.iter().fold(f64::INFINITY, |acc, ll| {
                if ll.staff_pos > 8 {
                    acc.min(ll.y - ry - 2.0)
                } else {
                    acc
                }
            });
            let bar_extra_bot = bar_ledgers.iter().fold(f64::NEG_INFINITY, |acc, ll| {
                if ll.staff_pos < 0 {
                    acc.max(ll.y + ry + 2.0)
                } else {
                    acc
                }
            });

            let mut cx_i = x_start;
            while cx_i <= x_end {
                let cx = cx_i as f64;
                let geom = get_system_geometry_at_x(sys, cx);
                let mut y_top =
                    ((ry.ceil() as i32) + 2).max((geom.top_y - geom.line_gap * 2.4).floor() as i32);
                let mut y_bot = (h - (ry.ceil() as i32) - 2)
                    .min((geom.bottom_y + geom.line_gap * 2.4).ceil() as i32);
                if bar_extra_top.is_finite() {
                    y_top = ((ry.ceil() as i32) + 2).max(y_top.min(bar_extra_top.floor() as i32));
                }
                if bar_extra_bot.is_finite() {
                    y_bot = (h - (ry.ceil() as i32) - 2)
                        .min(y_bot.max(bar_extra_bot.ceil() as i32));
                }

                let mut cy_i = y_top;
                while cy_i <= y_bot {
                    let cy = cy_i as f64;
                    if cy_i >= 0 && cy_i < h && cx_i >= 0 && cx_i < w {
                        if beam_mask[(cy_i as usize) * wu + (cx_i as usize)] != 1 {
                            let mut inner_ink = 0usize;
                            let mut inner_total = 0usize;
                            let mut ring_ink = 0usize;
                            let mut ring_total = 0usize;

                            let x_min = ((cx - rx).floor() as i32).max(0);
                            let x_max = ((cx + rx).ceil() as i32).min(w - 1);
                            let y_min = ((cy - ry).floor() as i32).max(0);
                            let y_max = ((cy + ry).ceil() as i32).min(h - 1);

                            for y in y_min..=y_max {
                                let dy = ((y as f64) - cy) / ry;
                                let dy2 = dy * dy;
                                let off = (y as usize) * wu;
                                for x in x_min..=x_max {
                                    let dx = ((x as f64) - cx) / rx;
                                    let dist_sq = dx * dx + dy2;
                                    if dist_sq <= 1.05 {
                                        let val = no_beam_no_staff[off + (x as usize)] as usize;
                                        if dist_sq <= 0.24 {
                                            inner_ink += val;
                                            inner_total += 1;
                                        } else {
                                            ring_ink += val;
                                            ring_total += 1;
                                        }
                                    }
                                }
                            }

                            if inner_total > 0 && ring_total > 0 {
                                let inner_ratio = (inner_ink as f64) / (inner_total as f64);
                                let ring_ratio = (ring_ink as f64) / (ring_total as f64);
                                let full_ratio =
                                    ((inner_ink + ring_ink) as f64) / ((inner_total + ring_total) as f64);

                                let horiz_mid = count_region_ink(
                                    &no_beam_no_staff,
                                    width,
                                    height,
                                    cx - rx * 0.85,
                                    cy - 1.0,
                                    cx + rx * 0.85,
                                    cy + 1.0,
                                );
                                let horiz_fill = if horiz_mid.total > 0 {
                                    (horiz_mid.ink as f64) / (horiz_mid.total as f64)
                                } else {
                                    0.0
                                };

                                if inner_ratio >= 0.68 && full_ratio >= 0.6 && horiz_fill >= 0.48 {
                                    let above = count_region_ink(
                                        bin,
                                        width,
                                        height,
                                        cx - rx * 0.4,
                                        cy - ry * 1.9,
                                        cx + rx * 0.4,
                                        cy - ry * 1.15,
                                    );
                                    let below = count_region_ink(
                                        bin,
                                        width,
                                        height,
                                        cx - rx * 0.4,
                                        cy + ry * 1.15,
                                        cx + rx * 0.4,
                                        cy + ry * 1.9,
                                    );
                                    let above_ratio = if above.total > 0 {
                                        (above.ink as f64) / (above.total as f64)
                                    } else {
                                        1.0
                                    };
                                    let below_ratio = if below.total > 0 {
                                        (below.ink as f64) / (below.total as f64)
                                    } else {
                                        1.0
                                    };
                                    if above_ratio < 0.78 || below_ratio < 0.78 {
                                        let ledger_bonus = if has_nearby_ledger(cx, cy, geom.line_gap) {
                                            6.0
                                        } else {
                                            0.0
                                        };
                                        raw.push(RawCand {
                                            cx,
                                            cy,
                                            fill: NoteheadFill::Filled,
                                            score: full_ratio * 100.0 + inner_ratio * 40.0 + ledger_bonus,
                                        });
                                    }
                                } else if inner_ratio <= 0.36
                                    && ring_ratio >= 0.36
                                    && full_ratio >= 0.28
                                {
                                    let top_orig = count_region_ink(
                                        bin,
                                        width,
                                        height,
                                        cx - rx * 0.5,
                                        cy - ry * 1.15,
                                        cx + rx * 0.5,
                                        cy - ry * 0.4,
                                    );
                                    let bot_orig = count_region_ink(
                                        bin,
                                        width,
                                        height,
                                        cx - rx * 0.5,
                                        cy + ry * 0.4,
                                        cx + rx * 0.5,
                                        cy + ry * 1.15,
                                    );
                                    let top_clean = count_region_ink(
                                        &no_beam_no_staff,
                                        width,
                                        height,
                                        cx - rx * 0.65,
                                        cy - ry * 1.05,
                                        cx + rx * 0.65,
                                        cy - ry * 0.3,
                                    );
                                    let bot_clean = count_region_ink(
                                        &no_beam_no_staff,
                                        width,
                                        height,
                                        cx - rx * 0.65,
                                        cy + ry * 0.3,
                                        cx + rx * 0.65,
                                        cy + ry * 1.05,
                                    );
                                    let left_arc = count_region_ink(
                                        &no_beam_no_staff,
                                        width,
                                        height,
                                        cx - rx * 1.1,
                                        cy - ry * 0.5,
                                        cx - rx * 0.4,
                                        cy + ry * 0.5,
                                    );
                                    let right_arc = count_region_ink(
                                        &no_beam_no_staff,
                                        width,
                                        height,
                                        cx + rx * 0.4,
                                        cy - ry * 0.5,
                                        cx + rx * 1.1,
                                        cy + ry * 0.5,
                                    );
                                    let left_out = count_region_ink(
                                        &no_beam_no_staff,
                                        width,
                                        height,
                                        cx - rx * 1.65,
                                        cy - ry * 0.4,
                                        cx - rx * 1.15,
                                        cy + ry * 0.4,
                                    );
                                    let right_out = count_region_ink(
                                        &no_beam_no_staff,
                                        width,
                                        height,
                                        cx + rx * 1.15,
                                        cy - ry * 0.4,
                                        cx + rx * 1.65,
                                        cy + ry * 0.4,
                                    );

                                    let top_r = if top_orig.total > 0 {
                                        (top_orig.ink as f64) / (top_orig.total as f64)
                                    } else {
                                        0.0
                                    };
                                    let bot_r = if bot_orig.total > 0 {
                                        (bot_orig.ink as f64) / (bot_orig.total as f64)
                                    } else {
                                        0.0
                                    };
                                    let top_clean_r = if top_clean.total > 0 {
                                        (top_clean.ink as f64) / (top_clean.total as f64)
                                    } else {
                                        0.0
                                    };
                                    let bot_clean_r = if bot_clean.total > 0 {
                                        (bot_clean.ink as f64) / (bot_clean.total as f64)
                                    } else {
                                        0.0
                                    };
                                    let left_r = if left_arc.total > 0 {
                                        (left_arc.ink as f64) / (left_arc.total as f64)
                                    } else {
                                        0.0
                                    };
                                    let right_r = if right_arc.total > 0 {
                                        (right_arc.ink as f64) / (right_arc.total as f64)
                                    } else {
                                        0.0
                                    };
                                    let l_out_r = if left_out.total > 0 {
                                        (left_out.ink as f64) / (left_out.total as f64)
                                    } else {
                                        0.0
                                    };
                                    let r_out_r = if right_out.total > 0 {
                                        (right_out.ink as f64) / (right_out.total as f64)
                                    } else {
                                        0.0
                                    };

                                    if top_r >= 0.32
                                        && bot_r >= 0.32
                                        && (top_clean_r >= 0.16 || bot_clean_r >= 0.16)
                                        && top_clean_r >= 0.08
                                        && bot_clean_r >= 0.08
                                        && left_r >= 0.28
                                        && right_r >= 0.28
                                        && l_out_r < 0.65
                                        && r_out_r < 0.65
                                    {
                                        let ledger_bonus = if has_nearby_ledger(cx, cy, geom.line_gap)
                                        {
                                            6.0
                                        } else {
                                            0.0
                                        };
                                        raw.push(RawCand {
                                            cx,
                                            cy,
                                            fill: NoteheadFill::Hollow,
                                            score: ring_ratio * 100.0
                                                + (1.0 - inner_ratio) * 30.0
                                                + ledger_bonus,
                                        });
                                    }
                                }
                            }
                        }
                    }
                    cy_i += step;
                }
                cx_i += step;
            }

            // Suppress inter-note phantoms sitting between stacked hollow noteheads (e.g., thirds):
            // 1) Any 'filled' candidate strictly between two hollow bands ~0.76..1.48 * lineGap apart in the same column.
            // 2) Odd-index hollow phantom bands in odd-length chains (>= 3) spaced ~0.5 * lineGap apart.
            let mut suppressed_cand_indices: HashSet<usize> = HashSet::new();
            let hollow_indices: Vec<usize> = raw
                .iter()
                .enumerate()
                .filter_map(|(idx, c)| (c.fill == NoteheadFill::Hollow).then_some(idx))
                .collect();

            let mut hollow_by_score = hollow_indices.clone();
            hollow_by_score.sort_by(|&a, &b| raw[b].score.total_cmp(&raw[a].score));

            let mut bands: Vec<HollowBand> = Vec::new();
            for idx in hollow_by_score {
                let c = raw[idx];
                let dup = bands.iter().any(|b| {
                    (b.cx - c.cx).abs() < line_gap * 0.55 && (b.cy - c.cy).abs() < line_gap * 0.24
                });
                if !dup {
                    bands.push(HollowBand { cx: c.cx, cy: c.cy });
                }
            }

            // 1) Suppress filled candidates trapped between two stacked hollow noteheads in the same column
            for (idx, c) in raw.iter().enumerate() {
                if c.fill != NoteheadFill::Filled {
                    continue;
                }
                let mut col_bands: Vec<HollowBand> = bands
                    .iter()
                    .copied()
                    .filter(|b| (b.cx - c.cx).abs() <= line_gap * 0.58)
                    .collect();
                col_bands.sort_by(|a, b| a.cy.total_cmp(&b.cy));
                if col_bands.len() < 2 {
                    continue;
                }
                let mut trapped = false;
                for bi in 0..(col_bands.len() - 1) {
                    let upper = col_bands[bi];
                    if upper.cy >= c.cy {
                        break;
                    }
                    for lower in &col_bands[(bi + 1)..] {
                        if lower.cy <= c.cy {
                            continue;
                        }
                        let span = lower.cy - upper.cy;
                        if span >= line_gap * 0.76 && span <= line_gap * 1.48 {
                            trapped = true;
                            break;
                        }
                        if span > line_gap * 1.48 {
                            break;
                        }
                    }
                    if trapped {
                        break;
                    }
                }
                if trapped {
                    suppressed_cand_indices.insert(idx);
                }
            }

            // 2) Suppress odd-index hollow phantom bands in odd-length chains (>= 3)
            let mut used_band = vec![false; bands.len()];
            for bi in 0..bands.len() {
                if used_band[bi] {
                    continue;
                }
                let seed = bands[bi];
                let mut col_bands: Vec<(usize, HollowBand)> = bands
                    .iter()
                    .copied()
                    .enumerate()
                    .filter(|&(idx, b)| !used_band[idx] && (b.cx - seed.cx).abs() <= line_gap * 0.55)
                    .collect();
                col_bands.sort_by(|a, b| a.1.cy.total_cmp(&b.1.cy));

                let mut ci = 0usize;
                while ci < col_bands.len() {
                    let mut chain = vec![col_bands[ci]];
                    let mut cj = ci + 1;
                    while cj < col_bands.len() {
                        let dy = col_bands[cj].1.cy - chain.last().unwrap().1.cy;
                        if dy >= line_gap * 0.35 && dy <= line_gap * 0.68 {
                            chain.push(col_bands[cj]);
                            cj += 1;
                        } else if dy < line_gap * 0.35 {
                            cj += 1;
                        } else {
                            break;
                        }
                    }
                    if chain.len() >= 3 && chain.len() % 2 == 1 {
                        for &(b_idx, _) in &chain {
                            used_band[b_idx] = true;
                        }
                        let phantom_bands: Vec<HollowBand> = chain
                            .iter()
                            .enumerate()
                            .filter_map(|(k, &(_, b))| (k % 2 == 1).then_some(b))
                            .collect();
                        for &idx in &hollow_indices {
                            let c = raw[idx];
                            if phantom_bands.iter().any(|pb| {
                                (c.cx - pb.cx).abs() <= line_gap * 0.55
                                    && (c.cy - pb.cy).abs() <= line_gap * 0.24
                            }) {
                                suppressed_cand_indices.insert(idx);
                            }
                        }
                    }
                    ci = if cj > ci { cj } else { ci + 1 };
                }
            }

            let mut filtered_raw: Vec<RawCand> = if !suppressed_cand_indices.is_empty() {
                raw.into_iter()
                    .enumerate()
                    .filter_map(|(idx, c)| (!suppressed_cand_indices.contains(&idx)).then_some(c))
                    .collect()
            } else {
                raw
            };

            filtered_raw.sort_by(|a, b| b.score.total_cmp(&a.score));
            let mut kept: Vec<RawCand> = Vec::new();
            for cand in filtered_raw {
                let overlaps = kept.iter().any(|k| {
                    (k.cx - cand.cx).abs() < line_gap * 0.92
                        && (k.cy - cand.cy).abs() < line_gap * 0.78
                });
                if !overlaps {
                    kept.push(cand);
                }
            }
            kept.sort_by(|a, b| a.cx.total_cmp(&b.cx));

            // Filter beam-trap hollow phantoms & lyric/text blobs below/above staff
            for cand in &kept {
                let geom = get_system_geometry_at_x(sys, cand.cx);
                let near_ledger = has_nearby_ledger(cand.cx, cand.cy, geom.line_gap);
                if cand.fill == NoteheadFill::Hollow {
                    let shares_column_with_filled = kept.iter().any(|other| {
                        other.fill == NoteheadFill::Filled
                            && (other.cx - cand.cx).abs() < geom.line_gap * 1.15
                            && (other.cy - cand.cy).abs() >= geom.line_gap * 0.8
                    });
                    if shares_column_with_filled && !near_ledger {
                        continue;
                    }
                }

                if sys_bar_zones
                    .iter()
                    .any(|&(min_x, max_x)| cand.cx >= min_x && cand.cx <= max_x)
                {
                    continue;
                }
                let stem = has_vertical_stem(
                    &barline_free_no_staff,
                    width,
                    height,
                    cand.cx,
                    cand.cy,
                    geom.line_gap,
                );
                if cand.fill == NoteheadFill::Filled && stem.direction == StemDirection::None {
                    continue;
                }
                if cand.fill == NoteheadFill::Hollow
                    && stem.direction == StemDirection::None
                    && !near_ledger
                    && (kept.len() > 2
                        || cand.cy < geom.top_y - geom.line_gap * 1.2
                        || cand.cy > geom.bottom_y + geom.line_gap * 1.2)
                {
                    continue;
                }
                if cand.cy > geom.bottom_y + geom.line_gap * 1.15
                    && !near_ledger
                    && !(stem.direction == StemDirection::Up && stem.tip_y <= geom.bottom_y + 3.0)
                {
                    continue;
                }
                if cand.cy < geom.top_y - geom.line_gap * 1.15
                    && !near_ledger
                    && !(stem.direction == StemDirection::Down && stem.tip_y >= geom.top_y - 3.0)
                {
                    continue;
                }

                let staff_pos = y_to_staff_pos(sys, cand.cx, cand.cy);
                let snapped_y = staff_pos_to_y(sys, cand.cx, staff_pos);
                let preliminary_pitch =
                    staff_pos_to_pitch(staff_pos, ClefType::Treble, 0, LocalAccidental::None);

                all_noteheads.push(GuidedNotehead {
                    id: format!("nh-{}-{}", sys.id, all_noteheads.len() + 1),
                    system_id: sys.id.clone(),
                    x: cand.cx,
                    y: snapped_y,
                    fill: NoteheadFill::Filled,
                    staff_pos,
                    preliminary_pitch,
                    stem_direction: StemDirection::Up,
                    stem_length: js_round(geom.line_gap * 3.0),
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
                    voice: None,
                    voices: None,
                });
            }

            prev_x = end_x;
            prev_bar = end_bar;
        }
    }

    let noteheads =
        recompute_guided_noteheads(&all_noteheads, systems, clefs, key_fifths, Some(key_boxes));
    let final_ledger_lines = if existing_ledger_lines.is_some() {
        ledger_lines
    } else {
        ledger_lines
            .into_iter()
            .filter(|ll| {
                let Some(sys) = systems.iter().find(|s| s.id == ll.system_id) else {
                    return false;
                };
                let g = get_system_geometry_at_x(sys, (ll.x0 + ll.x1) / 2.0).line_gap;
                noteheads.iter().any(|nh| {
                    nh.system_id == ll.system_id
                        && nh.x >= ll.x0 - g * 0.55
                        && nh.x <= ll.x1 + g * 0.55
                        && if ll.staff_pos < 0 {
                            nh.staff_pos <= ll.staff_pos
                        } else {
                            nh.staff_pos >= ll.staff_pos
                        }
                })
            })
            .collect()
    };

    NoteheadsResult {
        noteheads,
        ledger_lines: final_ledger_lines,
        beam_spans,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_system(width: f64) -> GuidedStaffSystem {
        GuidedStaffSystem {
            id: "sys-1".to_string(),
            left_x: 40.0,
            right_x: width - 40.0,
            left_top_y: 80.0,
            left_bottom_y: 128.0, // lineGap = 12
            right_top_y: 80.0,
            right_bottom_y: 128.0,
            line_thickness: 2.0,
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

    fn draw_staff(bin: &mut [u8], width: u32, sys: &GuidedStaffSystem) {
        let wu = width as usize;
        let geom = get_system_geometry_at_x(sys, sys.left_x);
        for ly in geom.lines {
            let yi = ly.round() as usize;
            for x in (sys.left_x as usize)..=(sys.right_x as usize) {
                bin[yi * wu + x] = 1;
                bin[(yi + 1) * wu + x] = 1;
            }
        }
    }

    fn draw_hollow_oval(
        bin: &mut [u8],
        width: u32,
        height: u32,
        cx: f64,
        cy: f64,
        rx: f64,
        ry: f64,
    ) {
        let wu = width as usize;
        let x0 = (cx - rx - 1.0).floor().max(0.0) as usize;
        let x1 = (cx + rx + 1.0).ceil().min((width - 1) as f64) as usize;
        let y0 = (cy - ry - 1.0).floor().max(0.0) as usize;
        let y1 = (cy + ry + 1.0).ceil().min((height - 1) as f64) as usize;
        for y in y0..=y1 {
            let dy = (y as f64 - cy) / ry;
            for x in x0..=x1 {
                let dx = (x as f64 - cx) / rx;
                let d2 = dx * dx + dy * dy;
                if (0.28..=1.08).contains(&d2) {
                    bin[y * wu + x] = 1;
                }
            }
        }
    }

    #[test]
    fn stacked_hollow_third_chord_suppresses_inter_note_phantoms() {
        let width = 320u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64);
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        // Two stacked hollow noteheads a third apart (staffPos 2 -> y=116, staffPos 4 -> y=104)
        let cx = 180.0;
        draw_hollow_oval(&mut bin, width, height, cx, 104.0, 6.2, 4.7);
        draw_hollow_oval(&mut bin, width, height, cx, 116.0, 6.2, 4.7);
        // Shared up-stem on the right edge
        for y in 66..=116 {
            bin[y * wu + 186] = 1;
            bin[y * wu + 187] = 1;
        }

        let res = detect_guided_step3_noteheads_with_ledger_lines(
            &bin, width, height, &[sys], &[], &[], 0, &[], None, None, None, None,
        );
        assert_eq!(res.noteheads.len(), 2, "expected 2 chord notes, got {:?}", res.noteheads);
        let mut positions: Vec<i32> = res.noteheads.iter().map(|n| n.staff_pos).collect();
        positions.sort();
        assert_eq!(positions, vec![2, 4]);
    }

    #[test]
    fn ledger_line_prepass_accepts_ledger_and_rejects_slur_apex() {
        let width = 360u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64);
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        // Real ledger line at staffPos = -2 (y = 140) centered at x=120..146 with notehead body in center
        for x in 120..=146 {
            bin[140 * wu + x] = 1;
            bin[141 * wu + x] = 1;
        }
        draw_hollow_oval(&mut bin, width, height, 133.0, 140.0, 6.2, 4.7);

        // Slur apex at staffPos = -2 (y = 140) centered at x=230..256 curving downward on both ends
        for x in 230..=256 {
            bin[140 * wu + x] = 1;
            bin[141 * wu + x] = 1;
        }
        for dx in 1..=6usize {
            let y_curve = 140 + dx;
            bin[y_curve * wu + (230 - dx)] = 1;
            bin[(y_curve + 1) * wu + (230 - dx)] = 1;
            bin[y_curve * wu + (256 + dx)] = 1;
            bin[(y_curve + 1) * wu + (256 + dx)] = 1;
        }

        let no_staff = remove_staff_lines_for_guided_systems(&bin, width, height, &[sys.clone()]);
        let beam_mask = vec![0u8; wu * height as usize];
        let ledgers = detect_guided_ledger_lines(
            &no_staff, &beam_mask, width, height, &[sys], &[], &[], &[], None, None,
        );
        assert!(
            ledgers.iter().any(|l| l.x0 <= 125.0 && l.x1 >= 140.0 && l.staff_pos == -2),
            "real ledger line should be detected: {:?}",
            ledgers
        );
        assert!(
            !ledgers.iter().any(|l| l.x0 >= 210.0 && l.x1 <= 275.0),
            "slur apex should be rejected as ledger line: {:?}",
            ledgers
        );
    }

    #[test]
    fn extract_beams_keeps_straight_beam_and_rejects_curved_slur() {
        let width = 360u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64);
        let mut no_staff = vec![0u8; wu * height as usize];
        let mut beam_mask = vec![0u8; wu * height as usize];

        // Straight sloped beam (thickness 5px) from x=80..160
        for x in 80..=160usize {
            let cy = 62.0 + ((x - 80) as f64) * 0.1;
            let y0 = (cy - 2.0).round() as usize;
            let y1 = (cy + 2.0).round() as usize;
            for y in y0..=y1 {
                no_staff[y * wu + x] = 1;
            }
        }

        // Strongly curved slur (thickness 5px) from x=200..280
        for x in 200..=280usize {
            let norm = (x as f64 - 240.0) / 40.0;
            let cy = 58.0 + norm * norm * 14.0;
            let y0 = (cy - 2.0).round() as usize;
            let y1 = (cy + 2.0).round() as usize;
            for y in y0..=y1 {
                no_staff[y * wu + x] = 1;
            }
        }

        let spans = mark_guided_system_beams(
            &no_staff, &mut beam_mask, width, height, &sys, 40.0, 320.0,
        );
        assert_eq!(spans.len(), 1, "only straight beam should remain: {:?}", spans);
        assert!(spans[0].start_x <= 82.0 && spans[0].end_x >= 158.0);
    }

    #[test]
    fn has_vertical_stem_rounds_fractional_y_and_traces_tilt_and_gaps() {
        let height = 140u32;
        let line_gap = 12.0;

        // Fractional cy values (.5, .25, .875) on both odd and even widths must find the true stem.
        for &(width, cy) in &[(101u32, 80.5), (100u32, 80.25), (110u32, 80.875)] {
            let mut buf = vec![0u8; (width * height) as usize];
            for y in 42..=79usize {
                buf[y * (width as usize) + 36] = 1;
            }
            let stem = has_vertical_stem(&buf, width, height, 30.0, cy, line_gap);
            assert_eq!(stem.direction, StemDirection::Up, "width={width} cy={cy}");
            assert!((stem.stem_x - 36.0).abs() <= 0.1);
            assert!((stem.tip_y - 42.0).abs() <= 0.1);
        }

        // Slightly tilted stem (±1px horizontal drift) with a 2px staff-removal gap must be traced cleanly.
        let width = 120u32;
        let wu = width as usize;
        let mut tilted = vec![0u8; wu * (height as usize)];
        for dy in 2..=38usize {
            let y = 80 - dy;
            if dy == 16 || dy == 17 {
                continue; // 2px gap from staff line removal
            }
            let x = if dy >= 22 { 37 } else { 36 };
            tilted[y * wu + x] = 1;
        }
        let stem_tilted = has_vertical_stem(&tilted, width, height, 30.0, 80.4, line_gap);
        assert_eq!(stem_tilted.direction, StemDirection::Up);
        assert_eq!(stem_tilted.tip_y, 42.0);
        assert_eq!(stem_tilted.stem_x, 37.0);
    }
}
