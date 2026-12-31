use std::collections::{HashSet, VecDeque};

use crate::geometry::{
    count_region_ink, get_system_geometry_at_x, get_system_voice_count, note_type_to_beats,
    remove_staff_lines_for_guided_systems, ComponentBox,
};
use crate::header::{mask_confirmed_header_regions, resolve_guided_content_start_x};
use crate::preprocess::js_round;
use crate::stems_beams::is_system_polyphonic;
use crate::types::{
    GuidedBarline, GuidedClefItem, GuidedKeySignatureBox, GuidedNotehead, GuidedRest,
    GuidedStaffSystem, GuidedTimeSignature, NoteType, StemDirection, StemSide, VoiceAssignment,
};

#[derive(Clone, Copy)]
struct ExclBox {
    x0: f64,
    x1: f64,
    y0: f64,
    y1: f64,
}

#[allow(clippy::too_many_arguments)]
pub fn detect_guided_step6_rests(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    noteheads: &[GuidedNotehead],
    clefs: &[GuidedClefItem],
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
) -> Vec<GuidedRest> {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return Vec::new();
    }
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
    let mut detected_rests: Vec<GuidedRest> = Vec::new();

    for sys in systems {
        let mut sys_bars: Vec<&GuidedBarline> =
            barlines.iter().filter(|b| b.system_id == sys.id).collect();
        sys_bars.sort_by(|a, b| a.x.total_cmp(&b.x));
        let sys_notes: Vec<GuidedNotehead> = noteheads
            .iter()
            .filter(|n| n.system_id == sys.id)
            .cloned()
            .collect();
        let start_geom = get_system_geometry_at_x(sys, sys.left_x);
        let first_interior_bar = sys_bars
            .iter()
            .find(|b| b.x > sys.left_x + start_geom.line_gap * 4.0)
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

        // Build exclusion boxes for already-locked noteheads (head + stem + flag + beam + dot) & barlines
        let mut exclusions: Vec<ExclBox> = Vec::new();
        let note_type_flag_level = |nt: NoteType| -> u8 {
            match nt {
                NoteType::Eighth => 1,
                NoteType::Sixteenth => 2,
                NoteType::ThirtySecond => 3,
                NoteType::SixtyFourth => 4,
                _ => 0,
            }
        };
        let has_horizontal_beam_link =
            |nh: &GuidedNotehead, g: f64, is_up: bool, tip_y: f64| -> bool {
                let own_beam_lvl = if nh.stem_direction == StemDirection::Both && !is_up {
                    nh.down_beam_level.unwrap_or(nh.beam_level)
                } else {
                    nh.beam_level
                };
                if own_beam_lvl == 0 {
                    return false;
                }
                let rx = (4.5f64).max(g * 0.54);
                let stem_x = if is_up {
                    if nh.up_stem_side == Some(StemSide::Left) {
                        nh.x - rx * 0.9
                    } else {
                        nh.x + rx * 0.9
                    }
                } else if nh.down_stem_side == Some(StemSide::Right) {
                    nh.x + rx * 0.9
                } else {
                    nh.x - rx * 0.9
                };
                let tol_y = (g * 0.25).round().max(2.0) as i32;
                let samples = 14usize;
                for other in &sys_notes {
                    if other.id == nh.id {
                        continue;
                    }
                    let other_has_side = other.stem_direction == StemDirection::Both
                        || (is_up && other.stem_direction == StemDirection::Up)
                        || (!is_up && other.stem_direction == StemDirection::Down);
                    if !other_has_side {
                        continue;
                    }
                    let other_beam_lvl = if other.stem_direction == StemDirection::Both && !is_up {
                        other.down_beam_level.unwrap_or(other.beam_level)
                    } else {
                        other.beam_level
                    };
                    if other_beam_lvl == 0 {
                        continue;
                    }
                    let dx = (other.x - nh.x).abs();
                    if dx < g * 0.6 || dx > g * 5.8 {
                        continue;
                    }
                    let other_len = if other.stem_direction == StemDirection::Both && !is_up {
                        other.down_stem_length.unwrap_or(other.stem_length)
                    } else {
                        other.stem_length
                    };
                    let other_tip_y = if is_up {
                        other.y - other_len
                    } else {
                        other.y + other_len
                    };
                    if (other_tip_y - tip_y).abs() > g * 2.5 {
                        continue;
                    }
                    let other_g = get_system_geometry_at_x(sys, other.x).line_gap;
                    let other_rx = (4.5f64).max(other_g * 0.54);
                    let other_stem_x = if is_up {
                        if other.up_stem_side == Some(StemSide::Left) {
                            other.x - other_rx * 0.9
                        } else {
                            other.x + other_rx * 0.9
                        }
                    } else if other.down_stem_side == Some(StemSide::Right) {
                        other.x + other_rx * 0.9
                    } else {
                        other.x - other_rx * 0.9
                    };
                    let mut hits = 0usize;
                    for s in 0..samples {
                        let t = 0.18 + (0.64 * s as f64) / ((samples - 1) as f64);
                        let sx = (stem_x + (other_stem_x - stem_x) * t).round() as i32;
                        let sy = (tip_y + (other_tip_y - tip_y) * t).round() as i32;
                        if sx < 0 || sx >= w {
                            continue;
                        }
                        let yy0 = (sy - tol_y).max(0) as usize;
                        let yy1 = (sy + tol_y).min(h - 1) as usize;
                        let mut found = false;
                        for yy in yy0..=yy1 {
                            if no_staff[yy * wu + sx as usize] == 1 {
                                found = true;
                                break;
                            }
                        }
                        if found {
                            hits += 1;
                        }
                    }
                    if (hits as f64) / (samples as f64) >= 0.75 {
                        return true;
                    }
                }
                false
            };
        let push_flag_exclusion =
            |exclusions: &mut Vec<ExclBox>,
             nh: &GuidedNotehead,
             g: f64,
             is_up: bool,
             tip_y: f64,
             flag_level: u8| {
                if flag_level == 0 || has_horizontal_beam_link(nh, g, is_up, tip_y) {
                    return;
                }
                let rx = (4.5f64).max(g * 0.54);
                let stem_x = if is_up {
                    if nh.up_stem_side == Some(StemSide::Left) {
                        nh.x - rx * 0.9
                    } else {
                        nh.x + rx * 0.9
                    }
                } else if nh.down_stem_side == Some(StemSide::Right) {
                    nh.x + rx * 0.9
                } else {
                    nh.x - rx * 0.9
                };
                let extra_h = (flag_level.saturating_sub(1) as f64)
                    * g
                    * if flag_level >= 3 { 0.58 } else { 0.72 };
                let flag_span_y = g * (2.85 + extra_h);
                // Flags curve right from the stem tip (~1.48g peak in SMuFL/Bravura; include margin for scan/offset shift).
                let x0 = stem_x - g * 0.25;
                let x1 = stem_x + g * 1.55;
                if is_up {
                    exclusions.push(ExclBox {
                        x0,
                        x1,
                        y0: tip_y - g * 0.55,
                        y1: (tip_y + g * 0.55).max((nh.y + g * 0.15).min(tip_y + flag_span_y)),
                    });
                } else {
                    exclusions.push(ExclBox {
                        x0,
                        x1,
                        y0: (tip_y - g * 0.55).min((nh.y - g * 0.15).max(tip_y - flag_span_y)),
                        y1: tip_y + g * 0.55,
                    });
                }
            };
        for nh in &sys_notes {
            let g = get_system_geometry_at_x(sys, nh.x).line_gap;
            let nt_flag_lvl = note_type_flag_level(nh.note_type);
            let right_mult = match nh.dots {
                2 => 2.55,
                1 => 1.95,
                _ => 0.9,
            };
            let y_mult = if nh.dots > 0 { 1.15 } else { 0.78 };
            exclusions.push(ExclBox {
                x0: nh.x - g * 0.9,
                x1: nh.x + g * right_mult,
                y0: nh.y - g * y_mult,
                y1: nh.y + g * y_mult,
            });
            if nh.stem_direction == StemDirection::Both {
                let up_tip_y = nh.y - nh.stem_length;
                let down_tip_y = nh.y + nh.down_stem_length.unwrap_or(nh.stem_length);
                let up_flag_lvl = nh.beam_level.max(nt_flag_lvl);
                let down_flag_lvl = nh.down_beam_level.unwrap_or(nh.beam_level);
                let max_beam = up_flag_lvl.max(down_flag_lvl);
                exclusions.push(ExclBox {
                    x0: nh.x - g * 0.95,
                    x1: nh.x + g * if max_beam > 0 { 1.35 } else { 0.95 },
                    y0: up_tip_y - g * 0.55,
                    y1: down_tip_y + g * 0.55,
                });
                push_flag_exclusion(&mut exclusions, nh, g, true, up_tip_y, up_flag_lvl);
                push_flag_exclusion(&mut exclusions, nh, g, false, down_tip_y, down_flag_lvl);
            } else if nh.stem_direction != StemDirection::None {
                let is_up = nh.stem_direction == StemDirection::Up;
                let tip_y = if is_up {
                    nh.y - nh.stem_length
                } else {
                    nh.y + nh.stem_length
                };
                let flag_lvl = nh.beam_level.max(nt_flag_lvl);
                exclusions.push(ExclBox {
                    x0: nh.x - g * 0.95,
                    x1: nh.x + g * if flag_lvl > 0 { 1.35 } else { 0.95 },
                    y0: nh.y.min(tip_y) - g * 0.55,
                    y1: nh.y.max(tip_y) + g * 0.55,
                });
                push_flag_exclusion(&mut exclusions, nh, g, is_up, tip_y, flag_lvl);
            }
        }

        // Also mask horizontal beams spanning consecutive beamed eighth/16th notes
        let mut sorted_sys_notes: Vec<&GuidedNotehead> = sys_notes.iter().collect();
        sorted_sys_notes.sort_by(|a, b| a.x.total_cmp(&b.x));
        if sorted_sys_notes.len() >= 2 {
            for i in 0..(sorted_sys_notes.len() - 1) {
                let a = sorted_sys_notes[i];
                let b = sorted_sys_notes[i + 1];
                if a.beam_level > 0
                    && b.beam_level > 0
                    && a.stem_direction != StemDirection::None
                    && a.stem_direction == b.stem_direction
                {
                    let g = get_system_geometry_at_x(sys, (a.x + b.x) / 2.0).line_gap;
                    if b.x - a.x <= g * 5.8 {
                        let tip_ya = if a.stem_direction == StemDirection::Up {
                            a.y - a.stem_length
                        } else {
                            a.y + a.stem_length
                        };
                        let tip_yb = if b.stem_direction == StemDirection::Up {
                            b.y - b.stem_length
                        } else {
                            b.y + b.stem_length
                        };
                        exclusions.push(ExclBox {
                            x0: a.x - g * 0.5,
                            x1: b.x + g * 0.5,
                            y0: tip_ya.min(tip_yb) - g * 0.75,
                            y1: tip_ya.max(tip_yb) + g * 0.75,
                        });
                    }
                }
            }
        }

        for bar in &sys_bars {
            let g = get_system_geometry_at_x(sys, bar.x).line_gap;
            exclusions.push(ExclBox {
                x0: bar.x - g * 0.7,
                x1: bar.x + g * 0.7,
                y0: 0.0,
                y1: (h - 1) as f64,
            });
        }

        let is_masked = |x: f64, y: f64| -> bool {
            exclusions
                .iter()
                .any(|ex| x >= ex.x0 && x <= ex.x1 && y >= ex.y0 && y <= ex.y1)
        };

        let mut boundaries: Vec<f64> = sys_bars
            .iter()
            .map(|b| b.x)
            .filter(|&bx| bx > content_start_x + 12.0)
            .collect();
        if boundaries.is_empty() || boundaries[boundaries.len() - 1] < sys.right_x - 16.0 {
            boundaries.push(sys.right_x);
        }

        let is_poly_sys =
            get_system_voice_count(Some(sys)) >= 2 || is_system_polyphonic(sys, &sys_notes);
        let sys_ref_x = (sys.left_x + sys.right_x) / 2.0;
        let sys_ref_geom = get_system_geometry_at_x(sys, sys_ref_x);
        let sys_line_thick = (1.0f64).max(if sys.line_thickness > 0.0 {
            sys.line_thickness
        } else {
            2.0
        });

        let mut upper_limit_y = 1i32;
        let mut lower_limit_y = h - 2;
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

        let get_vertical_scan_bounds = |col_geom: &crate::geometry::SystemGeometry| -> (i32, i32) {
            let margin = col_geom.line_gap * if is_poly_sys { 2.1 } else { 0.5 };
            let y0 = upper_limit_y.max((col_geom.lines[0] - margin).floor() as i32);
            let y1 = lower_limit_y.min((col_geom.lines[4] + margin).ceil() as i32);
            (y0, y1)
        };

        let mut sys_detected_rests: Vec<GuidedRest> = Vec::new();
        let mut prev_x = content_start_x;

        for end_x in boundaries {
            let mid_geom = get_system_geometry_at_x(sys, (prev_x + end_x) / 2.0);
            let g = mid_geom.line_gap;
            if end_x - prev_x < g * 1.4 {
                prev_x = end_x;
                continue;
            }

            let scan_x0 = (1i32).max((prev_x + g * 0.45).ceil() as i32);
            let scan_x1 = (w - 2).min((end_x - g * 0.45).floor() as i32);
            if scan_x1 <= scan_x0 {
                prev_x = end_x;
                continue;
            }

            let start_scan = get_vertical_scan_bounds(&get_system_geometry_at_x(sys, scan_x0 as f64));
            let end_scan = get_vertical_scan_bounds(&get_system_geometry_at_x(sys, scan_x1 as f64));
            let roi_y0 = (1i32).max(start_scan.0.min(end_scan.0));
            let roi_y1 = (h - 2).min(start_scan.1.max(end_scan.1));
            let roi_w_i = scan_x1 - scan_x0 + 1;
            let roi_h_i = roi_y1 - roi_y0 + 1;
            if roi_w_i <= 0 || roi_h_i <= 0 {
                prev_x = end_x;
                continue;
            }
            let roi_w = roi_w_i as usize;
            let roi_h = roi_h_i as usize;

            let bridge_x = (2.0f64).max((4.0f64).min(js_round(g * 0.22))) as i32;
            let bridge_y = (2.0f64)
                .max(js_round(g * 0.45).min((sys_line_thick + 2.0).ceil())) as i32;
            let mut visited = vec![0u8; roi_w * roi_h];
            let mut queue: VecDeque<(i32, i32)> = VecDeque::new();
            let mut clusters: Vec<ComponentBox> = Vec::new();

            let mut col_y0 = vec![0i32; roi_w];
            let mut col_y1 = vec![0i32; roi_w];
            for lx in 0..roi_w {
                let (by0, by1) =
                    get_vertical_scan_bounds(&get_system_geometry_at_x(sys, (scan_x0 + lx as i32) as f64));
                col_y0[lx] = by0;
                col_y1[lx] = by1;
            }

            for lx in 0..roi_w {
                let x = scan_x0 + lx as i32;
                let cy0 = roi_y0.max(col_y0[lx]);
                let cy1 = roi_y1.min(col_y1[lx]);
                for y in cy0..=cy1 {
                    let ly = (y - roi_y0) as usize;
                    let v_idx = ly * roi_w + lx;
                    if visited[v_idx] == 1 {
                        continue;
                    }
                    if no_staff[(y as usize) * wu + (x as usize)] != 1 || is_masked(x as f64, y as f64)
                    {
                        continue;
                    }

                    visited[v_idx] = 1;
                    queue.clear();
                    queue.push_back((x, y));

                    let mut c_min_x = x;
                    let mut c_max_x = x;
                    let mut c_min_y = y;
                    let mut c_max_y = y;
                    let mut area = 0usize;

                    while let Some((qx, qy)) = queue.pop_front() {
                        area += 1;
                        if qx < c_min_x {
                            c_min_x = qx;
                        }
                        if qx > c_max_x {
                            c_max_x = qx;
                        }
                        if qy < c_min_y {
                            c_min_y = qy;
                        }
                        if qy > c_max_y {
                            c_max_y = qy;
                        }

                        let nx0 = scan_x0.max(qx - bridge_x);
                        let nx1 = scan_x1.min(qx + bridge_x);
                        for nx in nx0..=nx1 {
                            let nlx = (nx - scan_x0) as usize;
                            let ny0 = roi_y0.max(col_y0[nlx]).max(qy - bridge_y);
                            let ny1 = roi_y1.min(col_y1[nlx]).min(qy + bridge_y);
                            for ny in ny0..=ny1 {
                                let nly = (ny - roi_y0) as usize;
                                let n_idx = nly * roi_w + nlx;
                                if visited[n_idx] == 1 {
                                    continue;
                                }
                                if no_staff[(ny as usize) * wu + (nx as usize)] == 1
                                    && !is_masked(nx as f64, ny as f64)
                                {
                                    visited[n_idx] = 1;
                                    queue.push_back((nx, ny));
                                }
                            }
                        }
                    }

                    if area >= 10 && c_max_x - c_min_x >= 2 {
                        clusters.push(ComponentBox {
                            min_x: c_min_x,
                            max_x: c_max_x,
                            min_y: c_min_y,
                            max_y: c_max_y,
                            area,
                        });
                    }
                }
            }

            for c in clusters {
                let cx = js_round((c.min_x + c.max_x) as f64 / 2.0);
                let geom = get_system_geometry_at_x(sys, cx);
                let cg = geom.line_gap;
                let cw = (c.max_x - c.min_x + 1) as f64;
                let ch = (c.max_y - c.min_y + 1) as f64;
                let box_area = (1.0f64).max(cw * ch);
                let fill_ratio = (c.area as f64) / box_area;

                let overlaps_note = sys_notes.iter().any(|n| {
                    (n.x - cx).abs() < cg * 0.9
                        && (c.min_y as f64) <= n.y + cg * 0.7
                        && (c.max_y as f64) >= n.y - cg * 0.7
                });
                if overlaps_note {
                    continue;
                }

                let mut rest_type: Option<NoteType> = None;
                let in_standard_whole_half_band = (c.min_y as f64) >= geom.lines[1] - cg * 0.28
                    && (c.max_y as f64) <= geom.lines[2] + cg * 0.28;
                let scan_bounds = get_vertical_scan_bounds(&geom);

                // 1. Whole / Half Rest
                if in_standard_whole_half_band
                    && cw >= cg * 0.65
                    && cw <= cg * 2.1
                    && ch >= 2.0
                    && ch <= cg * 0.85
                    && fill_ratio >= 0.5
                {
                    let mid_y = (c.min_y + c.max_y) as f64 / 2.0;
                    let space_mid = (geom.lines[1] + geom.lines[2]) / 2.0;
                    rest_type = Some(if mid_y < space_mid {
                        NoteType::Whole
                    } else {
                        NoteType::Half
                    });
                } else if is_poly_sys
                    && cw >= cg * 0.8
                    && cw <= cg * 1.75
                    && ch >= (3.0f64).max(cg * 0.32)
                    && ch <= cg * 0.8
                    && fill_ratio >= 0.68
                    && c.min_y >= scan_bounds.0
                    && c.max_y <= scan_bounds.1
                {
                    let mid_y = (c.min_y + c.max_y) as f64 / 2.0;
                    let rel_pos = (mid_y - geom.lines[0]) / cg;
                    let frac = rel_pos - rel_pos.floor();
                    rest_type = Some(if frac < 0.5 {
                        NoteType::Whole
                    } else {
                        NoteType::Half
                    });
                }
                // 2. Vertical Rests (Quarter, Eighth, 16th)
                else if cw >= cg * 0.3
                    && cw <= cg * 1.55
                    && ch >= cg * 1.15
                    && ch <= cg * 3.8
                    && c.area >= (14.0f64).max(js_round(cg * 1.35)) as usize
                    && (0.12..=0.72).contains(&fill_ratio)
                    && if is_poly_sys {
                        c.min_y >= scan_bounds.0 - 2 && c.max_y <= scan_bounds.1 + 2
                    } else {
                        (c.min_y as f64) >= geom.lines[0] - cg * 0.45
                            && (c.max_y as f64) <= geom.lines[4] + cg * 0.45
                    }
                {
                    let third_h = ch / 3.0;
                    let top_r = count_region_ink(
                        &no_staff,
                        width,
                        height,
                        c.min_x as f64,
                        c.min_y as f64,
                        c.max_x as f64,
                        c.min_y as f64 + third_h,
                    );
                    let mid_r = count_region_ink(
                        &no_staff,
                        width,
                        height,
                        c.min_x as f64,
                        c.min_y as f64 + third_h,
                        c.max_x as f64,
                        c.min_y as f64 + third_h * 2.0,
                    );
                    let bot_r = count_region_ink(
                        &no_staff,
                        width,
                        height,
                        c.min_x as f64,
                        c.min_y as f64 + third_h * 2.0,
                        c.max_x as f64,
                        c.max_y as f64,
                    );

                    let top_ratio = if top_r.total > 0 {
                        top_r.ink as f64 / top_r.total as f64
                    } else {
                        0.0
                    };
                    let mid_ratio = if mid_r.total > 0 {
                        mid_r.ink as f64 / mid_r.total as f64
                    } else {
                        0.0
                    };
                    let bot_ratio = if bot_r.total > 0 {
                        bot_r.ink as f64 / bot_r.total as f64
                    } else {
                        0.0
                    };

                    if ch >= cg * 2.05 && top_ratio >= 0.08 && mid_ratio >= 0.14 && bot_ratio >= 0.08
                    {
                        let top_left = count_region_ink(
                            &no_staff,
                            width,
                            height,
                            c.min_x as f64,
                            c.min_y as f64,
                            cx,
                            c.min_y as f64 + ch * 0.45,
                        );
                        let bot_left = count_region_ink(
                            &no_staff,
                            width,
                            height,
                            c.min_x as f64,
                            c.min_y as f64 + ch * 0.45,
                            cx,
                            c.max_y as f64,
                        );
                        let tl_ratio = if top_left.total > 0 {
                            top_left.ink as f64 / top_left.total as f64
                        } else {
                            0.0
                        };
                        let bl_ratio = if bot_left.total > 0 {
                            bot_left.ink as f64 / bot_left.total as f64
                        } else {
                            0.0
                        };
                        rest_type = Some(if tl_ratio > 0.34 && bl_ratio > 0.28 && mid_ratio < 0.34 {
                            NoteType::Sixteenth
                        } else {
                            NoteType::Quarter
                        });
                    } else if ch >= cg * 1.15
                        && ch < cg * 2.2
                        && if is_poly_sys {
                            (c.min_y as f64) >= geom.lines[0] - cg * 1.25
                                && (c.max_y as f64) <= geom.lines[4] + cg * 1.25
                        } else {
                            (c.min_y as f64) >= geom.lines[1] - cg * 0.45
                                && (c.max_y as f64) <= geom.lines[3] + cg * 0.55
                        }
                    {
                        rest_type = Some(NoteType::Eighth);
                    }
                }

                let Some(rt) = rest_type else {
                    continue;
                };

                let rest_mid_pos_y = (c.min_y + c.max_y) as f64 / 2.0;
                let std_rest_y = match rt {
                    NoteType::Whole => js_round(geom.lines[1] + cg * 0.25),
                    NoteType::Half => js_round(geom.lines[2] - cg * 0.25),
                    _ => js_round(geom.lines[2]),
                };
                let rest_y = if is_poly_sys && (rest_mid_pos_y - std_rest_y).abs() > cg * 0.55 {
                    js_round(rest_mid_pos_y)
                } else {
                    std_rest_y
                };

                if sys_detected_rests
                    .iter()
                    .any(|r| (r.x - cx).abs() < cg * 0.9 && (r.y - rest_y).abs() < cg * 1.15)
                {
                    continue;
                }

                let mut dots: u8 = 0;
                let dot_region = count_region_ink(
                    &no_staff,
                    width,
                    height,
                    (c.max_x + 2) as f64,
                    rest_y - cg * 0.55,
                    (c.max_x as f64) + js_round(cg * 0.95),
                    rest_y + cg * 0.55,
                );
                if dot_region.total > 0 && dot_region.ink >= 4 {
                    let dr = dot_region.ink as f64 / dot_region.total as f64;
                    if (0.06..=0.42).contains(&dr) {
                        dots = 1;
                    }
                }

                let voice = if is_poly_sys && rest_mid_pos_y > geom.lines[2] + cg * 0.35 {
                    VoiceAssignment::Single(2)
                } else {
                    VoiceAssignment::Single(1)
                };

                sys_detected_rests.push(GuidedRest {
                    id: format!(
                        "rest-{}-{}",
                        sys.id,
                        detected_rests.len() + sys_detected_rests.len() + 1
                    ),
                    system_id: sys.id.clone(),
                    x: cx,
                    y: rest_y,
                    rest_type: rt,
                    dots,
                    duration_beats: note_type_to_beats(rt, dots),
                    voice: Some(voice),
                    voices: None,
                });
            }

            prev_x = end_x;
        }

        // Split vertically stacked polyphonic rests cleanly into Voice 1 (upper) and Voice 2 (lower)
        if is_poly_sys && sys_detected_rests.len() > 1 {
            let mut used: HashSet<usize> = HashSet::new();
            for i in 0..sys_detected_rests.len() {
                if used.contains(&i) {
                    continue;
                }
                let g = get_system_geometry_at_x(sys, sys_detected_rests[i].x).line_gap;
                let mut group = vec![i];
                for j in (i + 1)..sys_detected_rests.len() {
                    if used.contains(&j) {
                        continue;
                    }
                    if (sys_detected_rests[j].x - sys_detected_rests[i].x).abs() < g * 1.1 {
                        group.push(j);
                    }
                }
                if group.len() >= 2 {
                    group.sort_by(|&a, &b| {
                        sys_detected_rests[a].y.total_cmp(&sys_detected_rests[b].y)
                    });
                    sys_detected_rests[group[0]].voice = Some(VoiceAssignment::Single(1));
                    for &idx in &group[1..] {
                        sys_detected_rests[idx].voice = Some(VoiceAssignment::Single(2));
                    }
                    for idx in group {
                        used.insert(idx);
                    }
                }
            }
        }

        detected_rests.extend(sys_detected_rests);
    }

    detected_rests
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::staff_pos_to_pitch;
    use crate::types::{ClefType, LocalAccidental, NoteheadFill};

    fn sample_system(width: f64) -> GuidedStaffSystem {
        GuidedStaffSystem {
            id: "sys-1".to_string(),
            left_x: 40.0,
            right_x: width - 40.0,
            left_top_y: 80.0,
            left_bottom_y: 128.0, // lineGap = 12; lines: 80, 92, 104, 116, 128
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

    #[test]
    fn distinguishes_whole_and_half_rests_in_space_2() {
        let width = 360u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64);
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        // Whole rest hanging from line 1 (y=92..97, x=110..124)
        for y in 92..=97 {
            for x in 110..=124 {
                bin[y * wu + x] = 1;
            }
        }
        // Half rest sitting on line 2 (y=99..104, x=210..224)
        for y in 99..=104 {
            for x in 210..=224 {
                bin[y * wu + x] = 1;
            }
        }

        let rests = detect_guided_step6_rests(
            &bin, width, height, &[sys], &[], &[], &[], &[], None, None,
        );
        assert_eq!(rests.len(), 2, "got {:?}", rests);
        assert_eq!(rests[0].rest_type, NoteType::Whole);
        assert_eq!(rests[1].rest_type, NoteType::Half);
    }

    #[test]
    fn masks_horizontal_beam_so_it_is_not_misread_as_rest() {
        let width = 360u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64);
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        // Solid horizontal beam right in space 2 (y=94..99, x=110..150) connecting two down-stem eighth notes
        for y in 94..=99 {
            for x in 110..=150 {
                bin[y * wu + x] = 1;
            }
        }
        let make_eighth = |id: &str, x: f64| GuidedNotehead {
            id: id.to_string(),
            system_id: "sys-1".to_string(),
            x,
            y: 62.0,
            fill: NoteheadFill::Filled,
            staff_pos: 11,
            preliminary_pitch: staff_pos_to_pitch(11, ClefType::Treble, 0, LocalAccidental::None),
            stem_direction: StemDirection::Down,
            stem_length: 34.0,
            beam_level: 1,
            up_stem_side: None,
            down_stem_side: None,
            down_stem_length: None,
            down_beam_level: None,
            dots: 0,
            note_type: NoteType::Eighth,
            duration_beats: 0.5,
            local_accidental: LocalAccidental::None,
            final_pitch: None,
            voice: Some(VoiceAssignment::Single(1)),
            voices: Some(vec![1]),
        };

        let notes = vec![make_eighth("n1", 115.0), make_eighth("n2", 145.0)];
        let rests = detect_guided_step6_rests(
            &bin, width, height, &[sys], &[], &notes, &[], &[], None, None,
        );
        assert!(rests.is_empty(), "beam in space 2 should be masked: {:?}", rests);
    }

    #[test]
    fn detects_quarter_and_eighth_rests() {
        let width = 360u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64);
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        // Tall zigzag quarter rest spanning y=88..119 (h=32 >= 2.05 * 12) at x=120..128
        for y in 88..=119 {
            let offset = match (y - 88) / 8 {
                0 => (y - 88) / 2,
                1 => 4 - ((y - 96) / 2),
                2 => (y - 104) / 2,
                _ => 2,
            };
            for dx in 0..3 {
                bin[y * wu + (120 + offset + dx)] = 1;
            }
        }
        // Shorter eighth rest spanning y=94..113 (h=20 in [1.15*12, 2.2*12]) at x=220..228
        for y in 94..=99 {
            for x in 220..=225 {
                bin[y * wu + x] = 1;
            }
        }
        for y in 94..=113 {
            let x = 228 - ((y - 94) / 4);
            bin[y * wu + x] = 1;
            bin[y * wu + x + 1] = 1;
        }

        let rests = detect_guided_step6_rests(
            &bin, width, height, &[sys], &[], &[], &[], &[], None, None,
        );
        assert_eq!(rests.len(), 2, "got {:?}", rests);
        assert_eq!(rests[0].rest_type, NoteType::Quarter);
        assert_eq!(rests[1].rest_type, NoteType::Eighth);
    }

    #[test]
    fn masks_isolated_eighth_flag_so_tail_is_not_misread_as_rest() {
        let width = 360u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64); // lineGap = 12; lines: 80, 92, 104, 116, 128
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        // Up-stem eighth note at x=120, y=116 (line 3), stemX ~ 126, stemTipY = 78.
        // Outer curved flag tail sits at x=138..143 (1.5g..1.92g right of nh.x), y=91..111.
        for y in 91i32..=111 {
            let x_center = 142i32 - ((y - 96).abs() / 6);
            for dx in 0i32..4 {
                bin[(y as usize) * wu + (x_center + dx) as usize] = 1;
            }
        }

        let eighth = GuidedNotehead {
            id: "n-flag".to_string(),
            system_id: "sys-1".to_string(),
            x: 120.0,
            y: 116.0,
            fill: NoteheadFill::Filled,
            staff_pos: 2,
            preliminary_pitch: staff_pos_to_pitch(2, ClefType::Treble, 0, LocalAccidental::None),
            stem_direction: StemDirection::Up,
            stem_length: 38.0,
            beam_level: 1,
            up_stem_side: None,
            down_stem_side: None,
            down_stem_length: None,
            down_beam_level: None,
            dots: 0,
            note_type: NoteType::Eighth,
            duration_beats: 0.5,
            local_accidental: LocalAccidental::None,
            final_pitch: None,
            voice: Some(VoiceAssignment::Single(1)),
            voices: Some(vec![1]),
        };

        let rests = detect_guided_step6_rests(
            &bin, width, height, &[sys], &[], &[eighth], &[], &[], None, None,
        );
        assert!(
            rests.is_empty(),
            "outer flag tail of recognized eighth note should be masked: {:?}",
            rests
        );
    }

    #[test]
    fn beamed_eighth_pair_skips_flag_tail_exclusion() {
        let width = 360u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64); // lineGap = 12; lines: 80, 92, 104, 116, 128
        let mut bin = vec![0u8; wu * height as usize];
        draw_staff(&mut bin, width, &sys);

        // Two beamed up-stem eighth notes connected by a horizontal beam above line 0 (y=68..72).
        for y in 68usize..=72 {
            for x in 105usize..=168 {
                bin[y * wu + x] = 1;
            }
        }
        // Eighth-rest-shaped ink at x=117..125, y=94..113 (outside old 1.35g=116.2, inside flag box x=102.8..124.4).
        // Because the pair is horizontally beamed, flag-tail exclusion must be skipped.
        for y in 94usize..=99 {
            for x in 117usize..=122 {
                bin[y * wu + x] = 1;
            }
        }
        for y in 94usize..=113 {
            let x = 124 - ((y - 94) / 4);
            bin[y * wu + x] = 1;
            bin[y * wu + x + 1] = 1;
        }

        let make_eighth = |id: &str, x: f64| GuidedNotehead {
            id: id.to_string(),
            system_id: "sys-1".to_string(),
            x,
            y: 116.0,
            fill: NoteheadFill::Filled,
            staff_pos: 2,
            preliminary_pitch: staff_pos_to_pitch(2, ClefType::Treble, 0, LocalAccidental::None),
            stem_direction: StemDirection::Up,
            stem_length: 46.0,
            beam_level: 1,
            up_stem_side: None,
            down_stem_side: None,
            down_stem_length: None,
            down_beam_level: None,
            dots: 0,
            note_type: NoteType::Eighth,
            duration_beats: 0.5,
            local_accidental: LocalAccidental::None,
            final_pitch: None,
            voice: Some(VoiceAssignment::Single(1)),
            voices: Some(vec![1]),
        };

        let rests = detect_guided_step6_rests(
            &bin,
            width,
            height,
            &[sys],
            &[],
            &[make_eighth("n1", 100.0), make_eighth("n2", 160.0)],
            &[],
            &[],
            None,
            None,
        );
        // The detached ink outside the old 1.35g box stays visible because n1 and n2 are beamed.
        assert_eq!(rests.len(), 1, "expected beam-skipped ink to remain unmasked: {:?}", rests);
    }
}
