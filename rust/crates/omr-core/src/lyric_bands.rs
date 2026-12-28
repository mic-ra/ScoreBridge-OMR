use std::collections::{BTreeMap, HashMap, HashSet};

use crate::preprocess::js_round;
use crate::types::{
    ArcPlacement, ChordSearchBand, GuidedArc, GuidedBarline, GuidedBeam, GuidedClefItem,
    GuidedHarmonyItem, GuidedKeySignatureBox, GuidedNotehead, GuidedRest, GuidedStaffSystem,
    GuidedTimeSignature, LyricRowBand, LyricSearchBand, StaffGroupType, StemDirection,
};

#[derive(Debug, Clone, Copy)]
struct LyricCompBox {
    x0: i32,
    y0: i32,
    x1: i32,
    y1: i32,
    ink_count: usize,
}

#[derive(Debug, Clone)]
struct LyricSyllableToken {
    #[allow(dead_code)]
    box_rect: LyricCompBox,
    #[allow(dead_code)]
    has_dash_after: bool,
    #[allow(dead_code)]
    has_extender_after: bool,
}

#[derive(Debug, Clone)]
struct LyricRowCluster {
    y_mid: f64,
    y0: i32,
    y1: i32,
    raw_glyph_count: usize,
    #[allow(dead_code)]
    glyphs: Vec<LyricCompBox>,
    #[allow(dead_code)]
    dashes: Vec<LyricCompBox>,
    #[allow(dead_code)]
    extenders: Vec<LyricCompBox>,
    tokens: Vec<LyricSyllableToken>,
}

#[derive(Debug, Clone, Copy)]
struct ExclRect {
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
}

#[derive(Debug, Clone, Copy)]
struct ArcGeom {
    start_x: f64,
    end_x: f64,
    start_y: f64,
    end_y: f64,
    curve_offset_y: f64,
}

#[derive(Debug, Clone, Default)]
pub struct DetectLyricBandsOptions<'a> {
    pub clefs: &'a [GuidedClefItem],
    pub key_boxes: &'a [GuidedKeySignatureBox],
    pub time_signature: Option<&'a GuidedTimeSignature>,
    pub time_signatures: Option<&'a [GuidedTimeSignature]>,
    pub barlines: &'a [GuidedBarline],
    pub noteheads: &'a [GuidedNotehead],
    pub beams: &'a [GuidedBeam],
    pub rests: &'a [GuidedRest],
    pub arcs: &'a [GuidedArc],
    pub harmonies: &'a [GuidedHarmonyItem],
    pub chord_search_bands: Option<&'a BTreeMap<String, ChordSearchBand>>,
    pub search_bands: Option<&'a BTreeMap<String, LyricSearchBand>>,
}

fn get_system_avg_gap(sys: &GuidedStaffSystem) -> f64 {
    let lh = (16.0_f64).max(sys.left_bottom_y - sys.left_top_y);
    let rh = (16.0_f64).max(sys.right_bottom_y - sys.right_top_y);
    (6.0_f64).max((lh + rh) / 8.0)
}

fn get_system_bottom_at_x(sys: &GuidedStaffSystem, x: f64) -> f64 {
    let span = (1.0_f64).max(sys.right_x - sys.left_x);
    let t = ((x - sys.left_x) / span).clamp(0.0, 1.0);
    sys.left_bottom_y + (sys.right_bottom_y - sys.left_bottom_y) * t
}

fn get_system_header_right_x(
    sys: &GuidedStaffSystem,
    avg_gap: f64,
    clefs: &[GuidedClefItem],
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
) -> f64 {
    let mut max_x = sys.left_x + avg_gap * 2.4;
    for c in clefs {
        if c.system_id == sys.id {
            max_x = max_x.max(c.x + c.width.unwrap_or(avg_gap * 2.2) + avg_gap * 0.2);
        }
    }
    for kb in key_boxes {
        if kb.system_id == sys.id && kb.fifths != Some(0) {
            max_x = max_x.max(kb.end_x + avg_gap * 0.2);
        }
    }
    let single_slice;
    let ts_list: &[GuidedTimeSignature] = if let Some(list) = time_signatures {
        if !list.is_empty() {
            list
        } else if let Some(ts) = time_signature {
            single_slice = [ts.clone()];
            &single_slice
        } else {
            &[]
        }
    } else if let Some(ts) = time_signature {
        single_slice = [ts.clone()];
        &single_slice
    } else {
        &[]
    };

    for ts in ts_list {
        if ts.system_id.is_none() || ts.system_id.as_deref() == Some(sys.id.as_str()) {
            max_x = max_x.max(ts.x + avg_gap * 1.8);
        }
    }
    max_x
}

pub fn get_grand_staff_lower_system_ids(systems: &[&GuidedStaffSystem]) -> HashSet<String> {
    let mut by_group: HashMap<&str, Vec<(&str, f64)>> = HashMap::new();
    for &sys in systems {
        if sys.staff_group_type != Some(StaffGroupType::GrandStaff) {
            continue;
        }
        let Some(ref group_id) = sys.grand_staff_group_id else {
            continue;
        };
        if group_id.is_empty() {
            continue;
        }
        by_group
            .entry(group_id.as_str())
            .or_default()
            .push((sys.id.as_str(), (sys.left_top_y + sys.right_top_y) / 2.0));
    }

    let mut lower_ids = HashSet::new();
    for group in by_group.values_mut() {
        if group.len() < 2 {
            continue;
        }
        group.sort_by(|a, b| a.1.total_cmp(&b.1));
        for &(id, _) in &group[1..] {
            lower_ids.insert(id.to_string());
        }
    }
    lower_ids
}

fn build_down_stem_mask(
    bin: &[u8],
    width: u32,
    height: u32,
    bx0: i32,
    bx1: i32,
    by1: i32,
    staff_bottom_line_y: f64,
    avg_gap: f64,
) -> Vec<u8> {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let w_span = (bx1 - bx0 + 1).max(0) as usize;
    let mut mask = vec![0u8; w_span];
    let probe_top = (js_round(staff_bottom_line_y - avg_gap * 0.35) as i32).max(0);
    let probe_bottom = (h - 1)
        .min(by1)
        .min(js_round(staff_bottom_line_y + avg_gap * 3.2) as i32);

    let min_run = (6.0_f64).max(avg_gap * 0.95);
    let break_run = avg_gap * 0.85;

    for x in bx0..=bx1 {
        if x < 0 || x >= w {
            continue;
        }
        let mut run = 0i32;
        let mut max_run = 0i32;
        let xu = x as usize;
        for y in probe_top..=probe_bottom {
            if bin[(y as usize) * wu + xu] == 1 {
                run += 1;
                if run > max_run {
                    max_run = run;
                }
            } else {
                if (run as f64) >= break_run {
                    break;
                }
                run = 0;
            }
        }
        if (max_run as f64) >= min_run {
            mask[(x - bx0) as usize] = 1;
        }
    }
    mask
}

#[allow(clippy::too_many_arguments)]
fn extract_lyric_components_2d(
    bin: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    bx0: i32,
    bx1: i32,
    by0: i32,
    by1: i32,
    avg_gap: f64,
    header_right_x: f64,
    noteheads: &[GuidedNotehead],
    rests: &[GuidedRest],
    barlines: &[GuidedBarline],
    beams: &[GuidedBeam],
    arcs: &[GuidedArc],
) -> Vec<LyricCompBox> {
    let cw = bx1 - bx0 + 1;
    let ch = by1 - by0 + 1;
    if cw <= 4 || ch <= 4 {
        return Vec::new();
    }
    let cwu = cw as usize;
    let chu = ch as usize;
    let wu = width as usize;
    let w = width as i32;
    let h = height as i32;

    let mid_bottom_y = get_system_bottom_at_x(sys, ((bx0 + bx1) as f64) / 2.0);
    let stem_col_mask =
        build_down_stem_mask(bin, width, height, bx0, bx1, by1, mid_bottom_y, avg_gap);

    let mut excl_rects: Vec<ExclRect> = Vec::new();

    // 1. Clef curl, key signature & time signature overhang below staff bottom
    if header_right_x > bx0 as f64 {
        excl_rects.push(ExclRect {
            x0: bx0 as f64,
            y0: by0 as f64,
            x1: header_right_x,
            y1: (by1 as f64).min(mid_bottom_y + avg_gap * 1.65),
        });
    }

    // 2. Barline tips at staff bottom
    for bl in barlines {
        if bl.system_id != sys.id {
            continue;
        }
        let sb = get_system_bottom_at_x(sys, bl.x);
        excl_rects.push(ExclRect {
            x0: bl.x - 3.0,
            y0: sb - avg_gap * 0.5,
            x1: bl.x + 3.0,
            y1: sb + avg_gap * 0.85,
        });
    }

    // 3. Noteheads below/near staff bottom, ledger bars, and downward stems
    for nh in noteheads {
        if nh.system_id != sys.id {
            continue;
        }
        let sb = get_system_bottom_at_x(sys, nh.x);
        if nh.y >= sb - avg_gap * 0.6 {
            excl_rects.push(ExclRect {
                x0: nh.x - avg_gap * 1.05,
                y0: nh.y - avg_gap * 0.9,
                x1: nh.x + avg_gap * 1.05,
                y1: nh.y + avg_gap * 0.95,
            });
            for k in 1..=3 {
                let ledger_y = sb + (k as f64) * avg_gap;
                if nh.y >= ledger_y - avg_gap * 0.55 {
                    excl_rects.push(ExclRect {
                        x0: nh.x - avg_gap * 1.45,
                        y0: ledger_y - 3.0,
                        x1: nh.x + avg_gap * 1.45,
                        y1: ledger_y + 3.0,
                    });
                }
            }
        }
        let is_down_stem = nh.stem_direction == StemDirection::Down
            || nh
                .voices
                .as_ref()
                .map_or(false, |vs| vs.iter().any(|&v| v == 2 || v == 4));
        if is_down_stem && nh.y >= sb - avg_gap * 2.2 {
            excl_rects.push(ExclRect {
                x0: nh.x - avg_gap * 0.85,
                y0: (by0 as f64).max(nh.y),
                x1: nh.x + avg_gap * 0.5,
                y1: (sb + avg_gap * 3.8).min(nh.y + avg_gap * 3.6),
            });
        }
    }

    // 4. Rests below/near staff bottom
    for r in rests {
        if r.system_id != sys.id {
            continue;
        }
        let sb = get_system_bottom_at_x(sys, r.x);
        if r.y >= sb - avg_gap * 0.4 {
            excl_rects.push(ExclRect {
                x0: r.x - avg_gap * 0.85,
                y0: r.y - avg_gap * 1.1,
                x1: r.x + avg_gap * 0.85,
                y1: r.y + avg_gap * 1.1,
            });
        }
    }

    // 5. Below-staff beams
    let below_beams: Vec<&GuidedBeam> = beams
        .iter()
        .filter(|b| {
            b.system_id == sys.id
                && (b.start_y >= get_system_bottom_at_x(sys, b.start_x) - avg_gap * 0.4
                    || b.end_y >= get_system_bottom_at_x(sys, b.end_x) - avg_gap * 0.4)
        })
        .collect();

    // 6. Below-staff or adjacent-above slurs/ties resolved from notehead positions
    let note_by_id: HashMap<&str, &GuidedNotehead> =
        noteheads.iter().map(|nh| (nh.id.as_str(), nh)).collect();
    let mut relevant_arc_geoms: Vec<ArcGeom> = Vec::new();
    for a in arcs {
        let (Some(&n1), Some(&n2)) = (
            note_by_id.get(a.start_note_id.as_str()),
            note_by_id.get(a.end_note_id.as_str()),
        ) else {
            continue;
        };
        let y_off = if a.placement == ArcPlacement::Below {
            avg_gap * 0.6
        } else {
            -avg_gap * 0.6
        };
        let start_y = n1.y + y_off;
        let end_y = n2.y + y_off;
        let dir = if a.placement == ArcPlacement::Below {
            1.0
        } else {
            -1.0
        };
        let arch_base = if a.arch_height != 0.0 {
            a.arch_height
        } else {
            avg_gap * 1.4
        };
        let arch = (avg_gap * 0.7).max(arch_base) * dir;
        let mid_ctrl = (start_y + end_y) / 2.0 + arch;
        let min_arc_y = start_y.min(end_y).min(mid_ctrl);
        let max_arc_y = start_y.max(end_y).max(mid_ctrl);
        if max_arc_y < (by0 as f64) - 4.0 || min_arc_y > (by1 as f64) + 4.0 {
            continue;
        }
        let is_current_below = a.system_id == sys.id
            && (a.placement == ArcPlacement::Below || n1.y.max(n2.y) >= mid_bottom_y - avg_gap);
        let is_adjacent_above = a.system_id != sys.id && a.placement == ArcPlacement::Above;
        if !is_current_below && !is_adjacent_above {
            continue;
        }
        relevant_arc_geoms.push(ArcGeom {
            start_x: n1.x,
            end_x: n2.x,
            start_y,
            end_y,
            curve_offset_y: arch,
        });
    }

    let is_masked = |abs_x: i32, abs_y: i32| -> bool {
        let ax = abs_x as f64;
        let ay = abs_y as f64;
        let sb_at_x = get_system_bottom_at_x(sys, ax);
        let col_idx = abs_x - bx0;
        if col_idx >= 0
            && (col_idx as usize) < stem_col_mask.len()
            && stem_col_mask[col_idx as usize] == 1
            && ay <= sb_at_x + avg_gap * 2.9
        {
            return true;
        }
        for ex in &excl_rects {
            if ax >= ex.x0 && ax <= ex.x1 && ay >= ex.y0 && ay <= ex.y1 {
                return true;
            }
        }
        for &bm in &below_beams {
            let min_x = bm.start_x.min(bm.end_x) - 3.0;
            let max_x = bm.start_x.max(bm.end_x) + 3.0;
            if ax >= min_x && ax <= max_x {
                let span = (1.0_f64).max(bm.end_x - bm.start_x);
                let t = ((ax - bm.start_x) / span).clamp(0.0, 1.0);
                let beam_y = bm.start_y + (bm.end_y - bm.start_y) * t;
                if (ay - beam_y).abs() <= avg_gap * 0.72 {
                    return true;
                }
            }
        }
        for arc in &relevant_arc_geoms {
            let min_x = arc.start_x.min(arc.end_x) - 3.0;
            let max_x = arc.start_x.max(arc.end_x) + 3.0;
            if ax >= min_x && ax <= max_x {
                let span = (1.0_f64).max(arc.end_x - arc.start_x);
                let t = ((ax - arc.start_x) / span).clamp(0.0, 1.0);
                let mid_y = (arc.start_y + arc.end_y) / 2.0 + arc.curve_offset_y;
                let omt = 1.0 - t;
                let arc_y = omt * omt * arc.start_y + 2.0 * omt * t * mid_y + t * t * arc.end_y;
                if (ay - arc_y).abs() <= (4.0_f64).max(avg_gap * 0.48) {
                    return true;
                }
            }
        }
        false
    };

    let mut visited = vec![0u8; cwu * chu];
    let mut comps: Vec<LyricCompBox> = Vec::new();
    let mut queue: Vec<(i32, i32)> = Vec::new();

    for ly in 0..ch {
        let abs_y = by0 + ly;
        if abs_y < 0 || abs_y >= h {
            continue;
        }
        for lx in 0..cw {
            let idx = (ly as usize) * cwu + (lx as usize);
            if visited[idx] != 0 {
                continue;
            }
            let abs_x = bx0 + lx;
            if abs_x < 0 || abs_x >= w {
                continue;
            }
            if bin[(abs_y as usize) * wu + (abs_x as usize)] != 1 || is_masked(abs_x, abs_y) {
                continue;
            }

            visited[idx] = 1;
            queue.clear();
            queue.push((lx, ly));
            let mut head = 0usize;

            let mut min_x = abs_x;
            let mut max_x = abs_x;
            let mut min_y = abs_y;
            let mut max_y = abs_y;
            let mut ink_count = 0usize;

            while head < queue.len() {
                let (cx, cy) = queue[head];
                head += 1;
                let ax = bx0 + cx;
                let ay = by0 + cy;
                ink_count += 1;
                if ax < min_x {
                    min_x = ax;
                }
                if ax > max_x {
                    max_x = ax;
                }
                if ay < min_y {
                    min_y = ay;
                }
                if ay > max_y {
                    max_y = ay;
                }

                for dy in -1..=1 {
                    let ny = cy + dy;
                    if ny < 0 || ny >= ch {
                        continue;
                    }
                    let nay = by0 + ny;
                    if nay < 0 || nay >= h {
                        continue;
                    }
                    for dx in -1..=1 {
                        if dx == 0 && dy == 0 {
                            continue;
                        }
                        let nx = cx + dx;
                        if nx < 0 || nx >= cw {
                            continue;
                        }
                        let n_idx = (ny as usize) * cwu + (nx as usize);
                        if visited[n_idx] != 0 {
                            continue;
                        }
                        let nax = bx0 + nx;
                        if nax < 0 || nax >= w {
                            continue;
                        }
                        if bin[(nay as usize) * wu + (nax as usize)] == 1 && !is_masked(nax, nay) {
                            visited[n_idx] = 1;
                            queue.push((nx, ny));
                        }
                    }
                }
            }

            let bw = max_x - min_x + 1;
            let bh = max_y - min_y + 1;
            if ink_count < 2 {
                continue;
            }
            if (bh as f64) > (24.0_f64).max(avg_gap * 3.8) || (bw as f64) > avg_gap * 16.0 {
                continue;
            }
            if min_y <= by0 && max_y >= by1 && (bh as f64) > avg_gap * 2.5 {
                continue;
            }

            let box_area = (bw as usize) * (bh as usize);
            let fill_ratio = (ink_count as f64) / (box_area.max(1) as f64);
            if (bw as f64) >= avg_gap * 2.3 && fill_ratio < 0.14 && (bh as f64) >= avg_gap * 0.55 {
                continue;
            }

            comps.push(LyricCompBox {
                x0: min_x,
                y0: min_y,
                x1: max_x,
                y1: max_y,
                ink_count,
            });
        }
    }

    comps
}

fn is_horizontal_dash_comp(c: LyricCompBox, avg_gap: f64) -> bool {
    let bw = (c.x1 - c.x0 + 1) as f64;
    let bh = (c.y1 - c.y0 + 1) as f64;
    bw >= 3.0
        && bw <= avg_gap * 1.4
        && bh >= 1.0
        && bh <= (4.0_f64).max(avg_gap * 0.4)
        && bw / bh >= 1.75
}

fn is_horizontal_extender_comp(c: LyricCompBox, avg_gap: f64) -> bool {
    let bw = (c.x1 - c.x0 + 1) as f64;
    let bh = (c.y1 - c.y0 + 1) as f64;
    bw > avg_gap * 1.4 && bh >= 1.0 && bh <= (4.0_f64).max(avg_gap * 0.35) && bw / bh >= 4.0
}

fn is_small_diacritic_or_punct(c: LyricCompBox, avg_gap: f64) -> bool {
    let bw = (c.x1 - c.x0 + 1) as f64;
    let bh = (c.y1 - c.y0 + 1) as f64;
    bw <= (5.0_f64).max(avg_gap * 0.4)
        && bh <= (5.0_f64).max(avg_gap * 0.4)
        && c.ink_count <= 14usize.max(js_round(avg_gap * 1.4) as usize)
}

fn group_into_lyric_rows(comps: Vec<LyricCompBox>, avg_gap: f64) -> Vec<LyricRowCluster> {
    if comps.is_empty() {
        return Vec::new();
    }

    let mut dashes = Vec::new();
    let mut extenders = Vec::new();
    let mut small_marks = Vec::new();
    let mut body_comps = Vec::new();

    for c in comps {
        if is_horizontal_extender_comp(c, avg_gap) {
            extenders.push(c);
        } else if is_horizontal_dash_comp(c, avg_gap) {
            dashes.push(c);
        } else if is_small_diacritic_or_punct(c, avg_gap) {
            small_marks.push(c);
        } else {
            body_comps.push(c);
        }
    }

    if body_comps.is_empty() {
        return Vec::new();
    }

    let mut sorted_bodies = body_comps;
    sorted_bodies.sort_by(|a, b| {
        let ma = ((a.y0 + a.y1) as f64) / 2.0;
        let mb = ((b.y0 + b.y1) as f64) / 2.0;
        ma.total_cmp(&mb)
    });

    struct RawRow {
        glyphs: Vec<LyricCompBox>,
        dashes: Vec<LyricCompBox>,
        extenders: Vec<LyricCompBox>,
        y0: i32,
        y1: i32,
        y_mid: f64,
    }

    let mut raw_rows: Vec<RawRow> = Vec::new();
    for c in sorted_bodies {
        let c_mid = ((c.y0 + c.y1) as f64) / 2.0;
        let c_h = c.y1 - c.y0 + 1;
        let mut best_idx: Option<usize> = None;
        let mut best_score = -1.0_f64;

        for (r_idx, row) in raw_rows.iter().enumerate() {
            let overlap = (row.y1.min(c.y1) - row.y0.max(c.y0)) as f64;
            let min_h = 1.0_f64.max((row.y1 - row.y0 + 1).min(c_h) as f64);
            let mid_dist = (row.y_mid - c_mid).abs();
            let same_row = overlap >= min_h * 0.22 || mid_dist <= (5.0_f64).max(avg_gap * 0.65);
            if same_row {
                let score = overlap - mid_dist * 0.5;
                if score > best_score {
                    best_score = score;
                    best_idx = Some(r_idx);
                }
            }
        }

        if let Some(r_idx) = best_idx {
            let row = &mut raw_rows[r_idx];
            row.glyphs.push(c);
            row.y0 = row.y0.min(c.y0);
            row.y1 = row.y1.max(c.y1);
            let sum: f64 = row.glyphs.iter().map(|g| ((g.y0 + g.y1) as f64) / 2.0).sum();
            row.y_mid = sum / (row.glyphs.len() as f64);
        } else {
            raw_rows.push(RawRow {
                glyphs: vec![c],
                dashes: Vec::new(),
                extenders: Vec::new(),
                y0: c.y0,
                y1: c.y1,
                y_mid: c_mid,
            });
        }
    }

    raw_rows.sort_by(|a, b| a.y_mid.total_cmp(&b.y_mid));

    // Attach small marks (umlaut dots above, i-dots, commas/periods at baseline)
    for m in small_marks {
        let m_mid_y = ((m.y0 + m.y1) as f64) / 2.0;
        let m_mid_x = ((m.x0 + m.x1) as f64) / 2.0;
        let mut best_idx: Option<usize> = None;
        let mut best_dist = avg_gap * 1.1;

        for (r_idx, row) in raw_rows.iter().enumerate() {
            let top_limit = (row.y0 as f64) - (6.0_f64).max(avg_gap * 0.65);
            let bot_limit = (row.y1 as f64) + (4.0_f64).max(avg_gap * 0.45);
            if m_mid_y >= top_limit && m_mid_y <= bot_limit {
                let d = (m_mid_y - row.y_mid).abs();
                if d < best_dist {
                    best_dist = d;
                    best_idx = Some(r_idx);
                }
            }
        }
        let Some(r_idx) = best_idx else {
            continue;
        };
        let row = &mut raw_rows[r_idx];
        if let Some(host) = row
            .glyphs
            .iter_mut()
            .find(|g| m_mid_x >= (g.x0 as f64) - 4.0 && m_mid_x <= (g.x1 as f64) + 4.0)
        {
            host.x0 = host.x0.min(m.x0);
            host.y0 = host.y0.min(m.y0);
            host.x1 = host.x1.max(m.x1);
            host.y1 = host.y1.max(m.y1);
            host.ink_count += m.ink_count;
        } else {
            row.glyphs.push(m);
        }
    }

    // Attach horizontal hyphens `-` and extenders `_` to the matching row
    for dash in dashes {
        let d_mid_y = ((dash.y0 + dash.y1) as f64) / 2.0;
        let mut best_idx: Option<usize> = None;
        let mut best_dist = avg_gap * 0.9;
        for (r_idx, row) in raw_rows.iter().enumerate() {
            if d_mid_y >= (row.y0 as f64) - 2.0 && d_mid_y <= (row.y1 as f64) + 2.0 {
                let d = (d_mid_y - row.y_mid).abs();
                if d < best_dist {
                    best_dist = d;
                    best_idx = Some(r_idx);
                }
            }
        }
        if let Some(r_idx) = best_idx {
            raw_rows[r_idx].dashes.push(dash);
        }
    }

    for ext in extenders {
        let e_mid_y = ((ext.y0 + ext.y1) as f64) / 2.0;
        let mut best_idx: Option<usize> = None;
        let mut best_dist = avg_gap * 0.9;
        for (r_idx, row) in raw_rows.iter().enumerate() {
            if e_mid_y >= (row.y0 as f64) - 2.0 && e_mid_y <= (row.y1 as f64) + 4.0 {
                let d = (e_mid_y - row.y_mid).abs();
                if d < best_dist {
                    best_dist = d;
                    best_idx = Some(r_idx);
                }
            }
        }
        if let Some(r_idx) = best_idx {
            raw_rows[r_idx].extenders.push(ext);
        }
    }

    let intra_syllable_gap = (js_round(avg_gap * 0.42) as i32).max(3);
    let mut out_rows: Vec<LyricRowCluster> = Vec::new();

    for rr in raw_rows {
        let raw_glyph_count = rr.glyphs.len();
        let mut sorted_x = rr.glyphs;
        sorted_x.sort_by_key(|a| a.x0);

        let mut merged_boxes: Vec<LyricCompBox> = Vec::new();
        let mut cur: Option<LyricCompBox> = None;
        for g in sorted_x {
            let Some(mut c) = cur else {
                cur = Some(g);
                continue;
            };
            let has_dash_between = rr.dashes.iter().any(|d| {
                let dm = ((d.x0 + d.x1) as f64) / 2.0;
                dm >= (c.x1 as f64) - 1.0 && dm <= (g.x0 as f64) + 1.0
            });
            if !has_dash_between && g.x0 - c.x1 <= intra_syllable_gap {
                c.x0 = c.x0.min(g.x0);
                c.y0 = c.y0.min(g.y0);
                c.x1 = c.x1.max(g.x1);
                c.y1 = c.y1.max(g.y1);
                c.ink_count += g.ink_count;
                cur = Some(c);
            } else {
                merged_boxes.push(c);
                cur = Some(g);
            }
        }
        if let Some(c) = cur {
            merged_boxes.push(c);
        }

        let valid_boxes: Vec<LyricCompBox> = merged_boxes
            .into_iter()
            .filter(|b| {
                let bw = (b.x1 - b.x0 + 1) as f64;
                let bh = (b.y1 - b.y0 + 1) as f64;
                if b.ink_count < 5 {
                    return false;
                }
                if bw < (2.0_f64).max(avg_gap * 0.2) || bw > avg_gap * 16.0 {
                    return false;
                }
                if bh < (4.0_f64).max(avg_gap * 0.34) || bh > avg_gap * 3.2 {
                    return false;
                }
                true
            })
            .collect();

        if valid_boxes.is_empty() {
            continue;
        }

        let mut tokens: Vec<LyricSyllableToken> = valid_boxes
            .iter()
            .map(|&b| LyricSyllableToken {
                box_rect: b,
                has_dash_after: false,
                has_extender_after: false,
            })
            .collect();

        for dash in &rr.dashes {
            let d_mid_x = ((dash.x0 + dash.x1) as f64) / 2.0;
            for i in 0..tokens.len() {
                let left_x1 = tokens[i].box_rect.x1;
                let right_x0 = tokens.get(i + 1).map(|t| t.box_rect.x0);
                if let Some(rx0) = right_x0 {
                    if d_mid_x >= (left_x1 as f64) - 2.0 && d_mid_x <= (rx0 as f64) + 2.0 {
                        tokens[i].has_dash_after = true;
                        break;
                    }
                }
                if dash.x0 >= left_x1 - 2 && ((dash.x0 - left_x1) as f64) <= avg_gap * 2.5 {
                    tokens[i].has_dash_after = true;
                    break;
                }
            }
        }

        for ext in &rr.extenders {
            for i in 0..tokens.len() {
                let left_x1 = tokens[i].box_rect.x1;
                let max_right = tokens
                    .get(i + 1)
                    .map(|t| (t.box_rect.x0 as f64) + 4.0)
                    .unwrap_or(f64::INFINITY);
                if ext.x0 >= left_x1 - 2
                    && ((ext.x0 - left_x1) as f64) <= avg_gap * 1.5
                    && (ext.x1 as f64) <= max_right
                {
                    tokens[i].has_extender_after = true;
                    break;
                }
            }
        }

        let y0 = valid_boxes.iter().map(|t| t.y0).min().unwrap_or(0);
        let y1 = valid_boxes.iter().map(|t| t.y1).max().unwrap_or(0);
        out_rows.push(LyricRowCluster {
            y_mid: rr.y_mid,
            y0,
            y1,
            raw_glyph_count,
            glyphs: valid_boxes,
            dashes: rr.dashes,
            extenders: rr.extenders,
            tokens,
        });
    }

    out_rows
}

fn detect_band_and_rows_for_system(
    bin: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    next_sys: Option<&GuidedStaffSystem>,
    options: &DetectLyricBandsOptions<'_>,
    manual_band: Option<&LyricSearchBand>,
) -> (LyricSearchBand, Vec<LyricRowCluster>) {
    let h_i = height as i32;
    let w_i = width as i32;
    let avg_gap = get_system_avg_gap(sys);
    let bottom_y = sys.left_bottom_y.max(sys.right_bottom_y);
    let min_allowed_top = (h_i - 20).min(js_round(bottom_y + (7.0_f64).max(avg_gap * 1.3)) as i32);
    let x_start = ((sys.left_x - avg_gap * 0.4).floor() as i32).max(0);
    let x_end = ((sys.right_x - 4.0).ceil() as i32).min(w_i - 1);

    let mut scan_top = min_allowed_top;
    let mut scan_bottom = (h_i - 4).min(js_round((scan_top as f64) + avg_gap * 22.0) as i32);
    let mut is_manual_bounds = false;

    if let Some(mb) = manual_band {
        if mb.top_y.is_finite() && mb.bottom_y.is_finite() && mb.bottom_y > mb.top_y + 6.0 {
            scan_top = (js_round(mb.top_y) as i32).min(h_i - 10).max(0);
            scan_bottom = (scan_top + 12).max((h_i - 2).min(js_round(mb.bottom_y) as i32));
            is_manual_bounds = true;
        }
    }

    if !is_manual_bounds {
        if let Some(ns) = next_sys {
            let next_top = ns.left_top_y.min(ns.right_top_y);
            let mut upper_bound_of_next = js_round(next_top - avg_gap * 1.9) as i32;

            let next_harmonies: Vec<&GuidedHarmonyItem> = options
                .harmonies
                .iter()
                .filter(|h| h.system_id == ns.id)
                .collect();
            if !next_harmonies.is_empty() {
                let min_hy = next_harmonies
                    .iter()
                    .map(|h| h.y)
                    .fold(f64::INFINITY, f64::min);
                upper_bound_of_next = upper_bound_of_next
                    .min(js_round(min_hy - (4.0_f64).max(avg_gap * 0.5)) as i32);
            } else if let Some(csb) = options
                .chord_search_bands
                .and_then(|m| m.get(ns.id.as_str()))
            {
                if csb.top_y > bottom_y + avg_gap * 2.5 {
                    upper_bound_of_next =
                        upper_bound_of_next.min(js_round(csb.top_y - 2.0) as i32);
                }
            }
            scan_bottom = (scan_top + 14).max((h_i - 4).min(upper_bound_of_next));
        }
    }

    let mut clusters: Vec<LyricRowCluster> = Vec::new();
    if x_end > x_start + 10 && scan_bottom > scan_top + 6 {
        let header_right_x = get_system_header_right_x(
            sys,
            avg_gap,
            options.clefs,
            options.key_boxes,
            options.time_signature,
            options.time_signatures,
        );
        let comps = extract_lyric_components_2d(
            bin,
            width,
            height,
            sys,
            x_start,
            x_end,
            scan_top,
            scan_bottom,
            avg_gap,
            header_right_x,
            options.noteheads,
            options.rests,
            options.barlines,
            options.beams,
            options.arcs,
        );
        clusters = group_into_lyric_rows(comps, avg_gap);

        if !is_manual_bounds && !clusters.is_empty() {
            let sys_note_count = options
                .noteheads
                .iter()
                .filter(|n| n.system_id == sys.id)
                .count();
            let max_row_glyphs = clusters.iter().map(|c| c.raw_glyph_count).max().unwrap_or(0);

            // Filter residual top note/ledger/stem/slur overlap fragments directly below bottomY
            while !clusters.is_empty() {
                let first = &clusters[0];
                let dist_below_staff = first.y_mid - bottom_y;
                let looks_like_note_residual = ((first.y0 as f64) < bottom_y + avg_gap * 1.65
                    && first.tokens.len() <= 3usize.max((sys_note_count as f64 * 0.4).floor() as usize))
                    || (dist_below_staff < avg_gap * 3.8
                        && (first.raw_glyph_count < 4
                            || (first.tokens.len() <= 2 && first.raw_glyph_count < 6)
                            || (clusters.len() >= 2
                                && max_row_glyphs >= 10
                                && first.raw_glyph_count
                                    <= 6usize.max((max_row_glyphs as f64 * 0.42).floor() as usize)))
                        && sys_note_count >= 4);
                if looks_like_note_residual {
                    clusters.remove(0);
                } else {
                    break;
                }
            }

            // Filter residual slurs/arcs/chords hugging nextSys below the verse block
            if let Some(ns) = next_sys {
                if clusters.len() >= 2 {
                    let next_top = ns.left_top_y.min(ns.right_top_y);
                    let next_has_harmonies = options.harmonies.iter().any(|h| h.system_id == ns.id);
                    if !next_has_harmonies {
                        while clusters.len() >= 2 {
                            let mut gaps: Vec<i32> = Vec::with_capacity(clusters.len() - 1);
                            for i in 1..clusters.len() {
                                gaps.push((clusters[i].y0 - clusters[i - 1].y1).max(0));
                            }
                            gaps.sort_unstable();
                            let median_gap = if !gaps.is_empty() {
                                gaps[gaps.len() / 2] as f64
                            } else {
                                avg_gap
                            };
                            let last = &clusters[clusters.len() - 1];
                            let prev = &clusters[clusters.len() - 2];
                            let last_gap = (last.y0 - prev.y1) as f64;
                            let dist_to_next = next_top - (last.y1 as f64);
                            let is_near_next = dist_to_next <= avg_gap * 3.5;
                            let is_sparse_or_detached = last.tokens.len() <= 2
                                || last_gap > (avg_gap * 2.2).max(median_gap * 1.9);
                            if is_near_next && is_sparse_or_detached {
                                clusters.pop();
                            } else {
                                break;
                            }
                        }
                    }
                }
            }
        }
    }

    let row_pad_y = (js_round(avg_gap * 0.28) as i32).max(3);
    let mut final_top_y = if is_manual_bounds {
        scan_top as f64
    } else {
        (h_i - 20).min(js_round(bottom_y + (8.0_f64).max(avg_gap * 1.35)) as i32) as f64
    };
    let mut final_bottom_y = if is_manual_bounds {
        scan_bottom as f64
    } else {
        (h_i - 4).min(
            ((final_top_y as i32) + 24)
                .max(js_round(bottom_y + avg_gap * 6.5) as i32),
        ) as f64
    };

    let mut resolved_rows: Vec<LyricRowBand> = Vec::new();
    let has_manual_rows = manual_band
        .and_then(|mb| mb.rows.as_ref())
        .map_or(false, |rows| !rows.is_empty());

    if has_manual_rows {
        let mut sorted_manual = manual_band.unwrap().rows.clone().unwrap_or_default();
        sorted_manual.sort_by(|a, b| {
            let ma = (a.y_top + a.y_bottom) / 2.0;
            let mb = (b.y_top + b.y_bottom) / 2.0;
            ma.total_cmp(&mb)
        });
        let existing_rows: Vec<LyricRowBand> = sorted_manual
            .into_iter()
            .enumerate()
            .map(|(idx, r)| {
                let r_h = (14.0_f64).max(r.y_bottom - r.y_top);
                let clamped_top = scan_top.max((scan_bottom - 10).min(js_round(r.y_top) as i32));
                let clamped_bot = (clamped_top + 10)
                    .max(scan_bottom.min(js_round((clamped_top as f64) + r_h) as i32));
                LyricRowBand {
                    id: if r.id.is_empty() {
                        format!("lrow-{}-{}", sys.id, idx + 1)
                    } else {
                        r.id
                    },
                    system_id: sys.id.clone(),
                    y_top: clamped_top as f64,
                    y_bottom: clamped_bot as f64,
                    verses: if r.verses.is_empty() {
                        vec![(idx + 1) as u32]
                    } else {
                        r.verses
                    },
                    repeats: Some(r.repeats.unwrap_or_default()),
                    label: r.label,
                }
            })
            .collect();

        let mut extra_rows: Vec<LyricRowBand> = Vec::new();
        for c in &clusters {
            let c_mid = ((c.y0 + c.y1) as f64) / 2.0;
            let covered = existing_rows
                .iter()
                .any(|r| c_mid >= r.y_top - 3.0 && c_mid <= r.y_bottom + 3.0);
            if !covered {
                extra_rows.push(LyricRowBand {
                    id: format!("lrow-{}-auto-{}", sys.id, c.y0),
                    system_id: sys.id.clone(),
                    y_top: scan_top.max(c.y0 - row_pad_y) as f64,
                    y_bottom: scan_bottom.min(c.y1 + row_pad_y) as f64,
                    verses: vec![(existing_rows.len() + extra_rows.len() + 1) as u32],
                    repeats: Some(Vec::new()),
                    label: None,
                });
            }
        }
        resolved_rows.extend(existing_rows);
        resolved_rows.extend(extra_rows);
        resolved_rows.sort_by(|a, b| {
            let ma = (a.y_top + a.y_bottom) / 2.0;
            let mb = (b.y_top + b.y_bottom) / 2.0;
            ma.total_cmp(&mb)
        });
    } else if !clusters.is_empty() {
        resolved_rows = clusters
            .iter()
            .enumerate()
            .map(|(idx, c)| LyricRowBand {
                id: format!("lrow-{}-{}-{}", sys.id, idx + 1, c.y0),
                system_id: sys.id.clone(),
                y_top: scan_top.max(c.y0 - row_pad_y) as f64,
                y_bottom: scan_bottom.min(c.y1 + row_pad_y) as f64,
                verses: vec![(idx + 1) as u32],
                repeats: Some(Vec::new()),
                label: None,
            })
            .collect();
        for i in 1..resolved_rows.len() {
            if resolved_rows[i].y_top < resolved_rows[i - 1].y_bottom {
                let mid = js_round((resolved_rows[i - 1].y_bottom + resolved_rows[i].y_top) / 2.0);
                resolved_rows[i - 1].y_bottom = (resolved_rows[i - 1].y_top + 10.0).max(mid);
                resolved_rows[i].y_top = (resolved_rows[i].y_bottom - 10.0).min(mid);
            }
        }
        if !is_manual_bounds {
            final_top_y = (min_allowed_top as f64).max(resolved_rows[0].y_top - 2.0);
            final_bottom_y = ((h_i - 2) as f64).min((final_top_y + 18.0).max(
                resolved_rows[resolved_rows.len() - 1].y_bottom
                    + (4.0_f64).max(js_round(avg_gap * 0.25)),
            ));
        }
    }

    let rounded_top = js_round(final_top_y);
    let rounded_bot = js_round((rounded_top + 14.0).max(final_bottom_y));
    (
        LyricSearchBand {
            top_y: rounded_top,
            bottom_y: rounded_bot,
            rows: Some(resolved_rows),
        },
        clusters,
    )
}

pub fn detect_lyric_bands_and_rows_for_systems(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    options: &DetectLyricBandsOptions<'_>,
) -> BTreeMap<String, LyricSearchBand> {
    let mut resolved_search_bands: BTreeMap<String, LyricSearchBand> = BTreeMap::new();
    if systems.is_empty() || width == 0 || height == 0 || bin.len() < (width as usize) * (height as usize) {
        return resolved_search_bands;
    }

    let mut ordered: Vec<&GuidedStaffSystem> = systems.iter().collect();
    ordered.sort_by(|a, b| {
        let ma = (a.left_top_y + a.right_top_y) / 2.0;
        let mb = (b.left_top_y + b.right_top_y) / 2.0;
        ma.total_cmp(&mb)
    });

    let lower_grand_staff_ids = get_grand_staff_lower_system_ids(&ordered);

    for s_idx in 0..ordered.len() {
        let sys = ordered[s_idx];
        if sys.id.is_empty()
            || matches!(
                sys.id.as_str(),
                "__proto__" | "constructor" | "prototype"
            )
        {
            continue;
        }
        let manual_band = options.search_bands.and_then(|m| m.get(sys.id.as_str()));
        if sys.lyrics_enabled == Some(false) {
            continue;
        }

        let next_sys = if s_idx + 1 < ordered.len() {
            Some(ordered[s_idx + 1])
        } else {
            None
        };
        let (band, clusters) =
            detect_band_and_rows_for_system(bin, width, height, sys, next_sys, options, manual_band);

        let is_auto_lower_grand_staff = sys.lyrics_enabled.is_none()
            && lower_grand_staff_ids.contains(&sys.id)
            && manual_band.is_none();
        if is_auto_lower_grand_staff
            && clusters.is_empty()
            && band.rows.as_ref().map_or(true, |r| r.is_empty())
        {
            continue;
        }
        resolved_search_bands.insert(sys.id.clone(), band);
    }

    resolved_search_bands
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skips_empty_lower_grand_staff_and_detects_lyric_row() {
        let width = 400u32;
        let height = 280u32;
        let mut bin = vec![0u8; (width * height) as usize];

        let sys1 = GuidedStaffSystem {
            id: "sys-1".to_string(),
            left_x: 20.0,
            right_x: 380.0,
            left_top_y: 40.0,
            left_bottom_y: 80.0,
            right_top_y: 40.0,
            right_bottom_y: 80.0,
            line_thickness: 1.5,
            accolade_index: Some(1),
            track_index: Some(1),
            part_name: None,
            part_abbreviation: None,
            transpose: None,
            midi_program: None,
            staff_group_type: Some(StaffGroupType::GrandStaff),
            grand_staff_group_id: Some("gs-1".to_string()),
            voice_count: Some(1),
            chords_enabled: None,
            lyrics_enabled: None,
        };
        let sys2 = GuidedStaffSystem {
            id: "sys-2".to_string(),
            left_top_y: 160.0,
            left_bottom_y: 200.0,
            right_top_y: 160.0,
            right_bottom_y: 200.0,
            track_index: Some(2),
            ..sys1.clone()
        };

        // Draw simple lyric-like glyph blocks below sys-1 (y=110..=120)
        for gx in [80, 92, 110, 122, 140, 152, 170] {
            for y in 110..=120 {
                for x in gx..=(gx + 6) {
                    bin[y * width as usize + x] = 1;
                }
            }
        }

        let opts = DetectLyricBandsOptions::default();
        let bands = detect_lyric_bands_and_rows_for_systems(
            &bin,
            width,
            height,
            &[sys1, sys2],
            &opts,
        );
        assert!(bands.contains_key("sys-1"));
        assert!(!bands.contains_key("sys-2"));
        let rows = bands["sys-1"].rows.as_ref().unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].verses, vec![1]);
    }
}
