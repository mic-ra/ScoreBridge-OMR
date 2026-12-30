use std::collections::HashMap;

use crate::geometry::{
    count_region_ink, derive_note_type, get_notehead_stem_x, get_system_geometry_at_x,
    get_system_voice_count, note_type_to_beats, recompute_guided_noteheads,
    remove_staff_lines_for_guided_systems, voices_to_legacy_voice,
};
use crate::header::{mask_confirmed_header_regions, resolve_guided_content_start_x};
use crate::noteheads::{
    has_vertical_stem, mark_guided_system_beams, RawDetectedBeamSpan, StemDetection,
};
use crate::preprocess::js_round;
use crate::types::{
    BeamSide, GuidedBarline, GuidedBeam, GuidedBeamSpan, GuidedClefItem, GuidedKeySignatureBox,
    GuidedNotehead, GuidedStaffSystem, GuidedTimeSignature, NoteheadFill, StemDirection, StemSide,
    VoiceAssignment,
};

#[derive(Debug, Clone, PartialEq)]
pub struct StemsBeamsResult {
    pub noteheads: Vec<GuidedNotehead>,
    pub beams: Vec<GuidedBeam>,
    pub beam_spans: Vec<GuidedBeamSpan>,
}

pub fn detect_beam_level_for_tip(
    no_staff: &[u8],
    width: u32,
    height: u32,
    tip_y: f64,
    stem_x: f64,
    dir: BeamSide,
    line_gap: f64,
) -> u8 {
    detect_beam_level_for_tip_with_note(no_staff, width, height, tip_y, stem_x, dir, line_gap, None)
}

#[allow(clippy::too_many_arguments)]
pub fn detect_beam_level_for_tip_with_note(
    no_staff: &[u8],
    width: u32,
    height: u32,
    tip_y: f64,
    stem_x: f64,
    dir: BeamSide,
    line_gap: f64,
    note_y: Option<f64>,
) -> u8 {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return 0;
    }
    let wu = width as usize;
    let tip_y_int = js_round(tip_y) as i32;
    let stem_x_int = js_round(stem_x) as i32;
    let head_clearance = 4i32.max(js_round(line_gap * 0.55) as i32);
    let note_y_int = note_y.map(|ny| js_round(ny) as i32);

    // Locate actual left/right edges of the stem shaft so thick (2-3px) stems do not leak into flag ink counts.
    let mut shaft_y0 = match dir {
        BeamSide::Up => tip_y_int + 3i32.max(js_round(line_gap * 0.35) as i32),
        BeamSide::Down => tip_y_int - 6i32.max(js_round(line_gap * 1.15) as i32),
    };
    let mut shaft_y1 = match dir {
        BeamSide::Up => tip_y_int + 6i32.max(js_round(line_gap * 1.15) as i32),
        BeamSide::Down => tip_y_int - 3i32.max(js_round(line_gap * 0.35) as i32),
    };
    if let Some(ny) = note_y_int {
        match dir {
            BeamSide::Up => shaft_y1 = shaft_y1.min(ny - 3),
            BeamSide::Down => shaft_y0 = shaft_y0.max(ny + 3),
        }
    }
    shaft_y0 = shaft_y0.max(0);
    shaft_y1 = shaft_y1.min(h - 1);

    let is_shaft_col = |cx: i32| -> bool {
        if cx < 0 || cx >= w || shaft_y1 - shaft_y0 + 1 < 4 {
            return false;
        }
        let mut ink = 0usize;
        let total = (shaft_y1 - shaft_y0 + 1) as usize;
        let xu = cx as usize;
        for y in shaft_y0..=shaft_y1 {
            let idx = (y as usize) * wu + xu;
            if idx < no_staff.len() && no_staff[idx] == 1 {
                ink += 1;
            }
        }
        (ink as f64) / (total as f64) >= 0.8
    };

    let mut stem_right_edge = stem_x_int;
    for dx in 1..=2i32 {
        if is_shaft_col(stem_x_int + dx) {
            stem_right_edge = stem_x_int + dx;
        } else {
            break;
        }
    }
    let mut stem_left_edge = stem_x_int;
    for dx in 1..=2i32 {
        if is_shaft_col(stem_x_int - dx) {
            stem_left_edge = stem_x_int - dx;
        } else {
            break;
        }
    }

    let outer_pad = 2i32.max(js_round(line_gap * 0.22) as i32);
    let raw_y0 = match dir {
        BeamSide::Up => tip_y_int - outer_pad,
        BeamSide::Down => tip_y_int - (js_round(line_gap * 1.65) as i32),
    };
    let raw_y1 = match dir {
        BeamSide::Up => tip_y_int + (js_round(line_gap * 1.65) as i32),
        BeamSide::Down => tip_y_int + outer_pad,
    };
    let y0 = 0i32.max(match (dir, note_y_int) {
        (BeamSide::Down, Some(ny)) => raw_y0.max(ny + head_clearance),
        _ => raw_y0,
    });
    let y1 = (h - 1).min(match (dir, note_y_int) {
        (BeamSide::Up, Some(ny)) => raw_y1.min(ny - head_clearance),
        _ => raw_y1,
    });
    if y1 - y0 < 4 {
        return 0;
    }

    let tip_band_y0 = match dir {
        BeamSide::Up => y0,
        BeamSide::Down => y0.max(tip_y_int - (js_round(line_gap * 0.95) as i32)),
    };
    let tip_band_y1 = match dir {
        BeamSide::Up => y1.min(tip_y_int + (js_round(line_gap * 0.95) as i32)),
        BeamSide::Down => y1,
    };

    let right_x0 = 0i32.max(stem_right_edge + 1);
    let right_x1 = (w - 1).min(stem_right_edge + 5i32.max(js_round(line_gap * 1.05) as i32));
    let right_box = if right_x0 <= right_x1 {
        count_region_ink(
            no_staff,
            width,
            height,
            right_x0 as f64,
            y0 as f64,
            right_x1 as f64,
            y1 as f64,
        )
    } else {
        crate::geometry::RegionInk { ink: 0, total: 0 }
    };
    let right_near_tip = if right_x0 <= right_x1 && tip_band_y0 <= tip_band_y1 {
        count_region_ink(
            no_staff,
            width,
            height,
            right_x0 as f64,
            tip_band_y0 as f64,
            right_x1.min(stem_right_edge + 4i32.max(js_round(line_gap * 0.85) as i32)) as f64,
            tip_band_y1 as f64,
        )
    } else {
        crate::geometry::RegionInk { ink: 0, total: 0 }
    };
    let mut right_active_cols = 0usize;
    if right_x0 <= right_x1 {
        for x in right_x0..=right_x1 {
            let xu = x as usize;
            for y in y0..=y1 {
                let idx = (y as usize) * wu + xu;
                if idx < no_staff.len() && no_staff[idx] == 1 {
                    right_active_cols += 1;
                    break;
                }
            }
        }
    }

    let left_x0 = 0i32.max(stem_left_edge - 5i32.max(js_round(line_gap * 1.05) as i32));
    let left_x1 = (w - 1).min(stem_left_edge - 1);
    let left_tip_box = if left_x0 <= left_x1 && tip_band_y0 <= tip_band_y1 {
        count_region_ink(
            no_staff,
            width,
            height,
            left_x0 as f64,
            tip_band_y0 as f64,
            left_x1 as f64,
            tip_band_y1 as f64,
        )
    } else {
        crate::geometry::RegionInk { ink: 0, total: 0 }
    };
    let left_near_tip = if left_x0 <= left_x1 && tip_band_y0 <= tip_band_y1 {
        count_region_ink(
            no_staff,
            width,
            height,
            left_x0.max(stem_left_edge - 3i32.max(js_round(line_gap * 0.35) as i32)) as f64,
            tip_band_y0 as f64,
            left_x1 as f64,
            tip_band_y1 as f64,
        )
    } else {
        crate::geometry::RegionInk { ink: 0, total: 0 }
    };

    let right_ratio = if right_box.total > 0 {
        right_box.ink as f64 / right_box.total as f64
    } else {
        0.0
    };
    let left_tip_ratio = if left_tip_box.total > 0 {
        left_tip_box.ink as f64 / left_tip_box.total as f64
    } else {
        0.0
    };

    let min_right_cols = 3usize.max(js_round(line_gap * 0.22) as usize);
    let min_right_ink = 5usize.max(js_round(line_gap * 0.5) as usize);
    let right_hit = right_near_tip.ink >= 2
        && right_active_cols >= min_right_cols
        && right_box.ink >= min_right_ink
        && right_ratio >= 0.055;

    let min_left_ink = 7usize.max(js_round(line_gap * 0.65) as usize);
    let left_hit = left_near_tip.ink >= 2 && left_tip_box.ink >= min_left_ink && left_tip_ratio >= 0.14;

    if !right_hit && !left_hit {
        return 0;
    }

    let dir_sign: i32 = if right_hit && (!left_hit || right_ratio >= left_tip_ratio) {
        1
    } else {
        -1
    };
    let base_edge = if dir_sign == 1 {
        stem_right_edge
    } else {
        stem_left_edge
    };
    let chosen_ratio = if dir_sign == 1 {
        right_ratio
    } else {
        left_tip_ratio
    };
    let min_run: usize = if line_gap < 9.0 { 1 } else { 2 };
    let max_dx = 4i32.max(js_round(line_gap * 0.9) as i32);
    let mut total_cols = 0usize;
    let mut sec_cols = 0usize;
    for dx in 1..=max_dx {
        let check_x = base_edge + dir_sign * dx;
        if check_x < 0 || check_x >= w {
            continue;
        }
        total_cols += 1;
        let mut sig_runs = 0usize;
        let mut has_merged_double = false;
        let mut cur_run = 0usize;
        let xu = check_x as usize;
        for y in y0..=y1 {
            let idx = (y as usize) * wu + xu;
            if idx < no_staff.len() && no_staff[idx] == 1 {
                cur_run += 1;
            } else if cur_run > 0 {
                if cur_run >= min_run {
                    sig_runs += 1;
                    if (cur_run as f64) >= (4.0f64).max(line_gap * 0.92) {
                        has_merged_double = true;
                    }
                }
                cur_run = 0;
            }
        }
        if cur_run > 0 && cur_run >= min_run {
            sig_runs += 1;
            if (cur_run as f64) >= (4.0f64).max(line_gap * 0.92) {
                has_merged_double = true;
            }
        }
        if (sig_runs >= 2 || has_merged_double) && chosen_ratio >= 0.18 {
            sec_cols += 1;
        }
    }

    let needed = 2usize.max(((total_cols as f64) * 0.55).ceil() as usize);
    if total_cols >= 3 && sec_cols >= needed {
        return 2;
    }
    1
}

pub fn is_system_polyphonic(sys: &GuidedStaffSystem, sys_notes: &[GuidedNotehead]) -> bool {
    if sys_notes.iter().any(|n| {
        n.stem_direction == StemDirection::Both
            || n.voice == Some(VoiceAssignment::Single(2))
            || matches!(n.voice.as_ref(), Some(VoiceAssignment::Both(s)) if s == "both")
    }) {
        return true;
    }
    let avg_gap = get_system_geometry_at_x(sys, sys.left_x).line_gap;
    for i in 0..sys_notes.len() {
        let a = &sys_notes[i];
        if a.stem_direction != StemDirection::Up && a.stem_direction != StemDirection::Down {
            continue;
        }
        for b in &sys_notes[(i + 1)..] {
            if (a.x - b.x).abs() <= avg_gap * 1.65
                && ((a.stem_direction == StemDirection::Up
                    && b.stem_direction == StemDirection::Down)
                    || (a.stem_direction == StemDirection::Down
                        && b.stem_direction == StemDirection::Up))
            {
                return true;
            }
        }
    }
    false
}

pub fn has_vertical_stem_ink_between(
    no_staff: &[u8],
    width: u32,
    height: u32,
    stem_x: f64,
    y0: f64,
    y1: f64,
    x_tol: i32,
) -> bool {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return false;
    }
    let wu = width as usize;
    let ys = (js_round(y0.min(y1)) as i32).max(0);
    let ye = (js_round(y0.max(y1)) as i32).min(h - 1);
    let span = ye - ys;
    if span < 4 {
        return false;
    }
    let mut hits = 0usize;
    for y in ys..=ye {
        let row = (y as usize) * wu;
        let mut found = false;
        for dx in -x_tol..=x_tol {
            let xx = js_round(stem_x + dx as f64) as i32;
            if xx >= 0 && xx < w && no_staff[row + (xx as usize)] == 1 {
                found = true;
                break;
            }
        }
        if found {
            hits += 1;
        }
    }
    (hits as f64) / (span as f64) >= 0.48
}

#[derive(Default, Clone, Copy)]
pub struct SecondaryBeamOpts<'a> {
    pub primary_thickness: Option<f64>,
    pub y_at_x: Option<&'a dyn Fn(f64) -> f64>,
    pub left_limit_x: Option<f64>,
    pub right_limit_x: Option<f64>,
    pub allow_left: bool,
    pub allow_right: bool,
}

pub fn detect_secondary_beam_at_offset(
    no_staff: &[u8],
    width: u32,
    height: u32,
    x_center: f64,
    beam_spine_y: f64,
    side: BeamSide,
    line_gap: f64,
    note_y: Option<f64>,
    opts: SecondaryBeamOpts<'_>,
) -> u8 {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return 1;
    }
    let wu = width as usize;

    let p_thick = opts
        .primary_thickness
        .unwrap_or_else(|| (2.5f64).max(line_gap * 0.38));
    let outer_pad = (2.0f64).max((p_thick * 0.75).ceil() + 1.0);
    let min_run: usize = if line_gap < 9.0 { 1 } else { 2 };
    let merged_threshold = (p_thick * 1.65).max(line_gap * 0.90);
    let min_gap_from_stem = (2.0f64).max(js_round(line_gap * 0.14));
    let max_reach = line_gap * 0.85;

    let eval_window = |wx0: f64, wx1: f64| -> bool {
        let start_x = (js_round(wx0) as i32).max(0);
        let end_x = (js_round(wx1) as i32).min(w - 1);
        let total_cols = end_x - start_x + 1;
        if total_cols < 3 {
            return false;
        }

        let mut sec_cols = 0usize;
        for cx in start_x..=end_x {
            let cxu = cx as usize;
            let spine_y = match opts.y_at_x {
                Some(f) => f(cx as f64),
                None => beam_spine_y,
            };
            let max_inward = match note_y {
                Some(ny) => js_round(line_gap * 0.45)
                    .max((line_gap * 1.25).min((ny - spine_y).abs() - line_gap * 0.65)),
                None => line_gap * 1.15,
            };
            let y0 = match side {
                BeamSide::Up => ((spine_y - outer_pad).floor() as i32).max(0),
                BeamSide::Down => ((spine_y - max_inward).floor() as i32).max(0),
            };
            let y1 = match side {
                BeamSide::Up => ((spine_y + max_inward).ceil() as i32).min(h - 1),
                BeamSide::Down => ((spine_y + outer_pad).ceil() as i32).min(h - 1),
            };
            if y0 > y1 {
                continue;
            }

            let mut sig_runs: Vec<(i32, i32, usize)> = Vec::new();
            let mut cur_start = -1i32;
            for y in y0..=y1 {
                if no_staff[(y as usize) * wu + cxu] == 1 {
                    if cur_start < 0 {
                        cur_start = y;
                    }
                } else if cur_start >= 0 {
                    let len = (y - cur_start) as usize;
                    if len >= min_run {
                        sig_runs.push((cur_start, y - 1, len));
                    }
                    cur_start = -1;
                }
            }
            if cur_start >= 0 {
                let len = (y1 - cur_start + 1) as usize;
                if len >= min_run {
                    sig_runs.push((cur_start, y1, len));
                }
            }

            let has_merged_double = sig_runs.iter().any(|&(_, _, len)| (len as f64) >= merged_threshold);
            let has_separated_secondary = sig_runs.len() >= 2
                && sig_runs.iter().any(|&(yt, yb, _)| {
                    let mid_y = (yt + yb) as f64 / 2.0;
                    let inward_dist = match side {
                        BeamSide::Up => mid_y - spine_y,
                        BeamSide::Down => spine_y - mid_y,
                    };
                    inward_dist >= (2.0f64).max(p_thick * 0.65) && inward_dist <= line_gap * 1.18
                });

            if has_merged_double || has_separated_secondary {
                sec_cols += 1;
            }
        }

        let needed = (3usize).max((total_cols as f64 * 0.55).ceil() as usize);
        sec_cols >= needed
    };

    if opts.allow_left {
        let left_bound = opts
            .left_limit_x
            .unwrap_or(x_center - max_reach)
            .max(x_center - max_reach);
        if eval_window(left_bound, x_center - min_gap_from_stem) {
            return 2;
        }
    }
    if opts.allow_right {
        let right_bound = opts
            .right_limit_x
            .unwrap_or(x_center + max_reach)
            .min(x_center + max_reach);
        if eval_window(x_center + min_gap_from_stem, right_bound) {
            return 2;
        }
    }
    1
}

#[derive(Clone, Copy)]
struct FillSample {
    inner_ratio: f64,
    ring_ratio: f64,
    full_ratio: f64,
    horiz_fill: f64,
}

pub fn detect_notehead_fill_at(
    no_beam_no_staff: &[u8],
    bin: &[u8],
    no_staff: &[u8],
    width: u32,
    height: u32,
    cx: f64,
    cy: f64,
    line_gap: f64,
) -> NoteheadFill {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return NoteheadFill::Filled;
    }
    let wu = width as usize;

    let rx = (3.2f64).max(line_gap * 0.52);
    let ry = (2.5f64).max(line_gap * 0.39);

    let sample_at = |ox: f64, oy: f64| -> FillSample {
        let mut inner_ink = 0usize;
        let mut inner_total = 0usize;
        let mut ring_ink = 0usize;
        let mut ring_total = 0usize;
        let x_min = ((ox - rx).floor() as i32).max(0);
        let x_max = ((ox + rx).ceil() as i32).min(w - 1);
        let y_min = ((oy - ry).floor() as i32).max(0);
        let y_max = ((oy + ry).ceil() as i32).min(h - 1);
        for y in y_min..=y_max {
            let dy = (y as f64 - oy) / ry;
            let dy2 = dy * dy;
            let off = (y as usize) * wu;
            for x in x_min..=x_max {
                let dx = (x as f64 - ox) / rx;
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
        let inner_ratio = if inner_total > 0 {
            inner_ink as f64 / inner_total as f64
        } else {
            0.0
        };
        let ring_ratio = if ring_total > 0 {
            ring_ink as f64 / ring_total as f64
        } else {
            0.0
        };
        let full_ratio = if inner_total + ring_total > 0 {
            (inner_ink + ring_ink) as f64 / (inner_total + ring_total) as f64
        } else {
            0.0
        };
        let horiz_mid = count_region_ink(
            no_beam_no_staff,
            width,
            height,
            ox - rx * 0.85,
            oy - 1.0,
            ox + rx * 0.85,
            oy + 1.0,
        );
        let horiz_fill = if horiz_mid.total > 0 {
            horiz_mid.ink as f64 / horiz_mid.total as f64
        } else {
            0.0
        };
        FillSample {
            inner_ratio,
            ring_ratio,
            full_ratio,
            horiz_fill,
        }
    };

    let mut best = sample_at(cx, cy);
    let mut best_ox = cx;
    let mut best_oy = cy;
    let max_shift = (1.0f64).max(js_round(line_gap * 0.2)) as i32;
    let mut dy = -max_shift;
    while dy <= max_shift {
        let mut dx = -max_shift;
        while dx <= max_shift {
            if dx != 0 || dy != 0 {
                let s = sample_at(cx + dx as f64, cy + dy as f64);
                if s.full_ratio > best.full_ratio {
                    best = s;
                    best_ox = cx + dx as f64;
                    best_oy = cy + dy as f64;
                }
            }
            dx += max_shift;
        }
        dy += max_shift;
    }

    if best.inner_ratio >= 0.56 && best.full_ratio >= 0.5 && best.horiz_fill >= 0.42 {
        return NoteheadFill::Filled;
    }
    if best.inner_ratio <= 0.4 && best.ring_ratio >= 0.28 {
        let top_orig = count_region_ink(
            bin,
            width,
            height,
            best_ox - rx * 0.5,
            best_oy - ry * 1.15,
            best_ox + rx * 0.5,
            best_oy - ry * 0.4,
        );
        let bot_orig = count_region_ink(
            bin,
            width,
            height,
            best_ox - rx * 0.5,
            best_oy + ry * 0.4,
            best_ox + rx * 0.5,
            best_oy + ry * 1.15,
        );
        let left_arc = count_region_ink(
            no_staff,
            width,
            height,
            best_ox - rx * 1.1,
            best_oy - ry * 0.5,
            best_ox - rx * 0.4,
            best_oy + ry * 0.5,
        );
        let right_arc = count_region_ink(
            no_staff,
            width,
            height,
            best_ox + rx * 0.4,
            best_oy - ry * 0.5,
            best_ox + rx * 1.1,
            best_oy + ry * 0.5,
        );
        let top_r = if top_orig.total > 0 {
            top_orig.ink as f64 / top_orig.total as f64
        } else {
            0.0
        };
        let bot_r = if bot_orig.total > 0 {
            bot_orig.ink as f64 / bot_orig.total as f64
        } else {
            0.0
        };
        let left_r = if left_arc.total > 0 {
            left_arc.ink as f64 / left_arc.total as f64
        } else {
            0.0
        };
        let right_r = if right_arc.total > 0 {
            right_arc.ink as f64 / right_arc.total as f64
        } else {
            0.0
        };
        if top_r >= 0.25 && bot_r >= 0.25 && left_r >= 0.22 && right_r >= 0.22 {
            return NoteheadFill::Hollow;
        }
    }

    if best.inner_ratio >= 0.44 {
        NoteheadFill::Filled
    } else {
        NoteheadFill::Hollow
    }
}

#[derive(Clone)]
struct RawStemEntry {
    stem: StemDetection,
    up_beam: u8,
    down_beam: u8,
    line_gap: f64,
}

#[inline]
fn min_stem_len_for_level(g: f64, level: u8) -> f64 {
    let mult = match level {
        4..=u8::MAX => 4.8,
        3 => 4.2,
        2 => 3.7,
        1 => 3.2,
        0 => 2.8,
    };
    js_round(g * mult)
}

#[allow(clippy::too_many_arguments)]
pub fn detect_guided_step4_stems(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    noteheads: &[GuidedNotehead],
    barlines: &[GuidedBarline],
    clefs: &[GuidedClefItem],
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
    _existing_beam_spans: Option<&[GuidedBeamSpan]>,
) -> StemsBeamsResult {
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
    let mut beam_spans: Vec<GuidedBeamSpan> = Vec::new();
    let mut raw_spans_by_sys_id: HashMap<String, Vec<RawDetectedBeamSpan>> = HashMap::new();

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
        let raw_spans = mark_guided_system_beams(
            &no_staff,
            &mut beam_mask,
            width,
            height,
            sys,
            content_start_x,
            sys.right_x,
        );
        for sp in &raw_spans {
            beam_spans.push(GuidedBeamSpan {
                id: format!("bs-{}-{}", sys.id, beam_spans.len() + 1),
                system_id: sys.id.clone(),
                start_x: sp.start_x,
                end_x: sp.end_x,
                start_y: sp.start_y,
                end_y: sp.end_y,
                mean_thickness: sp.mean_thickness,
            });
        }
        raw_spans_by_sys_id.insert(sys.id.clone(), raw_spans);
    }

    let mut no_beam_no_staff = no_staff.clone();
    for (dst, &bm) in no_beam_no_staff.iter_mut().zip(beam_mask.iter()) {
        if bm == 1 {
            *dst = 0;
        }
    }

    let mut raw_stem_by_note_id: HashMap<String, RawStemEntry> = HashMap::new();
    let mut mutable_notes: Vec<GuidedNotehead> = noteheads
        .iter()
        .map(|nh| {
            let Some(sys) = systems.iter().find(|s| s.id == nh.system_id) else {
                return nh.clone();
            };
            let geom = get_system_geometry_at_x(sys, nh.x);
            let detected_fill = detect_notehead_fill_at(
                &no_beam_no_staff,
                bin,
                &no_staff,
                width,
                height,
                nh.x,
                nh.y,
                geom.line_gap,
            );
            let stem = has_vertical_stem(&no_staff, width, height, nh.x, nh.y, geom.line_gap);

            if stem.direction == StemDirection::Both {
                let up_beam = if detected_fill == NoteheadFill::Filled {
                    detect_beam_level_for_tip_with_note(
                        &no_staff,
                        width,
                        height,
                        stem.tip_y,
                        stem.stem_x,
                        BeamSide::Up,
                        geom.line_gap,
                        Some(nh.y),
                    )
                } else {
                    0
                };
                let down_beam = if detected_fill == NoteheadFill::Filled {
                    detect_beam_level_for_tip_with_note(
                        &no_staff,
                        width,
                        height,
                        stem.down_tip_y.unwrap_or(nh.y),
                        stem.down_stem_x.unwrap_or(nh.x),
                        BeamSide::Down,
                        geom.line_gap,
                        Some(nh.y),
                    )
                } else {
                    0
                };
                raw_stem_by_note_id.insert(
                    nh.id.clone(),
                    RawStemEntry {
                        stem: stem.clone(),
                        up_beam,
                        down_beam,
                        line_gap: geom.line_gap,
                    },
                );
                if get_system_voice_count(Some(sys)) == 1 {
                    let up_len = min_stem_len_for_level(geom.line_gap, up_beam).max(stem.stem_length);
                    let down_len = min_stem_len_for_level(geom.line_gap, down_beam)
                        .max(stem.down_stem_length.unwrap_or(stem.stem_length));
                    let chosen_dir = if down_beam != up_beam {
                        if down_beam > up_beam {
                            StemDirection::Down
                        } else {
                            StemDirection::Up
                        }
                    } else if down_len > up_len * 1.15 {
                        StemDirection::Down
                    } else if up_len > down_len * 1.15 {
                        StemDirection::Up
                    } else if nh.staff_pos >= 4 {
                        StemDirection::Down
                    } else {
                        StemDirection::Up
                    };
                    let (chosen_len, chosen_beam) = if chosen_dir == StemDirection::Down {
                        (down_len, down_beam)
                    } else {
                        (up_len, up_beam)
                    };
                    let note_type = derive_note_type(detected_fill, chosen_dir, chosen_beam);
                    let mut out = nh.clone();
                    out.fill = detected_fill;
                    out.stem_direction = chosen_dir;
                    out.stem_length = chosen_len;
                    out.beam_level = chosen_beam;
                    out.down_stem_length = None;
                    out.down_beam_level = None;
                    out.note_type = note_type;
                    out.duration_beats = note_type_to_beats(note_type, nh.dots);
                    return out;
                }
                let note_type = derive_note_type(detected_fill, StemDirection::Both, up_beam);
                let mut out = nh.clone();
                out.fill = detected_fill;
                out.stem_direction = StemDirection::Both;
                out.stem_length =
                    min_stem_len_for_level(geom.line_gap, up_beam).max(stem.stem_length);
                out.beam_level = up_beam;
                out.down_stem_length = Some(
                    min_stem_len_for_level(geom.line_gap, down_beam)
                        .max(stem.down_stem_length.unwrap_or(stem.stem_length)),
                );
                out.down_beam_level = Some(down_beam);
                out.note_type = note_type;
                out.duration_beats = note_type_to_beats(note_type, nh.dots);
                return out;
            }

            let beam_level = match stem.direction {
                StemDirection::Up if detected_fill == NoteheadFill::Filled => {
                    detect_beam_level_for_tip_with_note(
                        &no_staff,
                        width,
                        height,
                        stem.tip_y,
                        stem.stem_x,
                        BeamSide::Up,
                        geom.line_gap,
                        Some(nh.y),
                    )
                }
                StemDirection::Down if detected_fill == NoteheadFill::Filled => {
                    detect_beam_level_for_tip_with_note(
                        &no_staff,
                        width,
                        height,
                        stem.tip_y,
                        stem.stem_x,
                        BeamSide::Down,
                        geom.line_gap,
                        Some(nh.y),
                    )
                }
                _ => 0,
            };

            raw_stem_by_note_id.insert(
                nh.id.clone(),
                RawStemEntry {
                    stem: stem.clone(),
                    up_beam: if stem.direction == StemDirection::Up {
                        beam_level
                    } else {
                        0
                    },
                    down_beam: if stem.direction == StemDirection::Down {
                        beam_level
                    } else {
                        0
                    },
                    line_gap: geom.line_gap,
                },
            );

            let note_type = derive_note_type(detected_fill, stem.direction, beam_level);
            let mut out = nh.clone();
            out.fill = detected_fill;
            out.stem_direction = stem.direction;
            out.stem_length = if stem.direction == StemDirection::None {
                0.0
            } else {
                min_stem_len_for_level(geom.line_gap, beam_level).max(stem.stem_length)
            };
            out.beam_level = beam_level;
            out.down_stem_length = None;
            out.down_beam_level = None;
            out.note_type = note_type;
            out.duration_beats = note_type_to_beats(note_type, nh.dots);
            out
        })
        .collect();

    // Disambiguate stacked two-voice notes in the same X-column
    let mut stacked_voice_direction: HashMap<String, BeamSide> = HashMap::new();
    for sys in systems {
        if get_system_voice_count(Some(sys)) == 1 {
            continue;
        }
        let mut sys_indices: Vec<usize> = mutable_notes
            .iter()
            .enumerate()
            .filter_map(|(i, n)| (n.system_id == sys.id).then_some(i))
            .collect();
        sys_indices.sort_by(|&a, &b| {
            mutable_notes[a]
                .x
                .total_cmp(&mutable_notes[b].x)
                .then_with(|| mutable_notes[a].y.total_cmp(&mutable_notes[b].y))
        });

        let mut clusters: Vec<Vec<usize>> = Vec::new();
        for idx in sys_indices {
            let nh_x = mutable_notes[idx].x;
            let g = get_system_geometry_at_x(sys, nh_x).line_gap;
            let should_join = clusters
                .last()
                .map_or(false, |prev| (nh_x - mutable_notes[prev[0]].x).abs() <= g * 1.25);
            if should_join {
                clusters.last_mut().unwrap().push(idx);
            } else {
                clusters.push(vec![idx]);
            }
        }

        for mut cluster in clusters {
            if cluster.len() < 2 {
                continue;
            }
            cluster.sort_by(|&a, &b| mutable_notes[a].y.total_cmp(&mutable_notes[b].y));

            let has_up = cluster.iter().any(|&i| {
                matches!(
                    mutable_notes[i].stem_direction,
                    StemDirection::Up | StemDirection::Both
                )
            });
            let has_down = cluster.iter().any(|&i| {
                matches!(
                    mutable_notes[i].stem_direction,
                    StemDirection::Down | StemDirection::Both
                )
            });
            if !has_up || !has_down {
                continue;
            }

            let assign_single_side =
                |notes: &mut [GuidedNotehead],
                 stacked: &mut HashMap<String, BeamSide>,
                 note_idx: usize,
                 side: BeamSide| {
                    let nh = &mut notes[note_idx];
                    let info = raw_stem_by_note_id.get(&nh.id);
                    let g = info
                        .map(|i| i.line_gap)
                        .unwrap_or_else(|| get_system_geometry_at_x(sys, nh.x).line_gap);
                    let target_beam = match side {
                        BeamSide::Up => info.map(|i| i.up_beam).unwrap_or(nh.beam_level),
                        BeamSide::Down => info.map(|i| i.down_beam).unwrap_or_else(|| {
                            if nh.stem_direction == StemDirection::Down {
                                nh.beam_level
                            } else {
                                0
                            }
                        }),
                    };
                    let target_len = match side {
                        BeamSide::Up => js_round(g * 2.5)
                            .max(info.map(|i| i.stem.stem_length).unwrap_or(nh.stem_length)),
                        BeamSide::Down => js_round(g * 2.5).max(
                            info.and_then(|i| i.stem.down_stem_length)
                                .or(nh.down_stem_length)
                                .unwrap_or(nh.stem_length),
                        ),
                    };
                    let dir = match side {
                        BeamSide::Up => StemDirection::Up,
                        BeamSide::Down => StemDirection::Down,
                    };
                    nh.stem_direction = dir;
                    nh.stem_length = target_len;
                    nh.beam_level = target_beam;
                    nh.down_stem_length = None;
                    nh.down_beam_level = None;
                    nh.note_type = derive_note_type(nh.fill, dir, target_beam);
                    nh.duration_beats = note_type_to_beats(nh.note_type, nh.dots);
                    stacked.insert(nh.id.clone(), side);
                };

            if cluster.len() == 2 {
                let top_i = cluster[0];
                let bot_i = cluster[1];
                if matches!(
                    mutable_notes[top_i].stem_direction,
                    StemDirection::Both | StemDirection::Up
                ) {
                    assign_single_side(
                        &mut mutable_notes,
                        &mut stacked_voice_direction,
                        top_i,
                        BeamSide::Up,
                    );
                }
                if matches!(
                    mutable_notes[bot_i].stem_direction,
                    StemDirection::Both | StemDirection::Down
                ) {
                    assign_single_side(
                        &mut mutable_notes,
                        &mut stacked_voice_direction,
                        bot_i,
                        BeamSide::Down,
                    );
                }
            } else {
                let last_i = cluster[cluster.len() - 1];
                let mid_y = (mutable_notes[cluster[0]].y + mutable_notes[last_i].y) / 2.0;
                for (pos, &ni) in cluster.iter().enumerate() {
                    let dir = mutable_notes[ni].stem_direction;
                    if pos == 0 && matches!(dir, StemDirection::Both | StemDirection::Up) {
                        assign_single_side(
                            &mut mutable_notes,
                            &mut stacked_voice_direction,
                            ni,
                            BeamSide::Up,
                        );
                    } else if pos == cluster.len() - 1
                        && matches!(dir, StemDirection::Both | StemDirection::Down)
                    {
                        assign_single_side(
                            &mut mutable_notes,
                            &mut stacked_voice_direction,
                            ni,
                            BeamSide::Down,
                        );
                    } else if dir == StemDirection::Both {
                        let side = if mutable_notes[ni].y <= mid_y {
                            BeamSide::Up
                        } else {
                            BeamSide::Down
                        };
                        assign_single_side(
                            &mut mutable_notes,
                            &mut stacked_voice_direction,
                            ni,
                            side,
                        );
                    } else if dir == StemDirection::Up {
                        stacked_voice_direction.insert(mutable_notes[ni].id.clone(), BeamSide::Up);
                    } else if dir == StemDirection::Down {
                        stacked_voice_direction
                            .insert(mutable_notes[ni].id.clone(), BeamSide::Down);
                    }
                }
            }
        }
    }

    // Second-interval chord shared-stem resolution
    for sys in systems {
        let sys_indices: Vec<usize> = mutable_notes
            .iter()
            .enumerate()
            .filter_map(|(i, n)| (n.system_id == sys.id).then_some(i))
            .collect();

        for &ni in &sys_indices {
            if mutable_notes[ni].stem_direction != StemDirection::None {
                continue;
            }
            let nh_id = mutable_notes[ni].id.clone();
            let nh_x = mutable_notes[ni].x;
            let nh_y = mutable_notes[ni].y;
            let nh_staff_pos = mutable_notes[ni].staff_pos;
            let g = get_system_geometry_at_x(sys, nh_x).line_gap;
            let rx = (4.5f64).max(g * 0.54);

            let up_anchor_idx = sys_indices.iter().copied().find(|&ai| {
                let anchor = &mutable_notes[ai];
                if anchor.id == nh_id {
                    return false;
                }
                if !matches!(
                    anchor.stem_direction,
                    StemDirection::Up | StemDirection::Both
                ) {
                    return false;
                }
                if nh_x <= anchor.x + g * 0.4 || nh_x - anchor.x > g * 1.65 {
                    return false;
                }
                if (anchor.staff_pos - nh_staff_pos).abs() > 2 {
                    return false;
                }
                let anchor_stem_x = raw_stem_by_note_id
                    .get(&anchor.id)
                    .map(|info| info.stem.stem_x)
                    .unwrap_or_else(|| get_notehead_stem_x(anchor, BeamSide::Up, g));
                let expected_left_stem_x = nh_x - rx * 0.9;
                if (anchor_stem_x - expected_left_stem_x).abs() > g * 0.65 {
                    return false;
                }
                let tip_y = anchor.y - anchor.stem_length;
                nh_y >= tip_y - g * 0.5
                    && (nh_y <= anchor.y + g * 0.5
                        || has_vertical_stem_ink_between(
                            &no_staff,
                            width,
                            height,
                            anchor_stem_x,
                            anchor.y,
                            nh_y,
                            1,
                        ))
            });

            if let Some(ai) = up_anchor_idx {
                let anchor_tip_y = mutable_notes[ai].y - mutable_notes[ai].stem_length;
                let anchor_beam = mutable_notes[ai].beam_level;
                let aligned_len = js_round(g * 2.5).max(js_round(nh_y - anchor_tip_y));
                let nh = &mut mutable_notes[ni];
                nh.stem_direction = StemDirection::Up;
                nh.up_stem_side = Some(StemSide::Left);
                nh.stem_length = aligned_len;
                nh.beam_level = anchor_beam;
                nh.note_type = derive_note_type(nh.fill, StemDirection::Up, anchor_beam);
                nh.duration_beats = note_type_to_beats(nh.note_type, nh.dots);
                continue;
            }

            let down_anchor_idx = sys_indices.iter().copied().find(|&ai| {
                let anchor = &mutable_notes[ai];
                if anchor.id == nh_id {
                    return false;
                }
                if !matches!(
                    anchor.stem_direction,
                    StemDirection::Down | StemDirection::Both
                ) {
                    return false;
                }
                if anchor.x <= nh_x + g * 0.4 || anchor.x - nh_x > g * 1.65 {
                    return false;
                }
                if (anchor.staff_pos - nh_staff_pos).abs() > 2 {
                    return false;
                }
                let a_len = if anchor.stem_direction == StemDirection::Both {
                    anchor.down_stem_length.unwrap_or(anchor.stem_length)
                } else {
                    anchor.stem_length
                };
                let anchor_stem_x = raw_stem_by_note_id
                    .get(&anchor.id)
                    .map(|info| info.stem.down_stem_x.unwrap_or(info.stem.stem_x))
                    .unwrap_or_else(|| get_notehead_stem_x(anchor, BeamSide::Down, g));
                let expected_right_stem_x = nh_x + rx * 0.9;
                if (anchor_stem_x - expected_right_stem_x).abs() > g * 0.65 {
                    return false;
                }
                let tip_y = anchor.y + a_len;
                nh_y <= tip_y + g * 0.5
                    && (nh_y >= anchor.y - g * 0.5
                        || has_vertical_stem_ink_between(
                            &no_staff,
                            width,
                            height,
                            anchor_stem_x,
                            nh_y,
                            anchor.y,
                            1,
                        ))
            });

            if let Some(ai) = down_anchor_idx {
                let a_len = if mutable_notes[ai].stem_direction == StemDirection::Both {
                    mutable_notes[ai]
                        .down_stem_length
                        .unwrap_or(mutable_notes[ai].stem_length)
                } else {
                    mutable_notes[ai].stem_length
                };
                let a_beam = if mutable_notes[ai].stem_direction == StemDirection::Both {
                    mutable_notes[ai]
                        .down_beam_level
                        .unwrap_or(mutable_notes[ai].beam_level)
                } else {
                    mutable_notes[ai].beam_level
                };
                let anchor_tip_y = mutable_notes[ai].y + a_len;
                let aligned_len = js_round(g * 2.5).max(js_round(anchor_tip_y - nh_y));
                let nh = &mut mutable_notes[ni];
                nh.stem_direction = StemDirection::Down;
                nh.down_stem_side = Some(StemSide::Right);
                nh.stem_length = aligned_len;
                nh.beam_level = a_beam;
                nh.note_type = derive_note_type(nh.fill, StemDirection::Down, a_beam);
                nh.duration_beats = note_type_to_beats(nh.note_type, nh.dots);
            }
        }
    }

    // Detect connected multi-note beams and align stem directions, lengths, and durations
    let mut detected_beams: Vec<GuidedBeam> = Vec::new();
    let mut beam_thickness_by_id: HashMap<String, f64> = HashMap::new();

    for sys in systems {
        let Some(raw_spans) = raw_spans_by_sys_id.get(&sys.id) else {
            continue;
        };
        let sys_note_indices: Vec<usize> = mutable_notes
            .iter()
            .enumerate()
            .filter_map(|(i, n)| (n.system_id == sys.id && n.fill == NoteheadFill::Filled).then_some(i))
            .collect();

        for span in raw_spans {
            let mid_g = get_system_geometry_at_x(sys, (span.start_x + span.end_x) / 2.0).line_gap;
            let mut up_group: Vec<usize> = Vec::new();
            let mut down_group: Vec<usize> = Vec::new();

            let matches_stem_for_beam =
                |nh: &GuidedNotehead, side: BeamSide, g: f64, beam_y: f64| -> bool {
                    let expected_sx = get_notehead_stem_x(nh, side, g);
                    let raw_sx = raw_stem_by_note_id.get(&nh.id).map(|info| match side {
                        BeamSide::Up => info.stem.stem_x,
                        BeamSide::Down => info.stem.down_stem_x.unwrap_or(info.stem.stem_x),
                    });
                    let mut sx_candidates = vec![expected_sx];
                    if let Some(rsx) = raw_sx {
                        if (rsx - expected_sx).abs() <= g * 0.65 {
                            sx_candidates.push(rsx);
                        }
                    }
                    sx_candidates.into_iter().any(|sx| match side {
                        BeamSide::Up => {
                            has_vertical_stem_ink_between(
                                &no_staff,
                                width,
                                height,
                                sx,
                                beam_y + 2.0,
                                nh.y - 2.0,
                                2,
                            ) && !has_vertical_stem_ink_between(
                                &no_staff,
                                width,
                                height,
                                sx,
                                beam_y - g * 1.95,
                                beam_y - g * 0.95,
                                1,
                            )
                        }
                        BeamSide::Down => {
                            has_vertical_stem_ink_between(
                                &no_staff,
                                width,
                                height,
                                sx,
                                nh.y + 2.0,
                                beam_y - 2.0,
                                2,
                            ) && !has_vertical_stem_ink_between(
                                &no_staff,
                                width,
                                height,
                                sx,
                                beam_y + g * 0.95,
                                beam_y + g * 1.95,
                                1,
                            )
                        }
                    })
                };

            for &ni in &sys_note_indices {
                let nh = &mutable_notes[ni];
                let g = get_system_geometry_at_x(sys, nh.x).line_gap;
                if nh.x < span.start_x - g * 0.95 || nh.x > span.end_x + g * 0.95 {
                    continue;
                }
                let beam_y = span.y_at_x(nh.x);
                let dy = beam_y - nh.y;
                if dy.abs() < g * 0.85 || dy.abs() > g * 7.2 {
                    continue;
                }
                let stacked_dir = stacked_voice_direction.get(&nh.id).copied();

                if dy < 0.0 {
                    if stacked_dir == Some(BeamSide::Down) {
                        continue;
                    }
                    if matches_stem_for_beam(nh, BeamSide::Up, g, beam_y) {
                        up_group.push(ni);
                    }
                } else {
                    if stacked_dir == Some(BeamSide::Up) {
                        continue;
                    }
                    if matches_stem_for_beam(nh, BeamSide::Down, g, beam_y) {
                        down_group.push(ni);
                    }
                }
            }

            let detect_note_beam_level_at_spine =
                |notes: &[GuidedNotehead],
                 group_indices: &[usize],
                 idx: usize,
                 side: BeamSide,
                 y_at_x: &dyn Fn(f64) -> f64,
                 primary_thickness: f64|
                 -> u8 {
                    let nh = &notes[group_indices[idx]];
                    let g = get_system_geometry_at_x(sys, nh.x).line_gap;
                    let sx = get_notehead_stem_x(nh, side, g);
                    let prev_sx = (idx > 0).then(|| {
                        let p = &notes[group_indices[idx - 1]];
                        get_notehead_stem_x(p, side, get_system_geometry_at_x(sys, p.x).line_gap)
                    });
                    let next_sx = (idx + 1 < group_indices.len()).then(|| {
                        let n = &notes[group_indices[idx + 1]];
                        get_notehead_stem_x(n, side, get_system_geometry_at_x(sys, n.x).line_gap)
                    });
                    detect_secondary_beam_at_offset(
                        &no_staff,
                        width,
                        height,
                        sx,
                        y_at_x(sx),
                        side,
                        g,
                        Some(nh.y),
                        SecondaryBeamOpts {
                            primary_thickness: Some(primary_thickness),
                            y_at_x: Some(y_at_x),
                            allow_left: idx > 0,
                            allow_right: idx + 1 < group_indices.len(),
                            left_limit_x: prev_sx.map(|psx| sx - (sx - psx) * 0.40),
                            right_limit_x: next_sx.map(|nsx| sx + (nsx - sx) * 0.40),
                        },
                    )
                };

            let mut apply_beam_group = |mut group: Vec<usize>, side: BeamSide| {
                if group.len() < 2 {
                    return;
                }
                group.sort_by(|&a, &b| mutable_notes[a].x.total_cmp(&mutable_notes[b].x));
                let first = &mutable_notes[group[0]];
                let last = &mutable_notes[group[group.len() - 1]];
                if last.x - first.x < mid_g * 0.9 {
                    return;
                }

                let first_g = get_system_geometry_at_x(sys, first.x).line_gap;
                let last_g = get_system_geometry_at_x(sys, last.x).line_gap;
                let bx0 = js_round(get_notehead_stem_x(first, side, first_g));
                let bx1 = js_round(get_notehead_stem_x(last, side, last_g));
                let by0 = js_round(span.y_at_x(bx0));
                let by1 = js_round(span.y_at_x(bx1));

                let group_ids: Vec<String> =
                    group.iter().map(|&i| mutable_notes[i].id.clone()).collect();

                let existing_beam_idx = detected_beams.iter().position(|bm| {
                    if bm.system_id != sys.id || bm.stem_side != side {
                        return false;
                    }
                    let shared = bm.note_ids.iter().filter(|id| group_ids.contains(id)).count();
                    shared >= 2
                });

                if let Some(bm_idx) = existing_beam_idx {
                    let bm = &mut detected_beams[bm_idx];
                    let cur_mid_y = (bm.start_y + bm.end_y) / 2.0;
                    let new_mid_y = (by0 + by1) / 2.0;
                    let is_outer = match side {
                        BeamSide::Up => new_mid_y < cur_mid_y,
                        BeamSide::Down => new_mid_y > cur_mid_y,
                    };
                    if is_outer {
                        bm.start_x = bx0;
                        bm.start_y = by0;
                        bm.end_x = bx1;
                        bm.end_y = by1;
                        beam_thickness_by_id.insert(bm.id.clone(), span.mean_thickness);
                    }
                    let primary_thickness = beam_thickness_by_id
                        .get(&bm.id)
                        .copied()
                        .unwrap_or(span.mean_thickness);

                    let mut merged_ids = bm.note_ids.clone();
                    for id in &group_ids {
                        if !merged_ids.contains(id) {
                            merged_ids.push(id.clone());
                        }
                    }
                    bm.note_ids = merged_ids.clone();

                    let mut merged_indices: Vec<usize> = sys_note_indices
                        .iter()
                        .copied()
                        .filter(|&i| merged_ids.contains(&mutable_notes[i].id))
                        .collect();
                    merged_indices
                        .sort_by(|&a, &b| mutable_notes[a].x.total_cmp(&mutable_notes[b].x));

                    let bm_sx0 = bm.start_x;
                    let bm_sy0 = bm.start_y;
                    let bm_ex = bm.end_x;
                    let bm_ey = bm.end_y;
                    let bm_span = (bm_ex - bm_sx0).max(1.0);
                    let target_y_fn = |x: f64| bm_sy0 + ((bm_ey - bm_sy0) * (x - bm_sx0)) / bm_span;

                    let mut any_two = false;
                    let mut updates: Vec<(usize, u8, f64)> = Vec::with_capacity(merged_indices.len());
                    for (idx, &ni) in merged_indices.iter().enumerate() {
                        let note_lvl = detect_note_beam_level_at_spine(
                            &mutable_notes,
                            &merged_indices,
                            idx,
                            side,
                            &target_y_fn,
                            primary_thickness,
                        );
                        let nh = &mutable_notes[ni];
                        let g = get_system_geometry_at_x(sys, nh.x).line_gap;
                        let sx = get_notehead_stem_x(nh, side, g);
                        let aligned_len = min_stem_len_for_level(g, note_lvl)
                            .max(js_round((target_y_fn(sx) - nh.y).abs()));
                        if note_lvl == 2 {
                            any_two = true;
                        }
                        updates.push((ni, note_lvl, aligned_len));
                    }

                    let multi_voice_sys = get_system_voice_count(Some(sys)) >= 2;
                    let dir = match side {
                        BeamSide::Up => StemDirection::Up,
                        BeamSide::Down => StemDirection::Down,
                    };
                    for (ni, note_lvl, aligned_len) in updates {
                        let nh = &mut mutable_notes[ni];
                        if nh.stem_direction == StemDirection::Both && multi_voice_sys {
                            if side == BeamSide::Up {
                                nh.stem_length = aligned_len;
                                nh.beam_level = note_lvl;
                            } else {
                                nh.down_stem_length = Some(aligned_len);
                                nh.down_beam_level = Some(note_lvl);
                            }
                        } else {
                            nh.stem_direction = dir;
                            nh.stem_length = aligned_len;
                            nh.beam_level = note_lvl;
                            nh.down_stem_length = None;
                            nh.down_beam_level = None;
                        }
                        nh.note_type = derive_note_type(nh.fill, nh.stem_direction, nh.beam_level);
                        nh.duration_beats = note_type_to_beats(nh.note_type, nh.dots);
                    }
                    bm.beam_level = if any_two { 2 } else { 1 };
                    return;
                }

                // Prevent a notehead from belonging to two separate beams on the same stem side
                let mut unclaimed_group: Vec<usize> = group
                    .into_iter()
                    .filter(|&ni| {
                        let nid = &mutable_notes[ni].id;
                        !detected_beams
                            .iter()
                            .any(|bm| bm.system_id == sys.id && bm.stem_side == side && bm.note_ids.contains(nid))
                    })
                    .collect();
                if unclaimed_group.len() < 2 {
                    return;
                }
                unclaimed_group
                    .sort_by(|&a, &b| mutable_notes[a].x.total_cmp(&mutable_notes[b].x));

                let u_first = &mutable_notes[unclaimed_group[0]];
                let u_last = &mutable_notes[unclaimed_group[unclaimed_group.len() - 1]];
                let u_first_g = get_system_geometry_at_x(sys, u_first.x).line_gap;
                let u_last_g = get_system_geometry_at_x(sys, u_last.x).line_gap;
                let ubx0 = js_round(get_notehead_stem_x(u_first, side, u_first_g));
                let ubx1 = js_round(get_notehead_stem_x(u_last, side, u_last_g));
                let uby0 = js_round(span.y_at_x(ubx0));
                let uby1 = js_round(span.y_at_x(ubx1));

                let span_y_fn = |x: f64| span.y_at_x(x);
                let mut group_max_level: u8 = 1;
                let mut updates: Vec<(usize, u8, f64)> = Vec::with_capacity(unclaimed_group.len());
                for (idx, &ni) in unclaimed_group.iter().enumerate() {
                    let note_lvl = detect_note_beam_level_at_spine(
                        &mutable_notes,
                        &unclaimed_group,
                        idx,
                        side,
                        &span_y_fn,
                        span.mean_thickness,
                    );
                    let nh = &mutable_notes[ni];
                    let g = get_system_geometry_at_x(sys, nh.x).line_gap;
                    let sx = get_notehead_stem_x(nh, side, g);
                    let target_tip_y = span.y_at_x(sx);
                    let aligned_len = min_stem_len_for_level(g, note_lvl)
                        .max(js_round((target_tip_y - nh.y).abs()));
                    if note_lvl == 2 {
                        group_max_level = 2;
                    }
                    updates.push((ni, note_lvl, aligned_len));
                }

                let multi_voice_sys = get_system_voice_count(Some(sys)) >= 2;
                let dir = match side {
                    BeamSide::Up => StemDirection::Up,
                    BeamSide::Down => StemDirection::Down,
                };
                for (ni, note_lvl, aligned_len) in updates {
                    let nh = &mut mutable_notes[ni];
                    if nh.stem_direction == StemDirection::Both && multi_voice_sys {
                        if side == BeamSide::Up {
                            nh.stem_length = aligned_len;
                            nh.beam_level = note_lvl;
                        } else {
                            nh.down_stem_length = Some(aligned_len);
                            nh.down_beam_level = Some(note_lvl);
                        }
                    } else {
                        nh.stem_direction = dir;
                        nh.stem_length = aligned_len;
                        nh.beam_level = note_lvl;
                        nh.down_stem_length = None;
                        nh.down_beam_level = None;
                    }
                    nh.note_type = derive_note_type(nh.fill, nh.stem_direction, nh.beam_level);
                    nh.duration_beats = note_type_to_beats(nh.note_type, nh.dots);
                }

                let new_beam_id = format!("beam-{}-{}", sys.id, detected_beams.len() + 1);
                beam_thickness_by_id.insert(new_beam_id.clone(), span.mean_thickness);
                detected_beams.push(GuidedBeam {
                    id: new_beam_id,
                    system_id: sys.id.clone(),
                    note_ids: unclaimed_group
                        .iter()
                        .map(|&i| mutable_notes[i].id.clone())
                        .collect(),
                    stem_side: side,
                    beam_level: group_max_level,
                    start_x: ubx0,
                    start_y: uby0,
                    end_x: ubx1,
                    end_y: uby1,
                });
            };

            apply_beam_group(up_group, BeamSide::Up);
            apply_beam_group(down_group, BeamSide::Down);
        }
    }

    // Polyphonic pre-assignment per system
    let mut poly_sys_ids: HashMap<String, bool> = HashMap::new();
    let mut single_voice_sys_ids: HashMap<String, bool> = HashMap::new();
    for sys in systems {
        if get_system_voice_count(Some(sys)) == 1 {
            single_voice_sys_ids.insert(sys.id.clone(), true);
            continue;
        }
        let sys_notes: Vec<GuidedNotehead> = mutable_notes
            .iter()
            .filter(|n| n.system_id == sys.id)
            .cloned()
            .collect();
        if is_system_polyphonic(sys, &sys_notes) {
            poly_sys_ids.insert(sys.id.clone(), true);
        }
    }

    let resolved_notes: Vec<GuidedNotehead> = mutable_notes
        .into_iter()
        .map(|mut nh| {
            let mut voices: Vec<u8> = vec![1];
            if !single_voice_sys_ids.contains_key(&nh.system_id) {
                if nh.stem_direction == StemDirection::Both {
                    voices = vec![1, 2];
                } else if poly_sys_ids.contains_key(&nh.system_id) {
                    if nh.stem_direction == StemDirection::Up {
                        voices = vec![1];
                    } else if nh.stem_direction == StemDirection::Down {
                        voices = vec![2];
                    } else {
                        voices = if nh.staff_pos >= 4 { vec![1] } else { vec![2] };
                    }
                }
            }
            let voice = voices_to_legacy_voice(&voices);
            nh.voices = Some(voices);
            nh.voice = Some(voice);
            nh
        })
        .collect();

    // Preserve per-note OMR durations/beamLevels (matches TS passing keyFifths = 0)
    let final_notes =
        recompute_guided_noteheads(&resolved_notes, systems, clefs, 0, Some(key_boxes));

    StemsBeamsResult {
        noteheads: final_notes,
        beams: detected_beams,
        beam_spans,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::staff_pos_to_pitch;
    use crate::types::{ClefType, LocalAccidental, NoteType};

    fn sample_system(width: f64, voice_count: u8) -> GuidedStaffSystem {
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
            voice_count: Some(voice_count),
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
            preliminary_pitch: staff_pos_to_pitch(staff_pos, ClefType::Treble, 0, LocalAccidental::None),
            stem_direction: StemDirection::Up,
            stem_length: 36.0,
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

    fn draw_filled_oval(bin: &mut [u8], width: u32, height: u32, cx: f64, cy: f64, rx: f64, ry: f64) {
        let wu = width as usize;
        let x0 = (cx - rx - 1.0).floor().max(0.0) as usize;
        let x1 = (cx + rx + 1.0).ceil().min((width - 1) as f64) as usize;
        let y0 = (cy - ry - 1.0).floor().max(0.0) as usize;
        let y1 = (cy + ry + 1.0).ceil().min((height - 1) as f64) as usize;
        for y in y0..=y1 {
            let dy = (y as f64 - cy) / ry;
            for x in x0..=x1 {
                let dx = (x as f64 - cx) / rx;
                if dx * dx + dy * dy <= 1.05 {
                    bin[y * wu + x] = 1;
                }
            }
        }
    }

    #[test]
    fn beamed_eighth_pair_detects_beam_and_syncs_stems() {
        let width = 320u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64, 1);
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        // Two filled noteheads at (110, 122) [pos 1] and (160, 116) [pos 2]
        draw_filled_oval(&mut bin, width, height, 110.0, 122.0, 6.2, 4.7);
        draw_filled_oval(&mut bin, width, height, 160.0, 116.0, 6.2, 4.7);
        // Up-stems on right edge (116 and 166) up to y=70
        for y in 70..=122 {
            bin[y * wu + 115] = 1;
            bin[y * wu + 116] = 1;
        }
        for y in 70..=116 {
            bin[y * wu + 165] = 1;
            bin[y * wu + 166] = 1;
        }
        // Horizontal beam (thickness 5px) connecting x=115..166 at y=68..72
        for y in 68..=72 {
            for x in 115..=166 {
                bin[y * wu + x] = 1;
            }
        }

        let notes = vec![make_note("n1", 110.0, 122.0, 1), make_note("n2", 160.0, 116.0, 2)];
        let res = detect_guided_step4_stems(
            &bin, width, height, &[sys], &notes, &[], &[], &[], None, None, None,
        );
        assert_eq!(res.beams.len(), 1);
        assert_eq!(res.beams[0].stem_side, BeamSide::Up);
        assert_eq!(res.beams[0].beam_level, 1);
        assert_eq!(res.noteheads[0].note_type, NoteType::Eighth);
        assert_eq!(res.noteheads[1].note_type, NoteType::Eighth);
        assert_eq!(res.noteheads[0].duration_beats, 0.5);
    }

    #[test]
    fn mixed_eighth_and_sixteenth_beam_group_preserves_per_note_levels() {
        let width = 360u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64, 1);
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        let xs = [100.0, 150.0, 200.0];
        for &x in &xs {
            draw_filled_oval(&mut bin, width, height, x, 122.0, 6.2, 4.7);
            let sx = (x + 5.8).round() as usize;
            for y in 66..=122 {
                bin[y * wu + sx] = 1;
                bin[y * wu + sx + 1] = 1;
            }
        }
        // Primary beam across all 3 stems at y=64..68
        for y in 64..=68 {
            for x in 105..=207 {
                bin[y * wu + x] = 1;
            }
        }
        // Secondary beam ONLY between stem 2 and stem 3 (x=155..207) at y=73..77
        for y in 73..=77 {
            for x in 155..=207 {
                bin[y * wu + x] = 1;
            }
        }

        let notes = vec![
            make_note("n1", 100.0, 122.0, 1),
            make_note("n2", 150.0, 122.0, 1),
            make_note("n3", 200.0, 122.0, 1),
        ];
        let res = detect_guided_step4_stems(
            &bin, width, height, &[sys], &notes, &[], &[], &[], None, None, None,
        );
        assert_eq!(res.beams.len(), 1);
        assert_eq!(res.beams[0].beam_level, 2);
        assert_eq!(res.noteheads[0].note_type, NoteType::Eighth);
        assert_eq!(res.noteheads[1].note_type, NoteType::Sixteenth);
        assert_eq!(res.noteheads[2].note_type, NoteType::Sixteenth);
    }

    #[test]
    fn stacked_two_voice_column_splits_up_and_down_stems_and_voices() {
        let width = 320u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64, 2);
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        // Two filled noteheads stacked vertically at x=150: upper y=98 (pos 5), lower y=116 (pos 2)
        draw_filled_oval(&mut bin, width, height, 150.0, 98.0, 6.2, 4.7);
        draw_filled_oval(&mut bin, width, height, 150.0, 116.0, 6.2, 4.7);
        // Up-stem from upper note (x=156, y=58..98)
        for y in 58..=98 {
            bin[y * wu + 155] = 1;
            bin[y * wu + 156] = 1;
        }
        // Down-stem from lower note (x=144, y=116..158)
        for y in 116..=158 {
            bin[y * wu + 144] = 1;
            bin[y * wu + 145] = 1;
        }

        let notes = vec![make_note("top", 150.0, 98.0, 5), make_note("bot", 150.0, 116.0, 2)];
        let res = detect_guided_step4_stems(
            &bin, width, height, &[sys], &notes, &[], &[], &[], None, None, None,
        );
        assert_eq!(res.noteheads[0].stem_direction, StemDirection::Up);
        assert_eq!(res.noteheads[0].voice, Some(VoiceAssignment::Single(1)));
        assert_eq!(res.noteheads[1].stem_direction, StemDirection::Down);
        assert_eq!(res.noteheads[1].voice, Some(VoiceAssignment::Single(2)));
    }

    #[test]
    fn thick_quarter_stem_is_not_misclassified_as_eighth_flag() {
        let width = 160u32;
        let height = 160u32;
        let wu = width as usize;
        let mut no_staff = vec![0u8; wu * (height as usize)];
        // 3px-wide vertical quarter-note stem shaft from y=40..90 at x=80,81,82.
        for y in 40..=90usize {
            for x in 80..=82usize {
                no_staff[y * wu + x] = 1;
            }
        }
        let level = detect_beam_level_for_tip_with_note(
            &no_staff,
            width,
            height,
            40.0,
            80.0,
            BeamSide::Up,
            12.0,
            Some(92.0),
        );
        assert_eq!(level, 0);
    }

    #[test]
    fn isolated_eighth_flags_detected_for_up_down_and_staff_broken_flags() {
        let width = 160u32;
        let height = 180u32;
        let wu = width as usize;
        let line_gap = 12.0;

        // Up-stem eighth note with a curved flag broken by a removed staff line near the tip.
        let mut up_buf = vec![0u8; wu * (height as usize)];
        for y in 44..=96usize {
            up_buf[y * wu + 80] = 1;
            up_buf[y * wu + 81] = 1;
        }
        for (dx, y0, y1) in [(2usize, 46usize, 48usize), (5, 49, 53), (6, 52, 57), (7, 55, 61)] {
            for y in y0..=y1 {
                up_buf[y * wu + (80 + dx)] = 1;
            }
        }
        let up_level = detect_beam_level_for_tip_with_note(
            &up_buf,
            width,
            height,
            44.0,
            80.0,
            BeamSide::Up,
            line_gap,
            Some(98.0),
        );
        assert_eq!(up_level, 1);

        // Down-stem eighth note with curved flag to the right of the stem.
        let mut down_buf = vec![0u8; wu * (height as usize)];
        for y in 64..=118usize {
            down_buf[y * wu + 60] = 1;
            down_buf[y * wu + 61] = 1;
        }
        for (dx, y0, y1) in [(2usize, 114usize, 117usize), (4, 110, 115), (6, 105, 111), (7, 101, 106)] {
            for y in y0..=y1 {
                down_buf[y * wu + (60 + dx)] = 1;
            }
        }
        let down_level = detect_beam_level_for_tip_with_note(
            &down_buf,
            width,
            height,
            118.0,
            60.0,
            BeamSide::Down,
            line_gap,
            Some(62.0),
        );
        assert_eq!(down_level, 1);
    }

    #[test]
    fn guided_step4_stems_handles_fractional_notehead_y() {
        let width = 320u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64, 1);
        let mut bin = vec![0u8; wu * (height as usize)];
        draw_staff(&mut bin, width, &sys);

        draw_filled_oval(&mut bin, width, height, 120.0, 110.5, 6.2, 4.7);
        for y in 68..=110usize {
            bin[y * wu + 125] = 1;
            bin[y * wu + 126] = 1;
        }

        let notes = vec![make_note("frac", 120.0, 110.5, 3)];
        let res = detect_guided_step4_stems(
            &bin, width, height, &[sys], &notes, &[], &[], &[], None, None, None,
        );
        assert_eq!(res.noteheads[0].stem_direction, StemDirection::Up);
        assert_eq!(res.noteheads[0].note_type, NoteType::Quarter);
    }
}
