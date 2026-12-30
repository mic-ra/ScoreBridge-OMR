use crate::error::OmrError;
use crate::geometry::{count_region_ink, note_type_to_beats, staff_pos_to_pitch, ComponentBox};
use crate::preprocess::{
    decode_image_buffer, estimate_and_correct_skew_bin, js_round, normalize_resolution_max_width,
    to_grayscale_and_adaptive_bin,
};
use crate::types::{
    ClassicalClefHint, ClassicalOmrMeasure, ClassicalOmrNote, ClassicalOmrOptions,
    ClassicalOmrResult, ClefType, LocalAccidental, NoteType, Pitch,
};

#[derive(Debug, Clone)]
struct StaffSystem {
    lines: [i32; 5],
    line_gap: f64,
    line_thickness: f64,
    left_x: i32,
    right_x: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CandKind {
    Filled,
    Hollow,
}

#[derive(Debug, Clone, Copy)]
struct NoteheadCandidate {
    cx: i32,
    cy: i32,
    kind: CandKind,
    score: f64,
}

#[derive(Debug, Clone)]
struct HeaderInfo {
    clef: ClefType,
    key_fifths: i8,
    time_beats: u8,
    time_beat_type: u8,
    content_start_x: i32,
}

#[derive(Debug, Clone, Copy)]
struct StemInfo {
    has_stem: bool,
    direction: Option<StemDir>,
    tip_y: i32,
    stem_x: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum StemDir {
    Up,
    Down,
}

fn detect_staff_systems(bin: &[u8], width: u32, height: u32) -> Vec<StaffSystem> {
    let w = width as usize;
    let h = height as usize;
    let mut row_counts = vec![0i32; h];
    let mut max_row_count = 1i32;
    for y in 0..h {
        let off = y * w;
        let mut count = 0i32;
        for x in 0..w {
            count += bin[off + x] as i32;
        }
        row_counts[y] = count;
        if count > max_row_count {
            max_row_count = count;
        }
    }

    let line_min_pixels = ((w as f64) * 0.25).max((max_row_count as f64) * 0.45);
    let mut line_peaks: Vec<(i32, usize)> = Vec::new();
    let mut y = 0usize;
    while y < h {
        if (row_counts[y] as f64) >= line_min_pixels {
            let start = y;
            let mut weighted_sum = 0.0_f64;
            let mut weight_total = 0.0_f64;
            while y < h && (row_counts[y] as f64) >= line_min_pixels * 0.65 {
                weighted_sum += (y as f64) * (row_counts[y] as f64);
                weight_total += row_counts[y] as f64;
                y += 1;
            }
            let thickness = y - start;
            if thickness <= 9 {
                line_peaks.push((js_round(weighted_sum / weight_total.max(1.0)) as i32, thickness));
            }
        } else {
            y += 1;
        }
    }

    let mut systems = Vec::new();
    let mut i = 0usize;
    while i + 4 < line_peaks.len() {
        let c = [
            line_peaks[i].0,
            line_peaks[i + 1].0,
            line_peaks[i + 2].0,
            line_peaks[i + 3].0,
            line_peaks[i + 4].0,
        ];
        let diffs = [c[1] - c[0], c[2] - c[1], c[3] - c[2], c[4] - c[3]];
        let avg_gap = (diffs[0] + diffs[1] + diffs[2] + diffs[3]) as f64 / 4.0;
        let valid_gap = (5.0..=45.0).contains(&avg_gap);
        let tol = (2.5_f64).max(avg_gap * 0.25);
        let uniform = diffs.iter().all(|&d| ((d as f64) - avg_gap).abs() <= tol);

        if valid_gap && uniform {
            let avg_thick = (line_peaks[i].1
                + line_peaks[i + 1].1
                + line_peaks[i + 2].1
                + line_peaks[i + 3].1
                + line_peaks[i + 4].1) as f64
                / 5.0;

            let mut left_x = (w as i32) - 1;
            let mut right_x = 0i32;
            for x in 0..w {
                let mut hits = 0usize;
                for &ly in &c {
                    for dy in -1..=1 {
                        let yy = ly + dy;
                        if yy >= 0 && (yy as usize) < h && bin[(yy as usize) * w + x] == 1 {
                            hits += 1;
                            break;
                        }
                    }
                }
                if hits >= 3 {
                    let xi = x as i32;
                    if xi < left_x {
                        left_x = xi;
                    }
                    if xi > right_x {
                        right_x = xi;
                    }
                }
            }

            if ((right_x - left_x) as f64) > (w as f64) * 0.22 {
                systems.push(StaffSystem {
                    lines: c,
                    line_gap: avg_gap,
                    line_thickness: avg_thick.max(1.0),
                    left_x,
                    right_x,
                });
            }
            i += 5;
        } else {
            i += 1;
        }
    }

    systems
}

fn remove_staff_lines(bin: &[u8], width: u32, height: u32, systems: &[StaffSystem]) -> Vec<u8> {
    let w = width as usize;
    let h = height as usize;
    let mut cleaned = bin.to_vec();

    for sys in systems {
        let max_run = ((sys.line_thickness * 2.15).ceil() as usize).max(2);
        let x0 = sys.left_x.max(0) as usize;
        let x1 = sys.right_x.min((w as i32) - 1).max(0) as usize;
        for &ly in &sys.lines {
            for x in x0..=x1 {
                let mut local_y = ly;
                if local_y < 0 || (local_y as usize) >= h {
                    continue;
                }
                if cleaned[(local_y as usize) * w + x] == 0 {
                    if local_y > 0 && cleaned[((local_y - 1) as usize) * w + x] == 1 {
                        local_y -= 1;
                    } else if ((local_y + 1) as usize) < h
                        && cleaned[((local_y + 1) as usize) * w + x] == 1
                    {
                        local_y += 1;
                    } else {
                        continue;
                    }
                }

                let lyu = local_y as usize;
                let mut top = lyu;
                while top > 0 && cleaned[(top - 1) * w + x] == 1 && lyu - top < max_run + 2 {
                    top -= 1;
                }
                let mut bottom = lyu;
                while bottom + 1 < h
                    && cleaned[(bottom + 1) * w + x] == 1
                    && bottom - lyu < max_run + 2
                {
                    bottom += 1;
                }

                if bottom - top + 1 <= max_run {
                    for yy in top..=bottom {
                        cleaned[yy * w + x] = 0;
                    }
                }
            }
        }
    }

    cleaned
}

fn detect_barlines(bin: &[u8], width: u32, sys: &StaffSystem) -> Vec<i32> {
    let w = width as usize;
    let y_top = sys.lines[0].max(0) as usize;
    let y_bot = sys.lines[4].max(y_top as i32) as usize;
    let staff_height = ((y_bot - y_top) as f64).max(1.0);
    let mut candidates = Vec::new();
    let start_scan_x = sys.left_x.max(0);
    let end_scan_x = sys.right_x.min((w as i32) - 1);

    for x in start_scan_x..=end_scan_x {
        let xu = x as usize;
        let mut ink = 0usize;
        let mut longest_run = 0usize;
        let mut current_run = 0usize;
        let mut gap = 0usize;
        for y in y_top..=y_bot {
            let row = y * w;
            let has_ink = bin[row + xu] == 1
                || (xu > 0 && bin[row + xu - 1] == 1)
                || (xu + 1 < w && bin[row + xu + 1] == 1);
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
        if (ink as f64) / staff_height >= 0.86 && (longest_run as f64) >= staff_height * 0.85 {
            candidates.push(x);
        }
    }

    let mut barlines = Vec::new();
    let mut idx = 0usize;
    while idx < candidates.len() {
        let start_x = candidates[idx];
        let mut end_x = start_x;
        while idx + 1 < candidates.len() && candidates[idx + 1] <= end_x + 2 {
            idx += 1;
            end_x = candidates[idx];
        }
        if ((end_x - start_x + 1) as f64) <= (6.0_f64).max(sys.line_gap * 0.55) {
            barlines.push(js_round(((start_x + end_x) as f64) / 2.0) as i32);
        }
        idx += 1;
    }

    let mut merged: Vec<i32> = Vec::new();
    for bx in barlines {
        if merged
            .last()
            .map_or(true, |&prev| ((bx - prev) as f64) >= sys.line_gap * 2.5)
        {
            merged.push(bx);
        }
    }
    merged
}

fn find_header_clusters(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &StaffSystem,
    max_search_x: i32,
) -> Vec<ComponentBox> {
    let w = width as usize;
    let h = height as i32;
    let y0 = ((sys.lines[0] as f64 - sys.line_gap * 1.5).floor() as i32).max(0);
    let y1 = ((sys.lines[4] as f64 + sys.line_gap * 1.5).ceil() as i32).min(h - 1);
    let x_start = ((width as i32) - 1).min(sys.left_x + 3).max(0);
    let x_end = max_search_x.min(js_round(sys.left_x as f64 + sys.line_gap * 16.0) as i32);

    let mut clusters = Vec::new();
    let mut x = x_start;
    while x < x_end {
        let mut col_ink = 0usize;
        let mut min_y = y1;
        let mut max_y = y0;
        let xu = x as usize;
        for y in y0..=y1 {
            if no_staff[(y as usize) * w + xu] == 1 {
                col_ink += 1;
                if y < min_y {
                    min_y = y;
                }
                if y > max_y {
                    max_y = y;
                }
            }
        }

        if col_ink >= 2 {
            let c_min_x = x;
            let mut c_max_x = x;
            let mut c_min_y = min_y;
            let mut c_max_y = max_y;
            let mut area = col_ink;
            let mut gap = 0usize;
            x += 1;

            while x < x_end && gap <= 2 {
                let mut ink = 0usize;
                let mut l_min_y = y1;
                let mut l_max_y = y0;
                let lxu = x as usize;
                for y in y0..=y1 {
                    if no_staff[(y as usize) * w + lxu] == 1 {
                        ink += 1;
                        if y < l_min_y {
                            l_min_y = y;
                        }
                        if y > l_max_y {
                            l_max_y = y;
                        }
                    }
                }
                if ink >= 1 {
                    c_max_x = x;
                    if l_min_y < c_min_y {
                        c_min_y = l_min_y;
                    }
                    if l_max_y > c_max_y {
                        c_max_y = l_max_y;
                    }
                    area += ink;
                    gap = 0;
                } else {
                    gap += 1;
                }
                x += 1;
            }

            if area >= 12 && c_max_x - c_min_x >= 2 {
                clusters.push(ComponentBox {
                    min_x: c_min_x,
                    max_x: c_max_x,
                    min_y: c_min_y,
                    max_y: c_max_y,
                    area,
                });
            }
        } else {
            x += 1;
        }
    }
    clusters
}

fn analyze_staff_header(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &StaffSystem,
    first_bar_x: i32,
    is_first_system: bool,
    clef_hint: ClassicalClefHint,
) -> HeaderInfo {
    let clusters = find_header_clusters(no_staff, width, height, sys, first_bar_x);
    let mut clef = match clef_hint {
        ClassicalClefHint::Bass => ClefType::Bass,
        _ => ClefType::Treble,
    };
    let mut key_fifths = 0i8;
    let mut time_beats = 4u8;
    let time_beat_type = 4u8;
    let mut header_end_x = js_round(sys.left_x as f64 + sys.line_gap * 4.2) as i32;

    if clusters.is_empty() {
        return HeaderInfo {
            clef,
            key_fifths,
            time_beats,
            time_beat_type,
            content_start_x: header_end_x,
        };
    }

    let clef_box = clusters[0];
    if (clef_box.min_x as f64) > (sys.left_x as f64) + sys.line_gap * 4.2 {
        return HeaderInfo {
            clef,
            key_fifths: 0,
            time_beats: 4,
            time_beat_type: 4,
            content_start_x: sys.left_x + 4,
        };
    }

    header_end_x = clef_box.max_x + 2;
    if clef_hint == ClassicalClefHint::Auto {
        let sits_upper_only = (clef_box.min_y as f64) >= (sys.lines[0] as f64) - sys.line_gap * 0.3
            && (clef_box.max_y as f64) <= (sys.lines[3] as f64) + sys.line_gap * 0.45;
        clef = if sits_upper_only {
            ClefType::Bass
        } else {
            ClefType::Treble
        };
    }

    let remaining = &clusters[1..];
    let mut time_cluster_idx: Option<usize> = None;

    if is_first_system {
        for (i, c) in remaining.iter().take(8).enumerate() {
            let cw = (c.max_x - c.min_x) as f64;
            let ch = (c.max_y - c.min_y) as f64;
            let mid_band = count_region_ink(
                no_staff,
                width,
                height,
                c.min_x as f64,
                (sys.lines[2] - 2) as f64,
                c.max_x as f64,
                (sys.lines[2] + 2) as f64,
            );
            let top_band = count_region_ink(
                no_staff,
                width,
                height,
                c.min_x as f64,
                sys.lines[0] as f64,
                c.max_x as f64,
                (sys.lines[2] - 2) as f64,
            );
            let bot_band = count_region_ink(
                no_staff,
                width,
                height,
                c.min_x as f64,
                (sys.lines[2] + 2) as f64,
                c.max_x as f64,
                sys.lines[4] as f64,
            );
            let mid_ratio = if mid_band.total > 0 {
                (mid_band.ink as f64) / (mid_band.total as f64)
            } else {
                1.0
            };
            let top_ratio = if top_band.total > 0 {
                (top_band.ink as f64) / (top_band.total as f64)
            } else {
                0.0
            };
            let bot_ratio = if bot_band.total > 0 {
                (bot_band.ink as f64) / (bot_band.total as f64)
            } else {
                0.0
            };

            if ch >= sys.line_gap * 2.8
                && ch <= sys.line_gap * 4.6
                && cw >= sys.line_gap * 0.65
                && cw <= sys.line_gap * 2.6
                && top_ratio > 0.14
                && bot_ratio > 0.14
                && mid_ratio < top_ratio.min(bot_ratio) * 0.65
            {
                time_cluster_idx = Some(i);
                header_end_x = c.max_x + js_round(sys.line_gap * 0.45) as i32;

                let mid_x = ((c.min_x + c.max_x) as f64) / 2.0;
                let left_half = count_region_ink(
                    no_staff,
                    width,
                    height,
                    c.min_x as f64,
                    sys.lines[0] as f64,
                    mid_x,
                    (sys.lines[2] - 1) as f64,
                );
                let right_half = count_region_ink(
                    no_staff,
                    width,
                    height,
                    mid_x,
                    sys.lines[0] as f64,
                    c.max_x as f64,
                    (sys.lines[2] - 1) as f64,
                );
                let l_ratio = if left_half.total > 0 {
                    (left_half.ink as f64) / (left_half.total as f64)
                } else {
                    0.0
                };
                let r_ratio = if right_half.total > 0 {
                    (right_half.ink as f64) / (right_half.total as f64)
                } else {
                    0.0
                };
                time_beats = if r_ratio > l_ratio * 1.32 { 3 } else { 4 };
                break;
            }
        }
    }

    let key_search_end = time_cluster_idx.unwrap_or_else(|| remaining.len().min(4));
    let mut sharp_count = 0i8;
    let mut flat_count = 0i8;
    for c in remaining.iter().take(key_search_end) {
        let cw = (c.max_x - c.min_x) as f64;
        let ch = (c.max_y - c.min_y) as f64;
        if cw >= sys.line_gap * 0.35
            && cw <= sys.line_gap * 1.4
            && ch >= sys.line_gap * 1.0
            && ch <= sys.line_gap * 2.9
            && (c.min_x as f64) < (sys.left_x as f64) + sys.line_gap * 8.5
        {
            if time_cluster_idx.is_none() && ch > sys.line_gap * 2.7 {
                break;
            }
            let mid_y = ((c.min_y + c.max_y) as f64) / 2.0;
            let upper = count_region_ink(
                no_staff,
                width,
                height,
                c.min_x as f64,
                c.min_y as f64,
                c.max_x as f64,
                mid_y,
            );
            let lower = count_region_ink(
                no_staff,
                width,
                height,
                c.min_x as f64,
                mid_y,
                c.max_x as f64,
                c.max_y as f64,
            );
            let u_r = if upper.total > 0 {
                (upper.ink as f64) / (upper.total as f64)
            } else {
                0.0
            };
            let l_r = if lower.total > 0 {
                (lower.ink as f64) / (lower.total as f64)
            } else {
                0.0
            };
            if l_r > u_r * 1.45 {
                flat_count += 1;
            } else {
                sharp_count += 1;
            }
            header_end_x = header_end_x.max(c.max_x + js_round(sys.line_gap * 0.35) as i32);
        } else {
            break;
        }
    }

    if sharp_count > 0 && flat_count == 0 {
        key_fifths = sharp_count.min(7);
    } else if flat_count > 0 && sharp_count == 0 {
        key_fifths = -flat_count.min(7);
    }

    HeaderInfo {
        clef,
        key_fifths,
        time_beats,
        time_beat_type,
        content_start_x: first_bar_x.min(header_end_x),
    }
}

fn detect_noteheads_in_measure(
    no_staff: &[u8],
    orig_bin: &[u8],
    width: u32,
    height: u32,
    sys: &StaffSystem,
    m_start_x: i32,
    m_end_x: i32,
) -> Vec<NoteheadCandidate> {
    let w = width as usize;
    let h = height as i32;
    let rx = (3.2_f64).max(sys.line_gap * 0.52);
    let ry = (2.5_f64).max(sys.line_gap * 0.39);
    let y_search_top = ((ry.ceil() as i32) + 2)
        .max((sys.lines[0] as f64 - sys.line_gap * 2.4).floor() as i32);
    let y_search_bot = (h - (ry.ceil() as i32) - 2)
        .min((sys.lines[4] as f64 + sys.line_gap * 2.4).ceil() as i32);
    let x_start = ((rx.ceil() as i32) + 2).max(m_start_x + 3);
    let x_end = ((width as i32) - (rx.ceil() as i32) - 2).min(m_end_x - 4);

    let mut raw_candidates = Vec::new();
    let step = if sys.line_gap >= 18.0 { 2 } else { 1 };

    let mut cy = y_search_top;
    while cy <= y_search_bot {
        let mut cx = x_start;
        while cx <= x_end {
            let mut inner_ink = 0usize;
            let mut inner_total = 0usize;
            let mut ring_ink = 0usize;
            let mut ring_total = 0usize;

            let x_min = (cx as f64 - rx).floor() as i32;
            let x_max = (cx as f64 + rx).ceil() as i32;
            let y_min = (cy as f64 - ry).floor() as i32;
            let y_max = (cy as f64 + ry).ceil() as i32;

            for y in y_min..=y_max {
                let dy = ((y - cy) as f64) / ry;
                let off = (y as usize) * w;
                for x in x_min..=x_max {
                    let dx = ((x - cx) as f64) / rx;
                    let dist_sq = dx * dx + dy * dy;
                    if dist_sq <= 1.05 {
                        let val = no_staff[off + (x as usize)] as usize;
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
                    no_staff,
                    width,
                    height,
                    cx as f64 - rx * 0.85,
                    (cy - 1) as f64,
                    cx as f64 + rx * 0.85,
                    (cy + 1) as f64,
                );
                let horiz_fill = if horiz_mid.total > 0 {
                    (horiz_mid.ink as f64) / (horiz_mid.total as f64)
                } else {
                    0.0
                };

                if inner_ratio >= 0.68 && full_ratio >= 0.6 && horiz_fill >= 0.48 {
                    let above = count_region_ink(
                        orig_bin,
                        width,
                        height,
                        cx as f64 - rx * 0.4,
                        cy as f64 - ry * 1.9,
                        cx as f64 + rx * 0.4,
                        cy as f64 - ry * 1.15,
                    );
                    let below = count_region_ink(
                        orig_bin,
                        width,
                        height,
                        cx as f64 - rx * 0.4,
                        cy as f64 + ry * 1.15,
                        cx as f64 + rx * 0.4,
                        cy as f64 + ry * 1.9,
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
                        raw_candidates.push(NoteheadCandidate {
                            cx,
                            cy,
                            kind: CandKind::Filled,
                            score: full_ratio * 100.0 + inner_ratio * 40.0,
                        });
                    }
                } else if inner_ratio <= 0.36 && ring_ratio >= 0.36 && full_ratio >= 0.28 {
                    let top_arc_orig = count_region_ink(
                        orig_bin,
                        width,
                        height,
                        cx as f64 - rx * 0.5,
                        cy as f64 - ry * 1.15,
                        cx as f64 + rx * 0.5,
                        cy as f64 - ry * 0.4,
                    );
                    let bot_arc_orig = count_region_ink(
                        orig_bin,
                        width,
                        height,
                        cx as f64 - rx * 0.5,
                        cy as f64 + ry * 0.4,
                        cx as f64 + rx * 0.5,
                        cy as f64 + ry * 1.15,
                    );
                    let top_arc_clean = count_region_ink(
                        no_staff,
                        width,
                        height,
                        cx as f64 - rx * 0.65,
                        cy as f64 - ry * 1.05,
                        cx as f64 + rx * 0.65,
                        cy as f64 - ry * 0.3,
                    );
                    let bot_arc_clean = count_region_ink(
                        no_staff,
                        width,
                        height,
                        cx as f64 - rx * 0.65,
                        cy as f64 + ry * 0.3,
                        cx as f64 + rx * 0.65,
                        cy as f64 + ry * 1.05,
                    );
                    let left_arc = count_region_ink(
                        no_staff,
                        width,
                        height,
                        cx as f64 - rx * 1.1,
                        cy as f64 - ry * 0.5,
                        cx as f64 - rx * 0.4,
                        cy as f64 + ry * 0.5,
                    );
                    let right_arc = count_region_ink(
                        no_staff,
                        width,
                        height,
                        cx as f64 + rx * 0.4,
                        cy as f64 - ry * 0.5,
                        cx as f64 + rx * 1.1,
                        cy as f64 + ry * 0.5,
                    );
                    let left_out = count_region_ink(
                        no_staff,
                        width,
                        height,
                        cx as f64 - rx * 1.65,
                        cy as f64 - ry * 0.4,
                        cx as f64 - rx * 1.15,
                        cy as f64 + ry * 0.4,
                    );
                    let right_out = count_region_ink(
                        no_staff,
                        width,
                        height,
                        cx as f64 + rx * 1.15,
                        cy as f64 - ry * 0.4,
                        cx as f64 + rx * 1.65,
                        cy as f64 + ry * 0.4,
                    );

                    let ratio_of = |r: crate::geometry::RegionInk| {
                        if r.total > 0 {
                            (r.ink as f64) / (r.total as f64)
                        } else {
                            0.0
                        }
                    };

                    let top_r = ratio_of(top_arc_orig);
                    let bot_r = ratio_of(bot_arc_orig);
                    let top_clean_r = ratio_of(top_arc_clean);
                    let bot_clean_r = ratio_of(bot_arc_clean);
                    let left_r = ratio_of(left_arc);
                    let right_r = ratio_of(right_arc);
                    let l_out_r = ratio_of(left_out);
                    let r_out_r = ratio_of(right_out);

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
                        raw_candidates.push(NoteheadCandidate {
                            cx,
                            cy,
                            kind: CandKind::Hollow,
                            score: ring_ratio * 100.0 + (1.0 - inner_ratio) * 30.0,
                        });
                    }
                }
            }
            cx += step;
        }
        cy += step;
    }

    raw_candidates.sort_by(|a, b| b.score.total_cmp(&a.score));
    let mut kept: Vec<NoteheadCandidate> = Vec::new();
    for cand in raw_candidates {
        let overlaps = kept.iter().any(|k| {
            ((k.cx - cand.cx).abs() as f64) < sys.line_gap * 0.92
                && ((k.cy - cand.cy).abs() as f64) < sys.line_gap * 0.78
        });
        if !overlaps {
            kept.push(cand);
        }
    }
    kept.sort_by_key(|a| a.cx);
    kept
}

fn has_vertical_stem(
    no_staff: &[u8],
    width: u32,
    height: u32,
    cx: i32,
    cy: i32,
    line_gap: f64,
) -> StemInfo {
    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let cy_int = cy;
    if w <= 0 || h <= 0 || cy_int < 0 || cy_int >= h {
        return StemInfo {
            has_stem: false,
            direction: None,
            tip_y: cy_int,
            stem_x: cx,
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

    let right_x_start = js_round(cx as f64 + line_gap * 0.26) as i32;
    let right_x_end = js_round(cx as f64 + line_gap * 0.78) as i32;
    let (up_len, _up_ink, up_tip_x) = trace_stem_side(right_x_start, right_x_end, -1);

    let left_x_start = js_round(cx as f64 - line_gap * 0.78) as i32;
    let left_x_end = js_round(cx as f64 - line_gap * 0.26) as i32;
    let (down_len, _down_ink, down_tip_x) = trace_stem_side(left_x_start, left_x_end, 1);

    if up_len >= min_stem_len && up_len >= down_len {
        return StemInfo {
            has_stem: true,
            direction: Some(StemDir::Up),
            tip_y: (cy_int - up_len).max(0),
            stem_x: up_tip_x,
        };
    }
    if down_len >= min_stem_len {
        return StemInfo {
            has_stem: true,
            direction: Some(StemDir::Down),
            tip_y: (cy_int + down_len).min(h - 1),
            stem_x: down_tip_x,
        };
    }
    StemInfo {
        has_stem: false,
        direction: None,
        tip_y: cy_int,
        stem_x: cx,
    }
}

fn detect_beam_or_flag_level(
    no_staff: &[u8],
    width: u32,
    height: u32,
    stem_x: i32,
    tip_y: i32,
    direction: Option<StemDir>,
    line_gap: f64,
) -> (u8, f64) {
    let Some(dir) = direction else {
        return (0, 0.0);
    };
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return (0, 0.0);
    }
    let wu = width as usize;
    let tip_y_int = tip_y;
    let stem_x_int = stem_x;

    let shaft_y0 = 0i32.max(match dir {
        StemDir::Up => tip_y_int + 3i32.max(js_round(line_gap * 0.35) as i32),
        StemDir::Down => tip_y_int - 6i32.max(js_round(line_gap * 1.15) as i32),
    });
    let shaft_y1 = (h - 1).min(match dir {
        StemDir::Up => tip_y_int + 6i32.max(js_round(line_gap * 1.15) as i32),
        StemDir::Down => tip_y_int - 3i32.max(js_round(line_gap * 0.35) as i32),
    });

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
    let y0 = 0i32.max(match dir {
        StemDir::Up => tip_y_int - outer_pad,
        StemDir::Down => tip_y_int - (js_round(line_gap * 1.65) as i32),
    });
    let y1 = (h - 1).min(match dir {
        StemDir::Up => tip_y_int + (js_round(line_gap * 1.65) as i32),
        StemDir::Down => tip_y_int + outer_pad,
    });
    if y1 - y0 < 4 {
        return (0, 0.0);
    }

    let tip_band_y0 = match dir {
        StemDir::Up => y0,
        StemDir::Down => y0.max(tip_y_int - (js_round(line_gap * 0.95) as i32)),
    };
    let tip_band_y1 = match dir {
        StemDir::Up => y1.min(tip_y_int + (js_round(line_gap * 0.95) as i32)),
        StemDir::Down => y1,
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
        (right_box.ink as f64) / (right_box.total as f64)
    } else {
        0.0
    };
    let left_tip_ratio = if left_tip_box.total > 0 {
        (left_tip_box.ink as f64) / (left_tip_box.total as f64)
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

    let score = right_ratio.max(left_tip_ratio);
    if !right_hit && !left_hit {
        return (0, score);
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
    let check_x = base_edge + dir_sign * (js_round(line_gap * 0.45) as i32);
    if check_x >= 0 && check_x < w {
        let mut transitions = 0usize;
        let mut in_ink = false;
        let xu = check_x as usize;
        for y in y0..=y1 {
            let idx = (y as usize) * wu + xu;
            let val = idx < no_staff.len() && no_staff[idx] == 1;
            if val && !in_ink {
                transitions += 1;
                in_ink = true;
            } else if !val {
                in_ink = false;
            }
        }
        if transitions >= 2 && score >= 0.22 {
            return (2, score);
        }
    }

    (1, score)
}

fn has_augmentation_dot(
    no_staff: &[u8],
    width: u32,
    height: u32,
    cx: i32,
    cy: i32,
    line_gap: f64,
    stem_direction: Option<StemDir>,
) -> bool {
    let x_start = js_round(
        cx as f64
            + if stem_direction == Some(StemDir::Up) {
                line_gap * 0.88
            } else {
                line_gap * 0.68
            },
    );
    let x_end = js_round(cx as f64 + line_gap * 1.45);
    let y_start = js_round(cy as f64 - line_gap * 0.42);
    let y_end = js_round(cy as f64 + line_gap * 0.35);

    let region = count_region_ink(no_staff, width, height, x_start, y_start, x_end, y_end);
    if region.total == 0 || region.ink < 4 {
        return false;
    }
    let ratio = (region.ink as f64) / (region.total as f64);
    if !(0.05..=0.45).contains(&ratio) {
        return false;
    }

    let above = count_region_ink(
        no_staff,
        width,
        height,
        x_start,
        y_start - js_round(line_gap * 0.8),
        x_end,
        y_start - 2.0,
    );
    let below = count_region_ink(
        no_staff,
        width,
        height,
        x_start,
        y_end + 2.0,
        x_end,
        y_end + js_round(line_gap * 0.8),
    );
    let above_r = if above.total > 0 {
        (above.ink as f64) / (above.total as f64)
    } else {
        0.0
    };
    let below_r = if below.total > 0 {
        (below.ink as f64) / (below.total as f64)
    } else {
        0.0
    };
    above_r < 0.12 && below_r < 0.12
}

fn detect_local_accidental(
    no_staff: &[u8],
    width: u32,
    height: u32,
    cx: i32,
    cy: i32,
    line_gap: f64,
) -> LocalAccidental {
    let acc_box = count_region_ink(
        no_staff,
        width,
        height,
        cx as f64 - line_gap * 1.6,
        cy as f64 - line_gap * 0.9,
        cx as f64 - line_gap * 0.75,
        cy as f64 + line_gap * 0.9,
    );
    let ratio = if acc_box.total > 0 {
        (acc_box.ink as f64) / (acc_box.total as f64)
    } else {
        0.0
    };
    if ratio < 0.18 || acc_box.ink < 10 {
        return LocalAccidental::None;
    }
    let upper = count_region_ink(
        no_staff,
        width,
        height,
        cx as f64 - line_gap * 1.55,
        cy as f64 - line_gap * 0.85,
        cx as f64 - line_gap * 0.8,
        cy as f64,
    );
    let lower = count_region_ink(
        no_staff,
        width,
        height,
        cx as f64 - line_gap * 1.55,
        cy as f64,
        cx as f64 - line_gap * 0.8,
        cy as f64 + line_gap * 0.85,
    );
    let u_r = if upper.total > 0 {
        (upper.ink as f64) / (upper.total as f64)
    } else {
        0.0
    };
    let l_r = if lower.total > 0 {
        (lower.ink as f64) / (lower.total as f64)
    } else {
        0.0
    };
    if l_r > u_r * 1.5 {
        LocalAccidental::Flat
    } else {
        LocalAccidental::Sharp
    }
}

pub fn run_classical_offline_omr(
    bytes: &[u8],
    mime_type: &str,
    options: &ClassicalOmrOptions,
) -> Result<ClassicalOmrResult, OmrError> {
    let decoded = decode_image_buffer(bytes, mime_type)?;
    let img = normalize_resolution_max_width(decoded, 1750);
    let binarized = to_grayscale_and_adaptive_bin(&img);
    let (bin, angle_deg) = estimate_and_correct_skew_bin(binarized.bin, img.width, img.height);
    let systems = detect_staff_systems(&bin, img.width, img.height);

    if systems.is_empty() {
        return Err(OmrError::InvalidImage(
            "Es konnten keine 5-linigen Notensysteme erkannt werden. Bitte achte auf ausreichenden Kontrast und klare Notenlinien.".to_string(),
        ));
    }

    let no_staff = remove_staff_lines(&bin, img.width, img.height, &systems);
    let first_sys = &systems[0];
    let first_bars = detect_barlines(&bin, img.width, first_sys);
    let first_bar_after_header = first_bars
        .iter()
        .copied()
        .find(|&bx| (bx as f64) > (first_sys.left_x as f64) + first_sys.line_gap * 6.0)
        .unwrap_or(first_sys.right_x);

    let header_info = analyze_staff_header(
        &no_staff,
        img.width,
        img.height,
        first_sys,
        first_bar_after_header,
        true,
        options.clef_hint,
    );

    let mut measures: Vec<ClassicalOmrMeasure> = Vec::new();
    let mut measure_counter = 1u32;
    let mut total_detected_notes = 0usize;

    for (sys_idx, sys) in systems.iter().enumerate() {
        let barlines = detect_barlines(&bin, img.width, sys);
        let mut header_skip_x = header_info.content_start_x;

        if sys_idx > 0 {
            let first_bar_sys = barlines
                .iter()
                .copied()
                .find(|&bx| (bx as f64) > (sys.left_x as f64) + sys.line_gap * 4.0)
                .unwrap_or(sys.right_x);
            let clef_hint_sys = match header_info.clef {
                ClefType::Bass => ClassicalClefHint::Bass,
                ClefType::Alto => ClassicalClefHint::Alto,
                ClefType::Treble => ClassicalClefHint::Treble,
            };
            let sys_header = analyze_staff_header(
                &no_staff,
                img.width,
                img.height,
                sys,
                first_bar_sys,
                false,
                clef_hint_sys,
            );
            header_skip_x = sys_header.content_start_x;
        }

        let mut interior_bars: Vec<i32> = barlines
            .into_iter()
            .filter(|&bx| (bx as f64) > (header_skip_x as f64) + sys.line_gap * 1.4)
            .collect();
        if interior_bars
            .last()
            .map_or(true, |&last| (last as f64) < (sys.right_x as f64) - sys.line_gap * 1.5)
        {
            interior_bars.push(sys.right_x);
        }

        let mut prev_x = header_skip_x;
        for end_x in interior_bars {
            if ((end_x - prev_x) as f64) < sys.line_gap * 1.8 {
                prev_x = end_x;
                continue;
            }

            let candidates = detect_noteheads_in_measure(
                &no_staff,
                &bin,
                img.width,
                img.height,
                sys,
                prev_x,
                end_x,
            );

            let mut grouped_notes: Vec<ClassicalOmrNote> = Vec::new();
            let mut flag_scores: Vec<f64> = Vec::new();
            let mut c_idx = 0usize;
            while c_idx < candidates.len() {
                let primary = candidates[c_idx];
                let mut chord_group = vec![primary];
                while c_idx + 1 < candidates.len()
                    && ((candidates[c_idx + 1].cx - primary.cx).abs() as f64) < sys.line_gap * 0.45
                {
                    c_idx += 1;
                    chord_group.push(candidates[c_idx]);
                }

                let stem = has_vertical_stem(
                    &no_staff,
                    img.width,
                    img.height,
                    primary.cx,
                    primary.cy,
                    sys.line_gap,
                );

                if primary.kind == CandKind::Hollow {
                    let shares_column_with_filled = candidates.iter().any(|other| {
                        other.kind == CandKind::Filled
                            && ((other.cx - primary.cx).abs() as f64) < sys.line_gap * 1.15
                            && ((other.cy - primary.cy).abs() as f64) >= sys.line_gap * 0.8
                    });
                    if shares_column_with_filled {
                        c_idx += 1;
                        continue;
                    }
                    if !stem.has_stem
                        && (candidates.len() > 2
                            || (primary.cy as f64) < (sys.lines[0] as f64) - sys.line_gap * 1.2
                            || (primary.cy as f64) > (sys.lines[4] as f64) + sys.line_gap * 1.2)
                    {
                        c_idx += 1;
                        continue;
                    }
                }

                if primary.kind == CandKind::Filled && !stem.has_stem {
                    c_idx += 1;
                    continue;
                }
                if (primary.cy as f64) > (sys.lines[4] as f64) + sys.line_gap * 1.15
                    && !(stem.direction == Some(StemDir::Up) && stem.tip_y <= sys.lines[4] + 3)
                {
                    c_idx += 1;
                    continue;
                }
                if (primary.cy as f64) < (sys.lines[0] as f64) - sys.line_gap * 1.15
                    && !(stem.direction == Some(StemDir::Down) && stem.tip_y >= sys.lines[0] - 3)
                {
                    c_idx += 1;
                    continue;
                }

                let (beam_level, beam_score) = detect_beam_or_flag_level(
                    &no_staff,
                    img.width,
                    img.height,
                    stem.stem_x,
                    stem.tip_y,
                    stem.direction,
                    sys.line_gap,
                );
                let dotted = has_augmentation_dot(
                    &no_staff,
                    img.width,
                    img.height,
                    primary.cx,
                    primary.cy,
                    sys.line_gap,
                    stem.direction,
                );
                let local_acc = detect_local_accidental(
                    &no_staff,
                    img.width,
                    img.height,
                    primary.cx,
                    primary.cy,
                    sys.line_gap,
                );

                let note_type = if primary.kind == CandKind::Hollow {
                    if stem.has_stem {
                        NoteType::Half
                    } else {
                        NoteType::Whole
                    }
                } else if beam_level == 2 {
                    NoteType::Sixteenth
                } else if beam_level == 1 {
                    NoteType::Eighth
                } else {
                    NoteType::Quarter
                };

                let primary_pos =
                    js_round(((sys.lines[4] - primary.cy) as f64) / (sys.line_gap / 2.0)) as i32;
                let primary_pitch =
                    staff_pos_to_pitch(primary_pos, header_info.clef, header_info.key_fifths, local_acc);

                let extra_pitches: Vec<Pitch> = chord_group[1..]
                    .iter()
                    .map(|cp| {
                        let pos =
                            js_round(((sys.lines[4] - cp.cy) as f64) / (sys.line_gap / 2.0)) as i32;
                        staff_pos_to_pitch(
                            pos,
                            header_info.clef,
                            header_info.key_fifths,
                            LocalAccidental::None,
                        )
                    })
                    .collect();

                let dots = if dotted { 1 } else { 0 };
                grouped_notes.push(ClassicalOmrNote {
                    id: format!("cv-m{}-n{}", measure_counter, grouped_notes.len() + 1),
                    is_rest: false,
                    pitch: Some(primary_pitch),
                    chord_pitches: if extra_pitches.is_empty() {
                        None
                    } else {
                        Some(extra_pitches)
                    },
                    note_type,
                    dots: Some(dots),
                    duration_beats: note_type_to_beats(note_type, dots),
                });
                flag_scores.push(beam_score);
                total_detected_notes += 1;
                c_idx += 1;
            }

            if grouped_notes.is_empty() {
                grouped_notes.push(ClassicalOmrNote {
                    id: format!("cv-m{}-rest", measure_counter),
                    is_rest: true,
                    pitch: None,
                    chord_pitches: None,
                    note_type: NoteType::Whole,
                    dots: None,
                    duration_beats: header_info.time_beats as f64,
                });
                flag_scores.push(0.0);
            }

            if options.auto_quantize {
                let mut sum: f64 = grouped_notes.iter().map(|n| n.duration_beats).sum();
                if sum > (header_info.time_beats as f64) + 0.25 {
                    let mut q = 0usize;
                    while q < grouped_notes.len() && sum > (header_info.time_beats as f64) + 0.25 {
                        let prev_dotted = q > 0 && grouped_notes[q - 1].dots.unwrap_or(0) > 0;
                        let promote = grouped_notes[q].note_type == NoteType::Quarter
                            && grouped_notes[q].dots.unwrap_or(0) == 0
                            && (flag_scores[q] >= 0.03 || prev_dotted);
                        if promote {
                            grouped_notes[q].note_type = NoteType::Eighth;
                            grouped_notes[q].duration_beats = note_type_to_beats(NoteType::Eighth, 0);
                            sum = grouped_notes.iter().map(|n| n.duration_beats).sum();
                        }
                        q += 1;
                    }
                }
            }

            let beat_sum: f64 = grouped_notes.iter().map(|n| n.duration_beats).sum();
            let is_pickup = measures.is_empty()
                && grouped_notes.iter().any(|n| !n.is_rest)
                && beat_sum > 0.0
                && beat_sum < (header_info.time_beats as f64) - 0.01;
            let beat_diff = (beat_sum - (header_info.time_beats as f64)).abs();
            let confidence = if is_pickup {
                96
            } else if beat_diff < 0.01 {
                97
            } else if beat_diff <= 0.5 {
                85
            } else if beat_diff <= 1.0 {
                70
            } else {
                54
            };

            let note_hint = if is_pickup {
                Some(format!(
                    "Auftakt ({beat_sum} / {} Schläge)",
                    header_info.time_beats
                ))
            } else if beat_diff >= 0.01 {
                Some(format!(
                    "Erkannte Schlagzahl {beat_sum} (erwartet {})",
                    header_info.time_beats
                ))
            } else {
                None
            };

            measures.push(ClassicalOmrMeasure {
                number: if is_pickup { 0 } else { measure_counter },
                notes: grouped_notes,
                confidence,
                is_pickup: if is_pickup { Some(true) } else { None },
                implicit: if is_pickup { Some(true) } else { None },
                note_hint,
            });

            if !is_pickup {
                measure_counter += 1;
            }
            prev_x = end_x;
        }
    }

    if measures.len() >= 2 && measures[0].is_pickup == Some(true) {
        let last_sum: f64 = measures
            .last()
            .unwrap()
            .notes
            .iter()
            .map(|n| n.duration_beats)
            .sum();
        if last_sum > 0.0 && last_sum < (header_info.time_beats as f64) - 0.01 {
            let last = measures.last_mut().unwrap();
            last.implicit = Some(true);
            last.confidence = last.confidence.max(94);
            last.note_hint = Some(format!(
                "Schlusstakt zum Auftakt ({last_sum} / {} Schläge)",
                header_info.time_beats
            ));
        }
    }

    let avg_gap = systems.iter().map(|s| s.line_gap).sum::<f64>() / (systems.len().max(1) as f64);
    let threshold_part = if binarized.used_adaptive {
        "Sauvola-Lokaladaptiv".to_string()
    } else {
        format!("Otsu-Schwellwert {}/255", binarized.otsu_threshold)
    };
    let skew_part = if angle_deg != 0.0 {
        format!(" · Schräglagen-Korrektur {:.2}°", angle_deg)
    } else {
        String::new()
    };
    let diagnostics = vec![
        format!(
            "100% lokale Bilderkennung ohne KI-Modelle ({}×{} px · {}{}).",
            img.width, img.height, threshold_part, skew_part
        ),
        format!(
            "{} Notensystem(e) erkannt (Ø {:.1} px Linienabstand · Taktart {}/{} · {} Vorzeichen).",
            systems.len(),
            avg_gap,
            header_info.time_beats,
            header_info.time_beat_type,
            header_info.key_fifths
        ),
        format!(
            "{} Takte segmentiert, {} Notenereignisse klassifiziert.",
            measures.len(),
            total_detected_notes
        ),
    ];

    Ok(ClassicalOmrResult {
        key_fifths: header_info.key_fifths,
        time_beats: header_info.time_beats,
        time_beat_type: header_info.time_beat_type,
        clef: header_info.clef,
        measures,
        diagnostics,
        width: img.width,
        height: img.height,
        otsu_threshold: binarized.otsu_threshold,
        used_adaptive: binarized.used_adaptive,
        skew_angle_deg: angle_deg,
        system_count: systems.len(),
        avg_gap,
        total_detected_notes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classical_pipeline_detects_single_staff_measures_from_png() {
        let width = 800u32;
        let height = 200u32;
        let mut rgba = vec![255u8; (width * height * 4) as usize];
        let mut draw_rect = |x0: u32, y0: u32, x1: u32, y1: u32| {
            for y in y0..=y1 {
                for x in x0..=x1 {
                    let off = ((y * width + x) * 4) as usize;
                    rgba[off] = 0;
                    rgba[off + 1] = 0;
                    rgba[off + 2] = 0;
                    rgba[off + 3] = 255;
                }
            }
        };

        for l in 0..5u32 {
            let y = 60 + l * 12;
            draw_rect(40, y, 760, y + 1);
        }
        draw_rect(60, 48, 63, 120);
        draw_rect(400, 60, 401, 109);
        draw_rect(758, 60, 760, 109);

        let mut png_bytes = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().expect("png header");
            writer.write_image_data(&rgba).expect("encode png");
        }

        let res = run_classical_offline_omr(&png_bytes, "image/png", &ClassicalOmrOptions::default())
            .expect("classical omr");
        assert_eq!(res.system_count, 1);
        assert!(res.measures.len() >= 1);
        assert_eq!(res.diagnostics.len(), 3);
    }
}
