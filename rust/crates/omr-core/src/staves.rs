use crate::geometry::get_system_geometry_at_x;
use crate::preprocess::js_round;
use crate::types::{GuidedStaffSystem, StaffGroupType};

pub fn detect_initial_staff_systems(bin: &[u8], width: u32, height: u32) -> Vec<GuidedStaffSystem> {
    let w = width as usize;
    let h = height as usize;
    if w == 0 || h == 0 || bin.len() < w * h {
        return Vec::new();
    }

    let mut row_counts = vec![0i32; h];
    let mut max_row_count = 1i32;
    for y in 0..h {
        let offset = y * w;
        let mut count = 0i32;
        for x in 0..w {
            count += bin[offset + x] as i32;
        }
        row_counts[y] = count;
        if count > max_row_count {
            max_row_count = count;
        }
    }

    let line_min_pixels = ((w as f64) * 0.24).max((max_row_count as f64) * 0.42);

    #[derive(Clone, Copy)]
    struct LinePeak {
        center: i32,
        thickness: usize,
    }

    let mut line_peaks: Vec<LinePeak> = Vec::new();
    let mut y = 0usize;
    while y < h {
        if (row_counts[y] as f64) >= line_min_pixels {
            let start = y;
            let mut weighted_sum = 0.0f64;
            let mut weight_total = 0.0f64;
            while y < h && (row_counts[y] as f64) >= line_min_pixels * 0.65 {
                let rc = row_counts[y] as f64;
                weighted_sum += (y as f64) * rc;
                weight_total += rc;
                y += 1;
            }
            let thickness = y - start;
            if thickness <= 9 {
                let center = js_round(weighted_sum / weight_total.max(1.0)) as i32;
                line_peaks.push(LinePeak { center, thickness });
            }
        } else {
            y += 1;
        }
    }

    let mut systems: Vec<GuidedStaffSystem> = Vec::new();
    let mut i = 0usize;
    while i + 4 < line_peaks.len() {
        let c = [
            line_peaks[i].center,
            line_peaks[i + 1].center,
            line_peaks[i + 2].center,
            line_peaks[i + 3].center,
            line_peaks[i + 4].center,
        ];
        let diffs = [
            (c[1] - c[0]) as f64,
            (c[2] - c[1]) as f64,
            (c[3] - c[2]) as f64,
            (c[4] - c[3]) as f64,
        ];
        let avg_gap = (diffs[0] + diffs[1] + diffs[2] + diffs[3]) / 4.0;
        let valid_gap = (5.0..=45.0).contains(&avg_gap);
        let tol_diff = (2.5f64).max(avg_gap * 0.25);
        let uniform = diffs.iter().all(|d| (*d - avg_gap).abs() <= tol_diff);

        if valid_gap && uniform {
            let avg_thick = (line_peaks[i].thickness
                + line_peaks[i + 1].thickness
                + line_peaks[i + 2].thickness
                + line_peaks[i + 3].thickness
                + line_peaks[i + 4].thickness) as f64
                / 5.0;

            let tol_y: i32 = if avg_gap >= 7.0 { 2 } else { 1 };
            let mut line_hits = vec![0u8; w];
            for x in 0..w {
                let mut hits = 0u8;
                for &ly in &c {
                    for dy in -tol_y..=tol_y {
                        let yy = ly + dy;
                        if yy >= 0 && yy < h as i32 && bin[(yy as usize) * w + x] == 1 {
                            hits += 1;
                            break;
                        }
                    }
                }
                line_hits[x] = hits;
            }

            let mut raw_left_x = w - 1;
            let mut right_x = 0usize;
            for x in 0..w {
                if line_hits[x] >= 3 {
                    if x < raw_left_x {
                        raw_left_x = x;
                    }
                    if x > right_x {
                        right_x = x;
                    }
                }
            }

            // Anchor leftX where the continuous 5-line staff actually begins so detached
            // left brackets `[`, curly piano braces `{`, and instrument names are excluded.
            let sustain_win = (js_round(avg_gap * 2.2) as usize).clamp(16, 48);
            let mut left_x = raw_left_x;
            if right_x > raw_left_x && right_x - raw_left_x > sustain_win * 2 {
                let mut core_start: Option<usize> = None;
                let min_strong = ((sustain_win as f64) * 0.85).ceil() as usize;
                for x in raw_left_x..=(right_x - sustain_win) {
                    if line_hits[x] < 4 {
                        continue;
                    }
                    let mut strong_cols = 0usize;
                    let mut gap_run = 0usize;
                    let mut max_gap_run = 0usize;
                    for k in 0..sustain_win {
                        let h_cnt = line_hits[x + k];
                        if h_cnt >= 4 {
                            strong_cols += 1;
                        }
                        if h_cnt <= 2 {
                            gap_run += 1;
                            if gap_run > max_gap_run {
                                max_gap_run = gap_run;
                            }
                        } else {
                            gap_run = 0;
                        }
                    }
                    if strong_cols >= min_strong && max_gap_run <= 1 {
                        core_start = Some(x);
                        break;
                    }
                }
                if let Some(cs) = core_start {
                    let mut lx = cs;
                    let max_back = (js_round(avg_thick * 2.0 + 4.0) as usize).max(4);
                    while lx > raw_left_x && cs - lx < max_back && line_hits[lx - 1] >= 3 {
                        lx -= 1;
                    }
                    left_x = lx;
                }
            }

            if right_x > left_x && ((right_x - left_x) as f64) > (w as f64) * 0.2 {
                let sys_num = systems.len() + 1;
                systems.push(GuidedStaffSystem {
                    id: format!("sys-{sys_num}"),
                    left_x: left_x as f64,
                    right_x: right_x as f64,
                    left_top_y: c[0] as f64,
                    left_bottom_y: c[4] as f64,
                    right_top_y: c[0] as f64,
                    right_bottom_y: c[4] as f64,
                    line_thickness: avg_thick.max(1.0),
                    accolade_index: None,
                    track_index: None,
                    part_name: None,
                    part_abbreviation: None,
                    transpose: None,
                    midi_program: None,
                    staff_group_type: None,
                    grand_staff_group_id: None,
                    voice_count: None,
                    chords_enabled: None,
                    lyrics_enabled: None,
                });
            }
            i += 5;
        } else {
            i += 1;
        }
    }

    detect_system_accolades(bin, width, height, systems)
}

pub fn detect_system_accolades(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: Vec<GuidedStaffSystem>,
) -> Vec<GuidedStaffSystem> {
    if systems.is_empty() {
        return systems;
    }
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;

    let mut sorted = systems;
    sorted.sort_by(|a, b| a.left_top_y.total_cmp(&b.left_top_y));

    let has_column_ink = |x_center: i32, y: i32, half_tol: i32| -> bool {
        if y < 0 || y >= h {
            return false;
        }
        let row_off = (y as usize) * wu;
        for dx in -half_tol..=half_tol {
            let xx = x_center + dx;
            if xx >= 0 && xx < w && bin[row_off + xx as usize] == 1 {
                return true;
            }
        }
        false
    };

    let has_vertical_span_coverage =
        |x_min: f64, x_max: f64, y_start: f64, y_end: f64, min_coverage: f64| -> f64 {
            let ys = (js_round(y_start) as i32).max(0);
            let ye = (js_round(y_end) as i32).min(h - 1);
            let total = ye - ys + 1;
            if total < 6 {
                return 0.0;
            }
            let mut best_ratio = 0.0f64;
            let xs = (x_min.floor() as i32).max(0);
            let xe = (x_max.ceil() as i32).min(w - 1);
            for x in xs..=xe {
                let mut hits = 0i32;
                for y in ys..=ye {
                    if has_column_ink(x, y, 1) {
                        hits += 1;
                    }
                }
                let ratio = (hits as f64) / (total as f64);
                if ratio > best_ratio {
                    best_ratio = ratio;
                }
                if best_ratio >= min_coverage {
                    return best_ratio;
                }
            }
            best_ratio
        };

    let detect_grand_staff_brace_between =
        |prev: &GuidedStaffSystem, curr: &GuidedStaffSystem, avg_gap: f64| -> bool {
            let x_base = prev.left_x.min(curr.left_x);
            let search_right = ((x_base - (2.0f64).max(avg_gap * 0.2)).floor() as i32).max(0);
            let search_left = ((x_base - (24.0f64).max(avg_gap * 2.8)).floor() as i32).max(0);
            if search_right - search_left < 6 {
                return false;
            }

            let top_y = (js_round(prev.left_top_y) as i32).max(0);
            let bot_y = (js_round(curr.left_bottom_y) as i32).min(h - 1);
            let span = bot_y - top_y;
            if span < 30 {
                return false;
            }

            let leftmost_ink_in_band = |y0: f64, y1: f64| -> Option<i32> {
                let ys = (js_round(y0) as i32).max(top_y);
                let ye = (js_round(y1) as i32).min(bot_y);
                let mut min_x: Option<i32> = None;
                let sr = search_right.min(w - 1);
                for y in ys..=ye {
                    let row_off = (y as usize) * wu;
                    for x in search_left..=sr {
                        if bin[row_off + x as usize] == 1 {
                            if min_x.map_or(true, |mx| x < mx) {
                                min_x = Some(x);
                            }
                            break;
                        }
                    }
                }
                min_x
            };

            let mid_y = (prev.left_bottom_y + curr.left_top_y) / 2.0;
            let band_half = (4.0f64).max(avg_gap * 0.6);
            let top_q = leftmost_ink_in_band(
                (top_y as f64) + (span as f64) * 0.12,
                (top_y as f64) + (span as f64) * 0.32,
            );
            let bot_q = leftmost_ink_in_band(
                (bot_y as f64) - (span as f64) * 0.32,
                (bot_y as f64) - (span as f64) * 0.12,
            );
            let mid_x = leftmost_ink_in_band(mid_y - band_half, mid_y + band_half);

            let (Some(tq), Some(bq), Some(mx)) = (top_q, bot_q, mid_x) else {
                return false;
            };

            let top_bulge = (tq - mx) as f64;
            let bot_bulge = (bq - mx) as f64;
            let min_bulge = (3.0f64).max(avg_gap * 0.35);
            top_bulge >= min_bulge
                && bot_bulge >= min_bulge
                && ((tq - bq).abs() as f64) <= (6.0f64).max(avg_gap * 0.85)
        };

    let has_straight_outer_bracket_between =
        |prev: &GuidedStaffSystem, curr: &GuidedStaffSystem, avg_gap: f64| -> bool {
            let x_min_base = prev.left_x.min(curr.left_x);
            let search_right = ((x_min_base - (3.0f64).max(avg_gap * 0.25)).floor() as i32).max(0);
            let search_left = ((x_min_base - (28.0f64).max(avg_gap * 3.0)).floor() as i32).max(0);
            if search_right <= search_left {
                return false;
            }

            let p_top = (js_round(prev.left_top_y + 2.0) as i32).max(0);
            let p_bot = (js_round(prev.left_bottom_y - 2.0) as i32).min(h - 1);
            let g_top = (js_round(prev.left_bottom_y + 2.0) as i32).max(0);
            let g_bot = (js_round(curr.left_top_y - 2.0) as i32).min(h - 1);
            let c_top = (js_round(curr.left_top_y + 2.0) as i32).max(0);
            let c_bot = (js_round(curr.left_bottom_y - 2.0) as i32).min(h - 1);
            if p_bot - p_top < 6 || c_bot - c_top < 6 {
                return false;
            }

            let col_coverage = |x: i32, ys: i32, ye: i32| -> f64 {
                let len = ye - ys + 1;
                if len <= 0 {
                    return 1.0;
                }
                let mut hits = 0i32;
                for y in ys..=ye {
                    if has_column_ink(x, y, 0) {
                        hits += 1;
                    }
                }
                (hits as f64) / (len as f64)
            };

            let sr = search_right.min(w - 1);
            let spine_check_end = (w - 1).min((x_min_base.floor() as i32) - 1);
            for x in search_left..=sr {
                if col_coverage(x, g_top, g_bot) < 0.85 {
                    continue;
                }
                if col_coverage(x, p_top, p_bot) < 0.85 {
                    continue;
                }
                if col_coverage(x, c_top, c_bot) < 0.85 {
                    continue;
                }

                let mut separated_from_spine = false;
                for gx in (x + 1)..=spine_check_end {
                    if col_coverage(gx, g_top, g_bot) < 0.35 {
                        separated_from_spine = true;
                        break;
                    }
                }
                if !separated_from_spine {
                    continue;
                }

                return true;
            }

            false
        };

    let n = sorted.len();
    let mut connected = Vec::with_capacity(n.saturating_sub(1));
    let mut pair_is_brace = Vec::with_capacity(n.saturating_sub(1));
    let mut pair_is_bracket = Vec::with_capacity(n.saturating_sub(1));

    for k in 0..n.saturating_sub(1) {
        let prev = &sorted[k];
        let curr = &sorted[k + 1];
        let _geom_prev = get_system_geometry_at_x(prev, prev.left_x);
        let prev_gap = ((prev.left_bottom_y - prev.left_top_y) / 4.0).max(5.0);
        let curr_gap = ((curr.left_bottom_y - curr.left_top_y) / 4.0).max(5.0);
        let avg_gap = (prev_gap + curr_gap) / 2.0;
        let vertical_space = curr.left_top_y - prev.left_bottom_y;
        let left_diff = (prev.left_x - curr.left_x).abs();

        if vertical_space < 4.0
            || vertical_space > (420.0f64).max(avg_gap * 28.0)
            || left_diff > (48.0f64).max(avg_gap * 4.5)
        {
            connected.push(false);
            pair_is_brace.push(false);
            pair_is_bracket.push(false);
            continue;
        }

        let x_min_base = prev.left_x.min(curr.left_x);
        let x_max_base = prev.left_x.max(curr.left_x);
        let spine_ratio = has_vertical_span_coverage(
            x_min_base - (14.0f64).max(avg_gap * 1.4),
            x_max_base + (8.0f64).max(avg_gap * 0.65),
            prev.left_bottom_y + 2.0,
            curr.left_top_y - 2.0,
            0.82,
        );
        let is_brace = detect_grand_staff_brace_between(prev, curr, avg_gap);
        let is_bracket = !is_brace && has_straight_outer_bracket_between(prev, curr, avg_gap);
        let is_linked = spine_ratio >= 0.78 || is_bracket || is_brace;

        connected.push(is_linked);
        pair_is_brace.push(is_brace);
        pair_is_bracket.push(is_bracket);
    }

    let mut accolade_index = 1u32;
    let mut track_index = 1u32;
    let mut grand_staff_seq = 1u32;
    let mut result: Vec<GuidedStaffSystem> = Vec::with_capacity(n);

    for k in 0..n {
        let mut sys = sorted[k].clone();
        let linked_prev = k > 0 && connected[k - 1];

        if k > 0 && !linked_prev {
            accolade_index += 1;
            track_index = 1;
        } else if linked_prev {
            track_index += 1;
        }

        let brace_prev = k > 0 && pair_is_brace[k - 1];
        let brace_next = k + 1 < n && pair_is_brace[k];
        let bracket_prev = k > 0 && pair_is_bracket[k - 1];
        let bracket_next = k + 1 < n && pair_is_bracket[k];

        let mut grand_staff_group_id: Option<String> = None;
        if brace_prev {
            if let Some(prev_gid) = result[k - 1].grand_staff_group_id.clone() {
                grand_staff_group_id = Some(prev_gid);
            }
        }
        if grand_staff_group_id.is_none() && brace_next {
            grand_staff_group_id = Some(format!("gs-{accolade_index}-{grand_staff_seq}"));
            grand_staff_seq += 1;
        }

        sys.accolade_index = Some(accolade_index);
        sys.track_index = Some(track_index);
        sys.staff_group_type = Some(if grand_staff_group_id.is_some() {
            StaffGroupType::GrandStaff
        } else if bracket_prev || bracket_next {
            StaffGroupType::Bracket
        } else {
            StaffGroupType::Single
        });
        sys.grand_staff_group_id = grand_staff_group_id;
        result.push(sys);
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draw_staff(bin: &mut [u8], width: usize, x0: usize, x1: usize, top_y: usize, gap: usize) {
        for l in 0..5 {
            let y = top_y + l * gap;
            for dy in 0..2 {
                for x in x0..=x1 {
                    bin[(y + dy) * width + x] = 1;
                }
            }
        }
    }

    #[test]
    fn detects_single_and_grand_staff_systems() {
        let width = 800usize;
        let height = 400usize;
        let mut bin = vec![0u8; width * height];

        // Staff 1 & 2 grouped by spine + curly brace
        draw_staff(&mut bin, width, 80, 720, 80, 12); // y=80..128
        draw_staff(&mut bin, width, 80, 720, 200, 12); // y=200..248

        // Continuous system spine at x=80
        for y in 80..=248 {
            bin[y * width + 80] = 1;
        }
        // Curly brace bulging left between staves (6px bulge > min_bulge=4.2px)
        for y in 82..=246 {
            let mid = 164.0f64;
            let dist = ((y as f64) - mid).abs() / 82.0;
            let bx = js_round(58.0 + dist * 16.0) as usize;
            bin[y * width + bx] = 1;
            bin[y * width + bx + 1] = 1;
        }

        let systems = detect_initial_staff_systems(&bin, width as u32, height as u32);
        assert_eq!(systems.len(), 2);
        assert_eq!(systems[0].id, "sys-1");
        assert_eq!(systems[1].id, "sys-2");
        assert_eq!(systems[0].accolade_index, Some(1));
        assert_eq!(systems[1].accolade_index, Some(1));
        assert_eq!(systems[0].track_index, Some(1));
        assert_eq!(systems[1].track_index, Some(2));
        assert_eq!(systems[0].staff_group_type, Some(StaffGroupType::GrandStaff));
        assert_eq!(systems[1].staff_group_type, Some(StaffGroupType::GrandStaff));
        assert_eq!(
            systems[0].grand_staff_group_id,
            systems[1].grand_staff_group_id
        );
    }

    #[test]
    fn detects_bracket_accolade() {
        let width = 800usize;
        let height = 400usize;
        let mut bin = vec![0u8; width * height];

        draw_staff(&mut bin, width, 80, 720, 80, 12);
        draw_staff(&mut bin, width, 80, 720, 200, 12);

        // Straight outer bracket separated by whitespace from x=80
        for y in 80..=248 {
            bin[y * width + 68] = 1;
            bin[y * width + 69] = 1;
        }

        let systems = detect_initial_staff_systems(&bin, width as u32, height as u32);
        assert_eq!(systems.len(), 2);
        assert_eq!(systems[0].staff_group_type, Some(StaffGroupType::Bracket));
        assert_eq!(systems[1].staff_group_type, Some(StaffGroupType::Bracket));
        assert_eq!(systems[0].grand_staff_group_id, None);
    }
}
