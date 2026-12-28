use std::collections::{HashMap, VecDeque};

use crate::geometry::{
    derive_note_type, get_system_geometry_at_x, note_type_to_beats,
    remove_staff_lines_for_guided_systems, staff_pos_to_y,
};
use crate::preprocess::js_round;
use crate::types::{
    BeamSide, GuidedBarline, GuidedBeam, GuidedNotehead, GuidedRest, GuidedStaffSystem, NoteType,
    StemDirection,
};

#[derive(Debug, Clone, PartialEq)]
pub struct DotsResult {
    pub noteheads: Vec<GuidedNotehead>,
    pub rests: Vec<GuidedRest>,
}

#[derive(Debug, Clone)]
struct DotBlob {
    id: usize,
    cx: f64,
    cy: f64,
    claimed: bool,
}

fn erase_disc(dot_mask: &mut [u8], width: u32, height: u32, cx: f64, cy: f64, rx: f64, ry: f64) {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return;
    }
    let wu = width as usize;
    let x0 = ((cx - rx).floor() as i32).max(0);
    let x1 = ((cx + rx).ceil() as i32).min(w - 1);
    let y0 = ((cy - ry).floor() as i32).max(0);
    let y1 = ((cy + ry).ceil() as i32).min(h - 1);
    let inv_rx2 = 1.0 / (1.0f64).max(rx * rx);
    let inv_ry2 = 1.0 / (1.0f64).max(ry * ry);
    for y in y0..=y1 {
        let dy = y as f64 - cy;
        let dy2 = dy * dy * inv_ry2;
        let row_off = (y as usize) * wu;
        for x in x0..=x1 {
            let dx = x as f64 - cx;
            if dx * dx * inv_rx2 + dy2 <= 1.0 {
                dot_mask[row_off + (x as usize)] = 0;
            }
        }
    }
}

fn erase_rect(
    dot_mask: &mut [u8],
    width: u32,
    height: u32,
    x0f: f64,
    y0f: f64,
    x1f: f64,
    y1f: f64,
) {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return;
    }
    let wu = width as usize;
    let x0 = (x0f.floor() as i32).max(0);
    let x1 = (x1f.ceil() as i32).min(w - 1);
    let y0 = (y0f.floor() as i32).max(0);
    let y1 = (y1f.ceil() as i32).min(h - 1);
    for y in y0..=y1 {
        let row_off = (y as usize) * wu;
        for x in x0..=x1 {
            dot_mask[row_off + (x as usize)] = 0;
        }
    }
}

fn erase_sloped_band(
    dot_mask: &mut [u8],
    width: u32,
    height: u32,
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
    half_thick: f64,
) {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return;
    }
    let wu = width as usize;
    let start_x = ((x0.min(x1) - 2.0).floor() as i32).max(0);
    let end_x = ((x0.max(x1) + 2.0).ceil() as i32).min(w - 1);
    let span_x = (1.0f64).max(x1 - x0);
    for x in start_x..=end_x {
        let t = ((x as f64 - x0) / span_x).clamp(0.0, 1.0);
        let cy = y0 + (y1 - y0) * t;
        let yt = ((cy - half_thick).floor() as i32).max(0);
        let yb = ((cy + half_thick).ceil() as i32).min(h - 1);
        let xu = x as usize;
        for y in yt..=yb {
            dot_mask[(y as usize) * wu + xu] = 0;
        }
    }
}

fn erase_ledger_line_at(
    dot_mask: &mut [u8],
    width: u32,
    height: u32,
    cx: f64,
    ly_float: f64,
    half_span: f64,
    max_run: i32,
) {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return;
    }
    let wu = width as usize;
    let x0 = ((cx - half_span).floor() as i32).max(0);
    let x1 = ((cx + half_span).ceil() as i32).min(w - 1);
    for x in x0..=x1 {
        let xu = x as usize;
        let mut local_y = js_round(ly_float) as i32;
        if local_y < 0 || local_y >= h {
            continue;
        }
        if dot_mask[(local_y as usize) * wu + xu] == 0 {
            if local_y > 0 && dot_mask[((local_y - 1) as usize) * wu + xu] == 1 {
                local_y -= 1;
            } else if local_y + 1 < h && dot_mask[((local_y + 1) as usize) * wu + xu] == 1 {
                local_y += 1;
            } else {
                continue;
            }
        }
        let mut top = local_y;
        while top > 0
            && dot_mask[((top - 1) as usize) * wu + xu] == 1
            && local_y - top < max_run + 2
        {
            top -= 1;
        }
        let mut bottom = local_y;
        while bottom < h - 1
            && dot_mask[((bottom + 1) as usize) * wu + xu] == 1
            && bottom - local_y < max_run + 2
        {
            bottom += 1;
        }
        if bottom - top + 1 <= max_run {
            for yy in top..=bottom {
                dot_mask[(yy as usize) * wu + xu] = 0;
            }
        }
    }
}

fn is_collinear_thin_horizontal_stub(
    no_staff: &[u8],
    width: u32,
    height: u32,
    min_x: i32,
    max_x: i32,
    cy: f64,
    max_thick: i32,
) -> bool {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let ry = js_round(cy) as i32;
    if ry < 1 || ry >= h - 1 {
        return false;
    }

    let check_side = |start_x: i32, step_x: i32| -> bool {
        let mut thin_hits = 0usize;
        for k in 1..=6 {
            let x = start_x + step_x * k;
            if x < 0 || x >= w {
                break;
            }
            let xu = x as usize;
            let hit_y = if no_staff[(ry as usize) * wu + xu] == 1 {
                ry
            } else if no_staff[((ry - 1) as usize) * wu + xu] == 1 {
                ry - 1
            } else if no_staff[((ry + 1) as usize) * wu + xu] == 1 {
                ry + 1
            } else {
                continue;
            };
            let mut top = hit_y;
            while top > 0
                && no_staff[((top - 1) as usize) * wu + xu] == 1
                && hit_y - top < max_thick + 2
            {
                top -= 1;
            }
            let mut bot = hit_y;
            while bot < h - 1
                && no_staff[((bot + 1) as usize) * wu + xu] == 1
                && bot - hit_y < max_thick + 2
            {
                bot += 1;
            }
            if bot - top + 1 <= max_thick {
                thin_hits += 1;
            }
        }
        thin_hits >= 4
    };

    check_side(min_x, -1) || check_side(max_x, 1)
}

pub fn detect_guided_step5_dots(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    noteheads: &[GuidedNotehead],
    barlines: &[GuidedBarline],
    beams: &[GuidedBeam],
    rests: &[GuidedRest],
) -> DotsResult {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;

    let no_staff = remove_staff_lines_for_guided_systems(bin, width, height, systems);
    let mut dot_mask = no_staff.clone();

    let sys_map: HashMap<&str, &GuidedStaffSystem> =
        systems.iter().map(|s| (s.id.as_str(), s)).collect();

    // Mask barlines
    for bar in barlines {
        let Some(&sys) = sys_map.get(bar.system_id.as_str()) else {
            continue;
        };
        let geom = get_system_geometry_at_x(sys, bar.x);
        let hw = (3.0f64).max(geom.line_gap * 0.24);
        erase_rect(
            &mut dot_mask,
            width,
            height,
            bar.x - hw,
            geom.top_y - geom.line_gap * 0.8,
            bar.x + hw,
            geom.bottom_y + geom.line_gap * 0.8,
        );
    }

    // Mask beams (including secondary beam layers)
    for bm in beams {
        let Some(&sys) = sys_map.get(bm.system_id.as_str()) else {
            continue;
        };
        let g = get_system_geometry_at_x(sys, (bm.start_x + bm.end_x) / 2.0).line_gap;
        let dir = match bm.stem_side {
            BeamSide::Up => 1.0,
            BeamSide::Down => -1.0,
        };
        let layers = bm.beam_level.max(1);
        let step = g * if layers >= 3 { 0.42 } else { 0.48 };
        for i in 0..layers {
            let off = dir * step * (i as f64);
            erase_sloped_band(
                &mut dot_mask,
                width,
                height,
                bm.start_x,
                bm.start_y + off,
                bm.end_x,
                bm.end_y + off,
                (3.0f64).max(g * 0.34),
            );
        }
    }

    // Mask noteheads, stems, and ledger lines
    for nh in noteheads {
        let Some(&sys) = sys_map.get(nh.system_id.as_str()) else {
            continue;
        };
        let geom = get_system_geometry_at_x(sys, nh.x);
        let g = geom.line_gap;
        let head_rx = (4.5f64).max(g * 0.56);
        let head_ry = (3.6f64).max(g * 0.45);
        erase_disc(&mut dot_mask, width, height, nh.x, nh.y, head_rx, head_ry);

        let stem_half_w = (2.0f64).max(g * 0.16);
        if matches!(nh.stem_direction, StemDirection::Up | StemDirection::Both) {
            let sx = nh.x + head_rx * 0.84;
            let len = if nh.stem_length > 0.0 {
                nh.stem_length
            } else {
                g * 3.0
            };
            erase_rect(
                &mut dot_mask,
                width,
                height,
                sx - stem_half_w,
                nh.y - len - g * 0.3,
                sx + stem_half_w,
                nh.y + g * 0.2,
            );
        }
        if matches!(nh.stem_direction, StemDirection::Down | StemDirection::Both) {
            let sx = nh.x - head_rx * 0.84;
            let len = if nh.stem_direction == StemDirection::Both {
                match nh.down_stem_length {
                    Some(dl) if dl > 0.0 => dl,
                    _ => g * 3.0,
                }
            } else if nh.stem_length > 0.0 {
                nh.stem_length
            } else {
                g * 3.0
            };
            erase_rect(
                &mut dot_mask,
                width,
                height,
                sx - stem_half_w,
                nh.y - g * 0.2,
                sx + stem_half_w,
                nh.y + len + g * 0.3,
            );
        }

        let thickness = if sys.line_thickness > 0.0 {
            sys.line_thickness
        } else {
            2.0
        };
        let ledger_max_run = (2i32).max((thickness * 2.25).ceil() as i32);
        if nh.staff_pos <= -2 {
            let mut lp = -2;
            while lp >= nh.staff_pos {
                let ly = staff_pos_to_y(sys, nh.x, lp);
                erase_ledger_line_at(&mut dot_mask, width, height, nh.x, ly, g * 1.65, ledger_max_run);
                lp -= 2;
            }
        }
        if nh.staff_pos >= 10 {
            let mut lp = 10;
            while lp <= nh.staff_pos {
                let ly = staff_pos_to_y(sys, nh.x, lp);
                erase_ledger_line_at(&mut dot_mask, width, height, nh.x, ly, g * 1.65, ledger_max_run);
                lp += 2;
            }
        }
    }

    // Mask rests
    for r in rests {
        let Some(&sys) = sys_map.get(r.system_id.as_str()) else {
            continue;
        };
        let geom = get_system_geometry_at_x(sys, r.x);
        let g = geom.line_gap;
        let r_half_h = match r.rest_type {
            NoteType::Whole | NoteType::Half => g * 0.65,
            NoteType::Eighth => g * 1.25,
            _ => g * 1.75,
        };
        erase_rect(
            &mut dot_mask,
            width,
            height,
            r.x - g * 0.55,
            r.y - r_half_h,
            r.x + g * 0.55,
            r.y + r_half_h,
        );
    }

    // Detect isolated round dot blobs per system using BFS connected components
    let mut visited = vec![0u8; wu * (height as usize)];
    let mut queue: VecDeque<(i32, i32)> = VecDeque::new();
    let mut dot_blobs_by_system: HashMap<String, Vec<DotBlob>> = HashMap::new();
    let mut next_blob_id = 1usize;

    for sys in systems {
        let mut blobs: Vec<DotBlob> = Vec::new();
        let avg_gap = get_system_geometry_at_x(sys, (sys.left_x + sys.right_x) / 2.0).line_gap;
        let x0 = (sys.left_x.floor() as i32).max(0);
        let x1 = (sys.right_x.ceil() as i32).min(w - 1);
        let top_bound = ((sys.left_top_y.min(sys.right_top_y) - avg_gap * 3.5).floor() as i32).max(0);
        let bot_bound =
            ((sys.left_bottom_y.max(sys.right_bottom_y) + avg_gap * 3.5).ceil() as i32).min(h - 1);
        let thickness = if sys.line_thickness > 0.0 {
            sys.line_thickness
        } else {
            2.0
        };
        let max_line_thick = (2i32).max((thickness * 2.15).ceil() as i32);

        for y in top_bound..=bot_bound {
            let row_off = (y as usize) * wu;
            for x in x0..=x1 {
                let idx = row_off + (x as usize);
                if dot_mask[idx] == 0 || visited[idx] == 1 {
                    continue;
                }

                visited[idx] = 1;
                queue.clear();
                queue.push_back((x, y));

                let mut min_x = x;
                let mut max_x = x;
                let mut min_y = y;
                let mut max_y = y;
                let mut sum_x = 0.0f64;
                let mut sum_y = 0.0f64;
                let mut area = 0usize;

                while let Some((cx_i, cy_i)) = queue.pop_front() {
                    area += 1;
                    sum_x += cx_i as f64;
                    sum_y += cy_i as f64;
                    if cx_i < min_x {
                        min_x = cx_i;
                    }
                    if cx_i > max_x {
                        max_x = cx_i;
                    }
                    if cy_i < min_y {
                        min_y = cy_i;
                    }
                    if cy_i > max_y {
                        max_y = cy_i;
                    }

                    if area > 400 {
                        continue;
                    }

                    for dy in -1..=1 {
                        let ny = cy_i + dy;
                        if ny < top_bound || ny > bot_bound {
                            continue;
                        }
                        let n_row = (ny as usize) * wu;
                        for dx in -1..=1 {
                            if dx == 0 && dy == 0 {
                                continue;
                            }
                            let nx = cx_i + dx;
                            if nx < x0 || nx > x1 {
                                continue;
                            }
                            let n_idx = n_row + (nx as usize);
                            if dot_mask[n_idx] == 1 && visited[n_idx] == 0 {
                                visited[n_idx] = 1;
                                queue.push_back((nx, ny));
                            }
                        }
                    }
                }

                let bw = (max_x - min_x + 1) as f64;
                let bh = (max_y - min_y + 1) as f64;
                let cx = sum_x / (area as f64);
                let cy = sum_y / (area as f64);
                let geom = get_system_geometry_at_x(sys, cx);
                let g = geom.line_gap;

                let min_dim = (2.0f64).max(g * 0.16);
                let max_dim = (6.0f64).max(g * 0.62);
                if bw < min_dim || bw > max_dim || bh < min_dim || bh > max_dim {
                    continue;
                }

                let aspect = bw / bh;
                if !(0.55..=1.75).contains(&aspect) {
                    continue;
                }

                let min_area = (4.0f64).max(js_round(g * g * 0.032)) as usize;
                let max_area = js_round(g * g * 0.30) as usize;
                if area < min_area || area > max_area {
                    continue;
                }

                let fill_ratio = (area as f64) / (bw * bh);
                if fill_ratio < 0.50 {
                    continue;
                }

                // Real augmentation dots always sit in spaces (odd staffPos), never centered on lines
                let staff_pos_float = (geom.lines[4] - cy) / (g / 2.0);
                let nearest_even = js_round(staff_pos_float / 2.0) * 2.0;
                if (staff_pos_float - nearest_even).abs() < 0.22 {
                    continue;
                }

                // Reject fragments continuing horizontally as a thin line (severed ledger line stubs)
                if is_collinear_thin_horizontal_stub(
                    &no_staff,
                    width,
                    height,
                    min_x,
                    max_x,
                    cy,
                    max_line_thick,
                ) {
                    continue;
                }

                blobs.push(DotBlob {
                    id: next_blob_id,
                    cx,
                    cy,
                    claimed: false,
                });
                next_blob_id += 1;
            }
        }

        dot_blobs_by_system.insert(sys.id.clone(), blobs);
    }

    // Assign dot blobs uniquely to noteheads
    let mut dots_by_note_id: HashMap<String, u8> = HashMap::new();
    let mut notes_by_system: HashMap<&str, Vec<&GuidedNotehead>> = HashMap::new();
    for nh in noteheads {
        notes_by_system
            .entry(nh.system_id.as_str())
            .or_default()
            .push(nh);
    }

    for sys in systems {
        let mut sys_notes: Vec<&GuidedNotehead> = notes_by_system
            .get(sys.id.as_str())
            .cloned()
            .unwrap_or_default();
        sys_notes.sort_by(|a, b| {
            if (a.x - b.x).abs() > 1.0 {
                a.x.total_cmp(&b.x)
            } else {
                b.staff_pos.cmp(&a.staff_pos)
            }
        });
        let Some(blobs) = dot_blobs_by_system.get_mut(&sys.id) else {
            continue;
        };

        for &nh in &sys_notes {
            let geom = get_system_geometry_at_x(sys, nh.x);
            let g = geom.line_gap;

            let mut dx_min = g * 0.65;
            let mut dx_max = g * 2.45;
            let mut has_note_above = false;
            for &other in &sys_notes {
                if other.id == nh.id {
                    continue;
                }
                let odx = other.x - nh.x;
                let ody = other.y - nh.y;
                if odx.abs() < g * 1.1 && ody < -g * 0.35 && ody > -g * 1.35 {
                    has_note_above = true;
                }
                if odx > g * 0.25 && odx < g * 1.15 && ody.abs() < g * 0.85 {
                    dx_min = dx_min.max(odx + g * 0.55);
                    dx_max = dx_max.max(odx + g * 2.2);
                }
            }

            let is_line_note = nh.staff_pos.abs() % 2 == 0;
            let target_candidates: Vec<i32> = if is_line_note {
                if has_note_above {
                    vec![nh.staff_pos - 1, nh.staff_pos + 1]
                } else {
                    vec![nh.staff_pos + 1, nh.staff_pos - 1]
                }
            } else {
                vec![nh.staff_pos]
            };

            let mut best_idx: Option<usize> = None;
            let mut best_score = f64::INFINITY;

            for (bi, blob) in blobs.iter().enumerate() {
                if blob.claimed {
                    continue;
                }
                let dx = blob.cx - nh.x;
                if dx < dx_min || dx > dx_max {
                    continue;
                }

                let blob_geom = get_system_geometry_at_x(sys, blob.cx);
                let bg = blob_geom.line_gap;
                let blob_staff_pos_float = (blob_geom.lines[4] - blob.cy) / (bg / 2.0);

                let mut min_pos_diff = f64::INFINITY;
                let mut pref_penalty = 0.0f64;
                for (ci, &target) in target_candidates.iter().enumerate() {
                    let d_pos = (blob_staff_pos_float - target as f64).abs();
                    if d_pos < min_pos_diff {
                        min_pos_diff = d_pos;
                        pref_penalty = if ci == 0 { 0.0 } else { 0.35 };
                    }
                }
                if min_pos_diff > 0.62 {
                    continue;
                }

                let blocked_by_later_note = sys_notes.iter().any(|&other| {
                    other.id != nh.id
                        && other.x > nh.x + g * 1.15
                        && other.x < blob.cx - g * 0.15
                        && (other.y - blob.cy).abs() < g * 0.8
                });
                if blocked_by_later_note {
                    continue;
                }

                let ideal_dx = if nh.stem_direction == StemDirection::Up {
                    g * 1.35
                } else {
                    g * 1.25
                };
                let score = (dx - ideal_dx).abs() / g + min_pos_diff * 1.4 + pref_penalty;
                if score < best_score {
                    best_score = score;
                    best_idx = Some(bi);
                }
            }

            let Some(bi) = best_idx else {
                dots_by_note_id.insert(nh.id.clone(), 0);
                continue;
            };

            blobs[bi].claimed = true;
            let best_cx = blobs[bi].cx;
            let best_cy = blobs[bi].cy;
            let mut dots: u8 = 1;

            let second_idx = blobs.iter().position(|cand| {
                if cand.claimed {
                    return false;
                }
                let sdx = cand.cx - best_cx;
                let sdy = (cand.cy - best_cy).abs();
                sdx >= g * 0.35 && sdx <= g * 1.05 && sdy <= g * 0.32
            });
            if let Some(si) = second_idx {
                blobs[si].claimed = true;
                dots = 2;
            }

            dots_by_note_id.insert(nh.id.clone(), dots);
        }
    }

    // Assign dot blobs uniquely to rests
    let mut dots_by_rest_id: HashMap<String, u8> = HashMap::new();
    for sys in systems {
        let sys_rests: Vec<&GuidedRest> =
            rests.iter().filter(|r| r.system_id == sys.id).collect();
        let Some(blobs) = dot_blobs_by_system.get_mut(&sys.id) else {
            continue;
        };

        for r in sys_rests {
            let geom = get_system_geometry_at_x(sys, r.x);
            let g = geom.line_gap;
            let dx_min = g * 0.6;
            let dx_max = g * 2.3;

            let mut best_idx: Option<usize> = None;
            let mut best_dist = f64::INFINITY;

            for (bi, blob) in blobs.iter().enumerate() {
                if blob.claimed {
                    continue;
                }
                let dx = blob.cx - r.x;
                if dx < dx_min || dx > dx_max {
                    continue;
                }
                let dy_self = (blob.cy - r.y).abs();
                let dy1 = (blob.cy - (geom.lines[1] + g * 0.5)).abs();
                let dy2 = (blob.cy - (geom.lines[2] + g * 0.5)).abs();
                let is_displaced = (r.y - geom.lines[2]).abs() > g * 0.65;
                let min_dy = if is_displaced {
                    dy_self
                } else {
                    dy_self.min(dy1).min(dy2)
                };
                if min_dy > g * 0.85 {
                    continue;
                }
                if min_dy < best_dist {
                    best_dist = min_dy;
                    best_idx = Some(bi);
                }
            }

            if let Some(bi) = best_idx {
                blobs[bi].claimed = true;
                let best_id = blobs[bi].id;
                let best_cx = blobs[bi].cx;
                let best_cy = blobs[bi].cy;
                let mut dots: u8 = 1;

                let second_idx = blobs.iter().position(|cand| {
                    if cand.claimed || cand.id == best_id {
                        return false;
                    }
                    let sdx = cand.cx - best_cx;
                    let sdy = (cand.cy - best_cy).abs();
                    sdx >= g * 0.35 && sdx <= g * 1.05 && sdy <= g * 0.32
                });
                if let Some(si) = second_idx {
                    blobs[si].claimed = true;
                    dots = 2;
                }
                dots_by_rest_id.insert(r.id.clone(), dots);
            }
        }
    }

    let updated_noteheads: Vec<GuidedNotehead> = noteheads
        .iter()
        .map(|nh| {
            let dots = dots_by_note_id.get(&nh.id).copied().unwrap_or(0);
            let note_type = derive_note_type(nh.fill, nh.stem_direction, nh.beam_level);
            let mut out = nh.clone();
            out.dots = dots;
            out.note_type = note_type;
            out.duration_beats = note_type_to_beats(note_type, dots);
            out
        })
        .collect();

    let updated_rests: Vec<GuidedRest> = rests
        .iter()
        .map(|r| {
            let dots = dots_by_rest_id.get(&r.id).copied().unwrap_or(r.dots);
            let mut out = r.clone();
            out.dots = dots;
            out.duration_beats = note_type_to_beats(r.rest_type, dots);
            out
        })
        .collect();

    DotsResult {
        noteheads: updated_noteheads,
        rests: updated_rests,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::staff_pos_to_pitch;
    use crate::types::{ClefType, LocalAccidental, NoteheadFill, VoiceAssignment};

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

    fn draw_dot(bin: &mut [u8], width: u32, cx: usize, cy: usize) {
        let wu = width as usize;
        for dy in -2i32..=2 {
            for dx in -2i32..=2 {
                if dx * dx + dy * dy <= 4 {
                    let y = (cy as i32 + dy) as usize;
                    let x = (cx as i32 + dx) as usize;
                    bin[y * wu + x] = 1;
                }
            }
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
            voice: Some(VoiceAssignment::Single(1)),
            voices: Some(vec![1]),
        }
    }

    #[test]
    fn assigns_single_and_double_dots_to_noteheads() {
        let width = 320u32;
        let height = 220u32;
        let sys = sample_system(width as f64);
        let mut bin = vec![0u8; (width * height) as usize];

        // Space notehead at staffPos=3 (y=110) with single dot at x=116, y=110
        draw_dot(&mut bin, width, 116, 110);
        // Space notehead at staffPos=3 (y=110) with double dot at x=216 and x=224, y=110
        draw_dot(&mut bin, width, 216, 110);
        draw_dot(&mut bin, width, 224, 110);

        let notes = vec![make_note("n1", 100.0, 110.0, 3), make_note("n2", 200.0, 110.0, 3)];
        let res = detect_guided_step5_dots(&bin, width, height, &[sys], &notes, &[], &[], &[]);
        assert_eq!(res.noteheads[0].dots, 1);
        assert_eq!(res.noteheads[0].duration_beats, 1.5);
        assert_eq!(res.noteheads[1].dots, 2);
        assert_eq!(res.noteheads[1].duration_beats, 1.75);
    }

    #[test]
    fn rejects_collinear_thin_horizontal_stub_as_dot() {
        let width = 320u32;
        let height = 220u32;
        let wu = width as usize;
        let sys = sample_system(width as f64);
        let mut bin = vec![0u8; wu * height as usize];

        // Dot blob at x=116, y=110 (staffPos=3 space) with thin horizontal stub right beside it
        draw_dot(&mut bin, width, 116, 110);
        for x in 119..=126 {
            bin[110 * wu + x] = 1;
            bin[111 * wu + x] = 1;
        }
        //Wait: make sure the stub is separated by 1px so BFS isolates the dot blob,
        // while is_collinear_thin_horizontal_stub still sees it within k=1..=6.
        bin[110 * wu + 119] = 0;
        bin[111 * wu + 119] = 0;

        let notes = vec![make_note("n1", 100.0, 110.0, 3)];
        let res = detect_guided_step5_dots(&bin, width, height, &[sys], &notes, &[], &[], &[]);
        assert_eq!(res.noteheads[0].dots, 0);
    }

    #[test]
    fn assigns_augmentation_dot_to_rest() {
        let width = 320u32;
        let height = 220u32;
        let sys = sample_system(width as f64);
        let mut bin = vec![0u8; (width * height) as usize];

        // Rest centered at (140, 104); dot sits in space to the right at (156, 98)
        draw_dot(&mut bin, width, 156, 98);
        let rests = vec![GuidedRest {
            id: "r1".to_string(),
            system_id: "sys-1".to_string(),
            x: 140.0,
            y: 104.0,
            rest_type: NoteType::Quarter,
            dots: 0,
            duration_beats: 1.0,
            voice: Some(VoiceAssignment::Single(1)),
            voices: None,
        }];

        let res = detect_guided_step5_dots(&bin, width, height, &[sys], &[], &[], &[], &rests);
        assert_eq!(res.rests[0].dots, 1);
        assert_eq!(res.rests[0].duration_beats, 1.5);
    }
}
