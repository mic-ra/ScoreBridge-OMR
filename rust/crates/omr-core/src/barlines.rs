use crate::geometry::{
    count_region_ink, get_system_geometry_at_x, remove_staff_lines_for_guided_systems,
};
use crate::preprocess::js_round;
use crate::types::{BarlineKind, GuidedBarline, GuidedStaffSystem};

#[derive(Clone, Copy)]
enum RepeatSide {
    Left,
    Right,
}

#[derive(Clone, Copy)]
struct BarRunCandidate {
    sx: i32,
    ex: i32,
    center_x: i32,
    width: i32,
}

struct RepeatDotScore {
    valid: bool,
    relaxed_valid: bool,
    score: f64,
}

fn measure_band_ink_and_centroid_x(
    no_staff: &[u8],
    width: u32,
    height: u32,
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
) -> (usize, usize, f64, f64) {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let ix0 = (x0.floor() as i32).max(0);
    let ix1 = (x1.ceil() as i32).min(w - 1);
    let iy0 = (y0.floor() as i32).max(0);
    let iy1 = (y1.ceil() as i32).min(h - 1);
    let mut ink = 0usize;
    let mut total = 0usize;
    let mut sum_x = 0.0f64;
    for y in iy0..=iy1 {
        let off = (y as usize) * wu;
        for x in ix0..=ix1 {
            total += 1;
            if no_staff[off + x as usize] == 1 {
                ink += 1;
                sum_x += x as f64;
            }
        }
    }
    let ratio = if total > 0 {
        ink as f64 / total as f64
    } else {
        0.0
    };
    let centroid_x = if ink > 0 {
        sum_x / ink as f64
    } else {
        (ix0 + ix1) as f64 / 2.0
    };
    (ink, total, ratio, centroid_x)
}

fn score_repeat_dots(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    edge_x: f64,
    side: RepeatSide,
) -> RepeatDotScore {
    let geom = get_system_geometry_at_x(sys, edge_x);
    let g = geom.line_gap;
    let inner_pad = (1.5f64).max(g * 0.16);
    let outer_span = g * 1.15;
    let (x0, x1) = match side {
        RepeatSide::Right => (edge_x + inner_pad, edge_x + outer_span),
        RepeatSide::Left => (edge_x - outer_span, edge_x - inner_pad),
    };
    let (ink1, _, r1, cx1) = measure_band_ink_and_centroid_x(
        no_staff,
        width,
        height,
        x0,
        geom.lines[1] + g * 0.18,
        x1,
        geom.lines[2] - g * 0.18,
    );
    let (ink2, _, r2, cx2) = measure_band_ink_and_centroid_x(
        no_staff,
        width,
        height,
        x0,
        geom.lines[2] + g * 0.18,
        x1,
        geom.lines[3] - g * 0.18,
    );
    let outer_top = count_region_ink(
        no_staff,
        width,
        height,
        x0,
        geom.lines[0] + g * 0.18,
        x1,
        geom.lines[1] - g * 0.18,
    );
    let outer_bot = count_region_ink(
        no_staff,
        width,
        height,
        x0,
        geom.lines[3] + g * 0.18,
        x1,
        geom.lines[4] - g * 0.18,
    );
    let top_r = if outer_top.total > 0 {
        outer_top.ink as f64 / outer_top.total as f64
    } else {
        0.0
    };
    let bot_r = if outer_bot.total > 0 {
        outer_bot.ink as f64 / outer_bot.total as f64
    } else {
        0.0
    };
    let x_diff = if ink1 > 0 && ink2 > 0 {
        (cx1 - cx2).abs()
    } else {
        g
    };

    // Guard against multi-measure full-bar rests (vertical end-cap serif connected across
    // middle staff line 2 to a thick horizontal H-bar extending further into the measure).
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let bridge_pad = (2i32).max(js_round(g * 0.28) as i32);
    let mid_y0 = (js_round(geom.lines[2]) as i32 - bridge_pad).max(0);
    let mid_y1 = (js_round(geom.lines[2]) as i32 + bridge_pad).min(h - 1);
    let roi_x0 = (x0.floor() as i32).max(0);
    let roi_x1 = (x1.ceil() as i32).min(w - 1);
    let mut has_vertical_bridge = false;
    for x in roi_x0..=roi_x1 {
        let mut bridge_ink = 0usize;
        let mut bridge_total = 0usize;
        for y in mid_y0..=mid_y1 {
            bridge_total += 1;
            if no_staff[(y as usize) * wu + x as usize] == 1 {
                bridge_ink += 1;
            }
        }
        if bridge_total > 0 && (bridge_ink as f64) / (bridge_total as f64) >= 0.85 {
            has_vertical_bridge = true;
            break;
        }
    }

    let (cont_x0, cont_x1) = match side {
        RepeatSide::Right => (
            ((edge_x + g * 0.85).floor() as i32).max(0),
            ((edge_x + g * 2.1).ceil() as i32).min(w - 1),
        ),
        RepeatSide::Left => (
            ((edge_x - g * 2.1).floor() as i32).max(0),
            ((edge_x - g * 0.85).ceil() as i32).min(w - 1),
        ),
    };
    let bar_y0 = ((geom.lines[2] - g * 0.34).round() as i32).max(0);
    let bar_y1 = ((geom.lines[2] + g * 0.34).round() as i32).min(h - 1);
    let mut cont_cols = 0usize;
    let mut cont_bar_cols = 0usize;
    for x in cont_x0..=cont_x1 {
        cont_cols += 1;
        let mut hit = false;
        for y in bar_y0..=bar_y1 {
            if no_staff[(y as usize) * wu + x as usize] == 1 {
                hit = true;
                break;
            }
        }
        if hit {
            cont_bar_cols += 1;
        }
    }
    let has_horizontal_rest_bar =
        cont_cols >= 4 && (cont_bar_cols as f64) / (cont_cols as f64) >= 0.8 && top_r < 0.2 && bot_r < 0.2;
    let is_multi_measure_rest = has_vertical_bridge || has_horizontal_rest_bar;

    let valid = !is_multi_measure_rest
        && r1 >= 0.12
        && ink1 >= 4
        && r2 >= 0.12
        && ink2 >= 4
        && top_r < 0.28
        && bot_r < 0.28
        && x_diff <= g * 0.45;
    let relaxed_valid = !is_multi_measure_rest
        && r1 >= 0.08
        && ink1 >= 3
        && r2 >= 0.08
        && ink2 >= 3
        && top_r < 0.35
        && bot_r < 0.35
        && x_diff <= g * 0.55;
    let score = r1.min(r2) * 1.4
        + (r1 + r2) * 0.5
        - (top_r + bot_r) * 1.2
        - (0.5f64).min(x_diff / g.max(1.0));
    RepeatDotScore {
        valid,
        relaxed_valid,
        score,
    }
}

fn has_full_staff_span_on_no_staff(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    run: &BarRunCandidate,
) -> bool {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let geom = get_system_geometry_at_x(sys, run.center_x as f64);
    let g = geom.line_gap;
    let x0 = (run.sx - 1).max(0);
    let x1 = (run.ex + 1).min(w - 1);

    let row_has_ink = |y: i32| -> bool {
        if y < 0 || y >= h {
            return false;
        }
        let off = (y as usize) * wu;
        for x in x0..=x1 {
            if no_staff[off + x as usize] == 1 {
                return true;
            }
        }
        false
    };

    let mut min_space_ratio = 1.0f64;
    let mut sum_space_ratio = 0.0f64;
    let pad = (js_round(g * 0.14) as i32).max(1);

    for i in 0..4 {
        let y_a = (js_round(geom.lines[i] + (pad as f64)) as i32).max(0);
        let y_b = (js_round(geom.lines[i + 1] - (pad as f64)) as i32).min(h - 1);
        let mut rows = 0usize;
        let mut ink_rows = 0usize;
        for y in y_a..=y_b {
            rows += 1;
            if row_has_ink(y) {
                ink_rows += 1;
            }
        }
        let ratio = if rows > 0 {
            ink_rows as f64 / rows as f64
        } else {
            0.0
        };
        if ratio < min_space_ratio {
            min_space_ratio = ratio;
        }
        sum_space_ratio += ratio;
    }

    let anchor_span = (js_round(g * 0.55) as i32).max(3);
    let top_a = (js_round(geom.lines[0] + 1.0) as i32).max(0);
    let top_b = (js_round(geom.lines[0] + (anchor_span as f64)) as i32).min(h - 1);
    let mut top_rows = 0usize;
    let mut top_ink = 0usize;
    for y in top_a..=top_b {
        top_rows += 1;
        if row_has_ink(y) {
            top_ink += 1;
        }
    }
    let top_anchor_ratio = if top_rows > 0 {
        top_ink as f64 / top_rows as f64
    } else {
        0.0
    };

    let bot_a = (js_round(geom.lines[4] - (anchor_span as f64)) as i32).max(0);
    let bot_b = (js_round(geom.lines[4] - 1.0) as i32).min(h - 1);
    let mut bot_rows = 0usize;
    let mut bot_ink = 0usize;
    for y in bot_a..=bot_b {
        bot_rows += 1;
        if row_has_ink(y) {
            bot_ink += 1;
        }
    }
    let bot_anchor_ratio = if bot_rows > 0 {
        bot_ink as f64 / bot_rows as f64
    } else {
        0.0
    };

    min_space_ratio >= 0.56
        && sum_space_ratio / 4.0 >= 0.78
        && top_anchor_ratio >= 0.42
        && bot_anchor_ratio >= 0.42
}

fn has_attached_notehead_to_bar_run(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    run_idx: usize,
    all_runs: &[BarRunCandidate],
) -> bool {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let run = &all_runs[run_idx];
    let geom = get_system_geometry_at_x(sys, run.center_x as f64);
    let g = geom.line_gap;
    let rx = (3.0f64).max(g * 0.5);
    let ry = (2.4f64).max(g * 0.38);
    let rx_pad = (rx.ceil() as i32) + 2;
    let ry_pad = (ry.ceil() as i32) + 2;
    let y_scan0 = ((geom.top_y - g * 1.6).floor() as i32).max(ry_pad);
    let y_scan1 = ((geom.bottom_y + g * 1.6).ceil() as i32).min(h - ry_pad);
    let y_step: i32 = if g >= 18.0 { 2 } else { 1 };

    for side in [RepeatSide::Left, RepeatSide::Right] {
        let (bridge_x0, bridge_x1, cx_min, cx_max) = match side {
            RepeatSide::Left => (
                (run.sx - 2).max(0),
                (run.sx - 1).max(0),
                js_round((run.sx as f64) - rx * 1.55) as i32,
                js_round((run.sx as f64) - rx * 0.6) as i32,
            ),
            RepeatSide::Right => (
                (run.ex + 1).min(w - 1),
                (run.ex + 2).min(w - 1),
                js_round((run.ex as f64) + rx * 0.6) as i32,
                js_round((run.ex as f64) + rx * 1.55) as i32,
            ),
        };

        let x_lo = rx_pad.max(cx_min);
        let x_hi = (w - rx_pad).min(cx_max);

        for cx in x_lo..=x_hi {
            let hits_other_bar = all_runs
                .iter()
                .enumerate()
                .any(|(idx, other)| idx != run_idx && cx >= other.sx - 2 && cx <= other.ex + 2);
            if hits_other_bar {
                continue;
            }

            let mut cy = y_scan0;
            while cy <= y_scan1 {
                let cyf = cy as f64;
                let cxf = cx as f64;
                let bridge = count_region_ink(
                    no_staff,
                    width,
                    height,
                    bridge_x0 as f64,
                    cyf - ry * 0.65,
                    bridge_x1 as f64,
                    cyf + ry * 0.65,
                );
                let bridge_ratio = if bridge.total > 0 {
                    bridge.ink as f64 / bridge.total as f64
                } else {
                    0.0
                };
                if bridge_ratio < 0.42 {
                    cy += y_step;
                    continue;
                }

                let mut inner_ink = 0usize;
                let mut inner_total = 0usize;
                let mut ring_ink = 0usize;
                let mut ring_total = 0usize;
                let x_min = (cxf - rx).floor() as i32;
                let x_max = (cxf + rx).ceil() as i32;
                let y_min = (cyf - ry).floor() as i32;
                let y_max = (cyf + ry).ceil() as i32;

                for y in y_min..=y_max {
                    if y < 0 || y >= h {
                        continue;
                    }
                    let dy = ((y as f64) - cyf) / ry;
                    let off = (y as usize) * wu;
                    for x in x_min..=x_max {
                        if x < 0 || x >= w {
                            continue;
                        }
                        let dx = ((x as f64) - cxf) / rx;
                        let dist_sq = dx * dx + dy * dy;
                        if dist_sq <= 1.05 {
                            let val = no_staff[off + x as usize] as usize;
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

                if inner_total == 0 || ring_total == 0 {
                    cy += y_step;
                    continue;
                }
                let inner_ratio = inner_ink as f64 / inner_total as f64;
                let ring_ratio = ring_ink as f64 / ring_total as f64;
                let full_ratio =
                    (inner_ink + ring_ink) as f64 / (inner_total + ring_total) as f64;

                let above = count_region_ink(
                    no_staff,
                    width,
                    height,
                    cxf - rx * 0.42,
                    cyf - ry * 2.2,
                    cxf + rx * 0.42,
                    cyf - ry * 1.2,
                );
                let below = count_region_ink(
                    no_staff,
                    width,
                    height,
                    cxf - rx * 0.42,
                    cyf + ry * 1.2,
                    cxf + rx * 0.42,
                    cyf + ry * 2.2,
                );
                let above_r = if above.total > 0 {
                    above.ink as f64 / above.total as f64
                } else {
                    0.0
                };
                let below_r = if below.total > 0 {
                    below.ink as f64 / below.total as f64
                } else {
                    0.0
                };
                if above_r >= 0.58 && below_r >= 0.58 {
                    cy += y_step;
                    continue;
                }

                if inner_ratio >= 0.6 && full_ratio >= 0.52 {
                    return true;
                }

                if inner_ratio <= 0.36 && ring_ratio >= 0.34 {
                    let top_arc = count_region_ink(
                        no_staff,
                        width,
                        height,
                        cxf - rx * 0.6,
                        cyf - ry * 1.1,
                        cxf + rx * 0.6,
                        cyf - ry * 0.25,
                    );
                    let bot_arc = count_region_ink(
                        no_staff,
                        width,
                        height,
                        cxf - rx * 0.6,
                        cyf + ry * 0.25,
                        cxf + rx * 0.6,
                        cyf + ry * 1.1,
                    );
                    let top_r = if top_arc.total > 0 {
                        top_arc.ink as f64 / top_arc.total as f64
                    } else {
                        0.0
                    };
                    let bot_r = if bot_arc.total > 0 {
                        bot_arc.ink as f64 / bot_arc.total as f64
                    } else {
                        0.0
                    };
                    if top_r >= 0.16 && bot_r >= 0.16 {
                        return true;
                    }
                }

                cy += y_step;
            }
        }
    }

    false
}

fn has_attached_beam_to_bar_run(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    run_idx: usize,
    all_runs: &[BarRunCandidate],
) -> bool {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let run = &all_runs[run_idx];
    let geom = get_system_geometry_at_x(sys, run.center_x as f64);
    let g = geom.line_gap;
    let min_beam_h = (js_round(g * 0.28) as i32).max(3);
    let max_beam_h = (js_round(g * 1.05) as i32).max(min_beam_h + 2);
    let trace_cols = (js_round(g * 0.95) as i32).max(7);

    let zones: [(i32, i32); 2] = [
        (
            ((geom.top_y - g * 2.4).floor() as i32).max(0),
            ((geom.top_y + g * 1.0).ceil() as i32).min(h - 1),
        ),
        (
            ((geom.bottom_y - g * 1.0).floor() as i32).max(0),
            ((geom.bottom_y + g * 2.4).ceil() as i32).min(h - 1),
        ),
    ];

    for side in [RepeatSide::Left, RepeatSide::Right] {
        let dir: i32 = match side {
            RepeatSide::Left => -1,
            RepeatSide::Right => 1,
        };
        let start_x = match side {
            RepeatSide::Left => run.sx - 1,
            RepeatSide::Right => run.ex + 1,
        };
        if start_x < 0 || start_x >= w {
            continue;
        }

        let other_nearby = all_runs.iter().enumerate().any(|(idx, other)| {
            idx != run_idx
                && match side {
                    RepeatSide::Left => {
                        other.ex >= run.sx - trace_cols - 2 && other.ex < run.sx
                    }
                    RepeatSide::Right => {
                        other.sx <= run.ex + trace_cols + 2 && other.sx > run.ex
                    }
                }
        });
        if other_nearby {
            continue;
        }

        for &(z_top, z_bot) in &zones {
            let mut y = z_top;
            while y <= z_bot {
                if no_staff[(y as usize) * wu + start_x as usize] == 1 {
                    let r_top = y;
                    while y <= z_bot && no_staff[(y as usize) * wu + start_x as usize] == 1 {
                        y += 1;
                    }
                    let r_bot = y - 1;
                    let bh = r_bot - r_top + 1;
                    if bh >= min_beam_h && bh <= max_beam_h {
                        let mut cur_y_mid = (r_top + r_bot) as f64 / 2.0;
                        let mut matched_cols = 1;
                        let max_step_dy = (js_round(g * 0.25) as i32).max(2);

                        for step in 1..trace_cols {
                            let cx = start_x + dir * step;
                            if cx < 0 || cx >= w {
                                break;
                            }
                            let s0 = ((cur_y_mid
                                - (max_beam_h as f64) * 0.65
                                - (max_step_dy as f64))
                                .floor() as i32)
                                .max(0);
                            let s1 = ((cur_y_mid
                                + (max_beam_h as f64) * 0.65
                                + (max_step_dy as f64))
                                .ceil() as i32)
                                .min(h - 1);
                            let mut found_mid: Option<f64> = None;
                            let mut best_dist = f64::INFINITY;
                            let mut sy = s0;
                            while sy <= s1 {
                                if no_staff[(sy as usize) * wu + cx as usize] == 1 {
                                    let sr_top = sy;
                                    while sy <= s1
                                        && no_staff[(sy as usize) * wu + cx as usize] == 1
                                    {
                                        sy += 1;
                                    }
                                    let sr_bot = sy - 1;
                                    let sh = sr_bot - sr_top + 1;
                                    let s_mid = (sr_top + sr_bot) as f64 / 2.0;
                                    let d = (s_mid - cur_y_mid).abs();
                                    if sh >= min_beam_h - 1 && sh <= max_beam_h && d < best_dist {
                                        best_dist = d;
                                        found_mid = Some(s_mid);
                                    }
                                } else {
                                    sy += 1;
                                }
                            }
                            if let Some(mid) = found_mid {
                                cur_y_mid = mid;
                                matched_cols += 1;
                            } else {
                                break;
                            }
                        }

                        if matched_cols >= trace_cols {
                            return true;
                        }
                    }
                } else {
                    y += 1;
                }
            }
        }
    }

    false
}

pub fn detect_guided_step2_barlines(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
) -> Vec<GuidedBarline> {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 || bin.len() < (w as usize) * (h as usize) {
        return Vec::new();
    }
    let wu = width as usize;

    let no_staff = remove_staff_lines_for_guided_systems(bin, width, height, systems);
    let mut all_bars: Vec<GuidedBarline> = Vec::new();

    for sys in systems {
        let x_start = (js_round(sys.left_x) as i32).max(0);
        let x_end = (js_round(sys.right_x) as i32).min(w - 1);
        let mut candidate_runs: Vec<BarRunCandidate> = Vec::new();

        let mut col_hits: Vec<i32> = Vec::new();
        for x in x_start..=x_end {
            let geom = get_system_geometry_at_x(sys, x as f64);
            let y_top = (js_round(geom.top_y) as i32).max(0);
            let y_bot = (js_round(geom.bottom_y) as i32).min(h - 1);
            let staff_height = (y_bot - y_top).max(1) as f64;

            let mut ink = 0usize;
            let mut longest_run = 0usize;
            let mut current_run = 0usize;
            let mut gap = 0usize;
            for y in y_top..=y_bot {
                let row_off = (y as usize) * wu;
                let has_ink = bin[row_off + x as usize] == 1
                    || (x > 0 && bin[row_off + (x - 1) as usize] == 1)
                    || (x + 1 < w && bin[row_off + (x + 1) as usize] == 1);
                if has_ink {
                    ink += 1;
                    current_run += 1;
                    gap = 0;
                    if current_run > longest_run {
                        longest_run = current_run;
                    }
                } else {
                    gap += 1;
                    if gap <= 1 {
                        current_run += 1;
                    } else {
                        current_run = 0;
                    }
                }
            }

            if (ink as f64) / staff_height >= 0.85 && (longest_run as f64) >= staff_height * 0.84 {
                col_hits.push(x);
            }
        }

        let mut idx = 0usize;
        while idx < col_hits.len() {
            let sx = col_hits[idx];
            let mut ex = sx;
            while idx + 1 < col_hits.len() && col_hits[idx + 1] <= ex + 1 {
                idx += 1;
                ex = col_hits[idx];
            }
            let run_w = ex - sx + 1;
            let local_gap = get_system_geometry_at_x(sys, sx as f64).line_gap;
            if (run_w as f64) <= (12.0f64).max(local_gap * 1.15) {
                candidate_runs.push(BarRunCandidate {
                    sx,
                    ex,
                    center_x: js_round(((sx + ex) as f64) / 2.0) as i32,
                    width: run_w,
                });
            }
            idx += 1;
        }

        let raw_runs: Vec<BarRunCandidate> = candidate_runs
            .iter()
            .enumerate()
            .filter(|(run_idx, run)| {
                has_full_staff_span_on_no_staff(&no_staff, width, height, sys, run)
                    && !has_attached_notehead_to_bar_run(
                        &no_staff,
                        width,
                        height,
                        sys,
                        *run_idx,
                        &candidate_runs,
                    )
                    && !has_attached_beam_to_bar_run(
                        &no_staff,
                        width,
                        height,
                        sys,
                        *run_idx,
                        &candidate_runs,
                    )
            })
            .map(|(_, run)| *run)
            .collect();

        let mut r_idx = 0usize;
        while r_idx < raw_runs.len() {
            let first = raw_runs[r_idx];
            let local_gap = get_system_geometry_at_x(sys, first.center_x as f64).line_gap;
            let next = raw_runs.get(r_idx + 1).copied();
            let near_start = (first.center_x as f64) - sys.left_x < local_gap * 2.5;

            if let Some(nxt) = next {
                if ((nxt.center_x - first.center_x) as f64) <= (12.0f64).max(local_gap * 1.45) {
                    let mid_x = js_round(((first.center_x + nxt.center_x) as f64) / 2.0);
                    let right_dots = score_repeat_dots(
                        &no_staff,
                        width,
                        height,
                        sys,
                        (nxt.ex + 1) as f64,
                        RepeatSide::Right,
                    );
                    let left_dots = score_repeat_dots(
                        &no_staff,
                        width,
                        height,
                        sys,
                        (first.sx - 1) as f64,
                        RepeatSide::Left,
                    );
                    let thick_left = (first.width as f64) >= (nxt.width as f64) * 1.35;
                    let thick_right = (nxt.width as f64) >= (first.width as f64) * 1.35;
                    let kind = if left_dots.valid && right_dots.valid {
                        let start_score = right_dots.score
                            + if thick_left {
                                0.55
                            } else if thick_right {
                                -0.55
                            } else {
                                0.0
                            };
                        let end_score = left_dots.score
                            + if thick_right {
                                0.55
                            } else if thick_left {
                                -0.55
                            } else {
                                0.0
                            };
                        if start_score >= end_score {
                            BarlineKind::RepeatStart
                        } else {
                            BarlineKind::RepeatEnd
                        }
                    } else if left_dots.valid {
                        if thick_left && right_dots.relaxed_valid {
                            BarlineKind::RepeatStart
                        } else {
                            BarlineKind::RepeatEnd
                        }
                    } else if right_dots.valid {
                        if thick_right && left_dots.relaxed_valid {
                            BarlineKind::RepeatEnd
                        } else {
                            BarlineKind::RepeatStart
                        }
                    } else if (nxt.width as f64) >= (first.width as f64) * 1.65
                        || mid_x > sys.right_x - local_gap * 2.5
                    {
                        BarlineKind::Final
                    } else {
                        BarlineKind::Double
                    };
                    let id = format!("bar-{}-{}", sys.id, all_bars.len() + 1);
                    all_bars.push(GuidedBarline {
                        id,
                        system_id: sys.id.clone(),
                        x: mid_x,
                        kind,
                    });
                    r_idx += 2;
                    continue;
                }
            }

            let right_dots = score_repeat_dots(
                &no_staff,
                width,
                height,
                sys,
                (first.ex + 1) as f64,
                RepeatSide::Right,
            );
            let left_dots = score_repeat_dots(
                &no_staff,
                width,
                height,
                sys,
                (first.sx - 1) as f64,
                RepeatSide::Left,
            );
            let kind = if left_dots.valid && right_dots.valid {
                if right_dots.score >= left_dots.score {
                    BarlineKind::RepeatStart
                } else {
                    BarlineKind::RepeatEnd
                }
            } else if left_dots.valid {
                BarlineKind::RepeatEnd
            } else if right_dots.valid {
                BarlineKind::RepeatStart
            } else if (first.center_x as f64) > sys.right_x - local_gap * 1.5 && first.width >= 4 {
                BarlineKind::Final
            } else {
                BarlineKind::Single
            };

            if !near_start || kind == BarlineKind::RepeatStart {
                let id = format!("bar-{}-{}", sys.id, all_bars.len() + 1);
                all_bars.push(GuidedBarline {
                    id,
                    system_id: sys.id.clone(),
                    x: first.center_x as f64,
                    kind,
                });
            }
            r_idx += 1;
        }
    }

    all_bars
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::staves::detect_initial_staff_systems;

    fn draw_staff(bin: &mut [u8], width: usize, x0: usize, x1: usize, top_y: usize, gap: usize) {
        for l in 0..5 {
            let y = top_y + l * gap;
            for x in x0..=x1 {
                bin[y * width + x] = 1;
            }
        }
    }

    fn draw_vline(bin: &mut [u8], width: usize, x0: usize, x1: usize, y0: usize, y1: usize) {
        for y in y0..=y1 {
            for x in x0..=x1 {
                bin[y * width + x] = 1;
            }
        }
    }

    #[test]
    fn detects_single_repeat_and_final_barlines_while_ignoring_stems() {
        let width = 800usize;
        let height = 220usize;
        let mut bin = vec![0u8; width * height];
        draw_staff(&mut bin, width, 50, 750, 60, 12); // top=60, bot=108

        // Repeat start at x=120..123 + thin at 128 + dots at x=134..137
        draw_vline(&mut bin, width, 120, 123, 60, 108);
        draw_vline(&mut bin, width, 128, 129, 60, 108);
        draw_vline(&mut bin, width, 134, 137, 76, 80); // space 2 (4x5 = 20px / 108 >= 0.14)
        draw_vline(&mut bin, width, 134, 137, 88, 92); // space 3 (4x5 = 20px / 108 >= 0.14)

        // Quarter note stem spanning whole staff with filled head attached on left of x=260
        draw_vline(&mut bin, width, 260, 261, 60, 108);
        for y in 92..=100 {
            for x in 250..=259 {
                bin[y * width + x] = 1;
            }
        }

        // Single barline at x=420
        draw_vline(&mut bin, width, 420, 421, 60, 108);

        // Final barline at end: thin at 740, thick at 746..750
        draw_vline(&mut bin, width, 740, 741, 60, 108);
        draw_vline(&mut bin, width, 746, 750, 60, 108);

        let systems = detect_initial_staff_systems(&bin, width as u32, height as u32);
        assert_eq!(systems.len(), 1);

        let bars = detect_guided_step2_barlines(&bin, width as u32, height as u32, &systems);
        assert_eq!(bars.len(), 3);
        assert_eq!(bars[0].kind, BarlineKind::RepeatStart);
        assert_eq!(bars[1].kind, BarlineKind::Single);
        assert!((bars[1].x - 420.5).abs() <= 1.0);
        assert_eq!(bars[2].kind, BarlineKind::Final);
    }

    #[test]
    fn detects_repeat_end_even_with_stray_right_ink() {
        let width = 800usize;
        let height = 220usize;
        let mut bin = vec![0u8; width * height];
        draw_staff(&mut bin, width, 50, 750, 60, 12); // top=60, bot=108

        // Repeat end: dots left at 408..411, thin at 418..419, thick at 424..429
        draw_vline(&mut bin, width, 408, 411, 76, 80);
        draw_vline(&mut bin, width, 408, 411, 88, 92);
        draw_vline(&mut bin, width, 418, 419, 60, 108);
        draw_vline(&mut bin, width, 424, 429, 60, 108);

        // Stray smudges on right side of thick barline that previously flipped repeat-end -> repeat-start
        draw_vline(&mut bin, width, 434, 436, 76, 80);
        draw_vline(&mut bin, width, 434, 436, 88, 92);

        let systems = detect_initial_staff_systems(&bin, width as u32, height as u32);
        assert_eq!(systems.len(), 1);

        let bars = detect_guided_step2_barlines(&bin, width as u32, height as u32, &systems);
        assert_eq!(bars.len(), 1);
        assert_eq!(bars[0].kind, BarlineKind::RepeatEnd);
    }

    #[test]
    fn keeps_single_barlines_around_multi_measure_rest() {
        let width = 800usize;
        let height = 220usize;
        let mut bin = vec![0u8; width * height];
        draw_staff(&mut bin, width, 50, 750, 60, 12); // top=60, mid=84, bot=108

        // Left & right single barlines enclosing a multi-measure H-bar rest
        draw_vline(&mut bin, width, 240, 241, 60, 108);
        draw_vline(&mut bin, width, 250, 251, 72, 96); // left serif spanning lines 1..3
        draw_vline(&mut bin, width, 250, 400, 81, 87); // thick horizontal rest bar on line 2
        draw_vline(&mut bin, width, 399, 400, 72, 96); // right serif spanning lines 1..3
        draw_vline(&mut bin, width, 410, 411, 60, 108);

        let systems = detect_initial_staff_systems(&bin, width as u32, height as u32);
        assert_eq!(systems.len(), 1);

        let bars = detect_guided_step2_barlines(&bin, width as u32, height as u32, &systems);
        assert_eq!(bars.len(), 2);
        assert_eq!(bars[0].kind, BarlineKind::Single);
        assert_eq!(bars[1].kind, BarlineKind::Single);
    }
}
