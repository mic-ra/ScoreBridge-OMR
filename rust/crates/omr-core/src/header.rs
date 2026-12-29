use std::collections::HashMap;

use crate::geometry::{
    count_max_vertical_run, count_region_ink, extract_header_components_2d, find_header_clusters,
    get_system_geometry_at_x, remove_staff_lines_for_guided_systems, trim_non_staff_ink_box,
    ComponentBox, SystemGeometry, TrimmedInkBox,
};
use crate::preprocess::js_round;
use crate::types::{
    ClefType, GuidedBarline, GuidedClefItem, GuidedKeySignatureBox, GuidedNotehead, GuidedRest,
    GuidedStaffSystem, GuidedTimeSignature, TimeSignatureDetectedBy,
};

#[derive(Debug, Clone, PartialEq)]
pub struct HeaderBoxRect {
    pub x0: f64,
    pub x1: f64,
    pub y0: f64,
    pub y1: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct KeySignatureResult {
    pub key_fifths: i8,
    pub key_boxes: Vec<GuidedKeySignatureBox>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TimeSignatureResult {
    pub time_signature: GuidedTimeSignature,
    pub time_signatures: Vec<GuidedTimeSignature>,
}

pub fn estimate_header_end_x_for_note_search(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    first_bar_x: f64,
) -> f64 {
    let clusters = find_header_clusters(no_staff, width, height, sys, first_bar_x);
    let start_gap = get_system_geometry_at_x(sys, sys.left_x).line_gap;
    if clusters.is_empty() {
        return sys.left_x + 4.0;
    }
    if (clusters[0].min_x as f64) > sys.left_x + start_gap * 4.2 {
        return sys.left_x + 4.0;
    }

    let mut end_x = (clusters[0].max_x as f64) + 2.0;
    for c in clusters.iter().skip(1).take(7) {
        let w = (c.max_x - c.min_x) as f64;
        let h = (c.max_y - c.min_y) as f64;
        let geom = get_system_geometry_at_x(sys, c.min_x as f64);
        let mid_band = count_region_ink(
            no_staff,
            width,
            height,
            c.min_x as f64,
            geom.lines[2] - 2.0,
            c.max_x as f64,
            geom.lines[2] + 2.0,
        );
        let top_band = count_region_ink(
            no_staff,
            width,
            height,
            c.min_x as f64,
            geom.lines[0],
            c.max_x as f64,
            geom.lines[2] - 2.0,
        );
        let bot_band = count_region_ink(
            no_staff,
            width,
            height,
            c.min_x as f64,
            geom.lines[2] + 2.0,
            c.max_x as f64,
            geom.lines[4],
        );
        let mid_r = if mid_band.total > 0 {
            mid_band.ink as f64 / mid_band.total as f64
        } else {
            1.0
        };
        let top_r = if top_band.total > 0 {
            top_band.ink as f64 / top_band.total as f64
        } else {
            0.0
        };
        let bot_r = if bot_band.total > 0 {
            bot_band.ink as f64 / bot_band.total as f64
        } else {
            0.0
        };

        let is_time_sig = h >= geom.line_gap * 2.8
            && h <= geom.line_gap * 4.6
            && w >= geom.line_gap * 0.65
            && w <= geom.line_gap * 2.6
            && top_r > 0.14
            && bot_r > 0.14
            && mid_r < top_r.min(bot_r) * 0.65;

        let is_accidental = w >= geom.line_gap * 0.35
            && w <= geom.line_gap * 1.4
            && h >= geom.line_gap * 1.0
            && h <= geom.line_gap * 2.7
            && (c.min_x as f64) < sys.left_x + start_gap * 9.0;

        if is_time_sig {
            end_x = end_x.max((c.max_x as f64) + js_round(geom.line_gap * 0.45));
            break;
        } else if is_accidental {
            end_x = end_x.max((c.max_x as f64) + js_round(geom.line_gap * 0.35));
        } else {
            break;
        }
    }

    first_bar_x.min(end_x)
}

pub fn get_system_confirmed_header_rects(
    sys: &GuidedStaffSystem,
    systems: &[GuidedStaffSystem],
    first_bar_x: f64,
    clefs: &[GuidedClefItem],
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
) -> Vec<HeaderBoxRect> {
    let geom = get_system_geometry_at_x(sys, sys.left_x);
    let g = geom.line_gap;
    let mut rects = Vec::new();

    if let Some(clef) = clefs.iter().find(|c| c.system_id == sys.id) {
        if clef.x < first_bar_x {
            let half_w = match clef.width {
                Some(w) if w != 0.0 => (g * 0.9).max(w / 2.0 + 3.0),
                _ => g * 1.25,
            };
            rects.push(HeaderBoxRect {
                x0: clef.x - half_w,
                x1: clef.x + half_w,
                y0: clef.y_top.min(geom.top_y - g * 0.8) - 3.0,
                y1: clef.y_bottom.max(geom.bottom_y + g * 0.8) + 3.0,
            });
        }
    }

    if let Some(key_box) = key_boxes.iter().find(|kb| kb.system_id == sys.id) {
        if key_box.fifths.unwrap_or(0) != 0 && key_box.x < first_bar_x {
            rects.push(HeaderBoxRect {
                x0: key_box.x - 3.0,
                x1: (first_bar_x - 2.0).min(key_box.end_x + g * 0.35),
                y0: key_box.y_top.min(geom.top_y - g * 0.6) - 2.0,
                y1: key_box.y_bottom.max(geom.bottom_y + g * 0.6) + 2.0,
            });
        }
    }

    let sys_ts = time_signatures.and_then(|list| {
        list.iter()
            .find(|ts| ts.system_id.as_deref() == Some(sys.id.as_str()))
    });

    if let Some(ts) = sys_ts {
        if !ts.cleared.unwrap_or(false)
            && ts.detected_by != TimeSignatureDetectedBy::RhythmFallback
            && ts.detected_by != TimeSignatureDetectedBy::Inherited
            && ts.x < first_bar_x
        {
            rects.push(HeaderBoxRect {
                x0: ts.x - g * 1.25,
                x1: (first_bar_x - 2.0).min(ts.x + g * 1.25),
                y0: ts.y_top.min(geom.top_y) - g * 0.6,
                y1: ts.y_bottom.max(geom.bottom_y) + g * 0.6,
            });
        }
    } else {
        let first_accolade = systems.first().and_then(|s| s.accolade_index).unwrap_or(1);
        let is_first_accolade = sys.accolade_index.unwrap_or(1) == first_accolade;
        if is_first_accolade {
            if let Some(ts) = time_signature {
                if !ts.cleared.unwrap_or(false)
                    && ts.detected_by != TimeSignatureDetectedBy::RhythmFallback
                    && ts.detected_by != TimeSignatureDetectedBy::Inherited
                    && ts.x < first_bar_x
                {
                    rects.push(HeaderBoxRect {
                        x0: ts.x - g * 1.25,
                        x1: (first_bar_x - 2.0).min(ts.x + g * 1.25),
                        y0: ts.y_top.min(geom.top_y) - g * 0.6,
                        y1: ts.y_bottom.max(geom.bottom_y) + g * 0.6,
                    });
                }
            }
        }
    }

    rects
}

pub fn mask_confirmed_header_regions(
    no_staff: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    clefs: &[GuidedClefItem],
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
) -> Vec<u8> {
    let has_ts_mask = time_signature.map_or(false, |ts| {
        !ts.cleared.unwrap_or(false)
            && ts.detected_by != TimeSignatureDetectedBy::RhythmFallback
            && ts.detected_by != TimeSignatureDetectedBy::Inherited
    }) || time_signatures.map_or(false, |list| {
        list.iter().any(|ts| {
            !ts.cleared.unwrap_or(false)
                && ts.detected_by != TimeSignatureDetectedBy::RhythmFallback
                && ts.detected_by != TimeSignatureDetectedBy::Inherited
        })
    });

    if clefs.is_empty() && key_boxes.is_empty() && !has_ts_mask {
        return no_staff.to_vec();
    }

    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;
    let mut masked = no_staff.to_vec();

    for sys in systems {
        let start_gap = get_system_geometry_at_x(sys, sys.left_x).line_gap;
        let first_bar_x = barlines
            .iter()
            .filter(|b| b.system_id == sys.id && b.x > sys.left_x + start_gap * 4.0)
            .map(|b| b.x)
            .min_by(|a, b| a.total_cmp(b))
            .unwrap_or(sys.right_x);
        let rects = get_system_confirmed_header_rects(
            sys,
            systems,
            first_bar_x,
            clefs,
            key_boxes,
            time_signature,
            time_signatures,
        );
        for r in rects {
            let x0 = (r.x0.floor() as i32).max(0);
            let x1 = (r.x1.ceil() as i32).min(w - 1);
            let y0 = (r.y0.floor() as i32).max(0);
            let y1 = (r.y1.ceil() as i32).min(h - 1);
            for y in y0..=y1 {
                let off = (y as usize) * wu;
                for x in x0..=x1 {
                    masked[off + x as usize] = 0;
                }
            }
        }
    }

    masked
}

pub fn resolve_guided_content_start_x(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    systems: &[GuidedStaffSystem],
    first_bar_x: f64,
    clefs: &[GuidedClefItem],
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
) -> f64 {
    let mut content_start_x =
        estimate_header_end_x_for_note_search(no_staff, width, height, sys, first_bar_x);
    let rects = get_system_confirmed_header_rects(
        sys,
        systems,
        first_bar_x,
        clefs,
        key_boxes,
        time_signature,
        time_signatures,
    );
    for r in rects {
        content_start_x = content_start_x.max(js_round(r.x1 + 2.0));
    }
    first_bar_x.min(content_start_x)
}

pub fn classify_clef_group(
    no_staff: &[u8],
    width: u32,
    height: u32,
    geom: &SystemGeometry,
    min_x: i32,
    max_x: i32,
    min_y: i32,
    max_y: i32,
) -> ClefType {
    let g = geom.line_gap;
    let staff_h = (geom.lines[4] - geom.lines[0]).max(1.0);
    let box_w = ((max_x - min_x + 1) as f64).max(1.0);
    let top_line = geom.lines[0];
    let bot_line = geom.lines[4];

    let density = |x0: f64, y0: f64, x1: f64, y1: f64| -> f64 {
        let res = count_region_ink(no_staff, width, height, x0, y0, x1, y1);
        if res.total > 0 {
            res.ink as f64 / res.total as f64
        } else {
            0.0
        }
    };

    let w = width as i32;
    let h = height as i32;
    let wu = width as usize;

    let mut eff_min_y = max_y;
    let mut eff_max_y = min_y;
    let scan_top = min_y.max(0);
    let scan_bot = max_y.min(h - 1);
    let scan_x0 = min_x.max(0);
    let scan_x1 = max_x.min(w - 1);
    for y in scan_top..=scan_bot {
        let mut row_ink = 0usize;
        let off = (y as usize) * wu;
        for x in scan_x0..=scan_x1 {
            if no_staff[off + x as usize] == 1 {
                row_ink += 1;
            }
        }
        if row_ink >= 2 {
            if y < eff_min_y {
                eff_min_y = y;
            }
            if y > eff_max_y {
                eff_max_y = y;
            }
        }
    }
    if eff_min_y > eff_max_y {
        eff_min_y = min_y;
        eff_max_y = max_y;
    }

    let top_protrude = (top_line - eff_min_y as f64) / g;
    let bot_protrude = (eff_max_y as f64 - bot_line) / g;

    let min_xf = min_x as f64;
    let max_xf = max_x as f64;
    let left_zone_end = min_xf + (4.0f64).max((box_w * 0.48).min(g * 1.1));
    let left_bar = count_max_vertical_run(
        no_staff,
        width,
        height,
        min_xf,
        left_zone_end,
        top_line + 1.0,
        bot_line - 1.0,
        2,
    );
    let left_bar_frac = (left_bar.max_run as f64) / staff_h;

    let upper_left_ink = density(min_xf, top_line, min_xf + box_w * 0.35, geom.lines[2]);
    let lower_left_ink = density(min_xf, geom.lines[2], min_xf + box_w * 0.35, bot_line);
    let upper_half_ink = density(min_xf, top_line, max_xf, geom.lines[2]);
    let lower_half_ink = density(min_xf, geom.lines[2], max_xf, bot_line);
    let bot_space_ink = density(
        min_xf,
        geom.lines[3] + g * 0.38,
        max_xf,
        bot_line + g * 0.12,
    );
    let lower_band_ink = density(min_xf, geom.lines[3], max_xf, bot_line);

    let right_upper_ink = density(min_xf + box_w * 0.45, top_line, max_xf, geom.lines[2]);
    let right_lower_ink = density(min_xf + box_w * 0.45, geom.lines[2], max_xf, bot_line);

    let dot_zone_x0 = (min_xf + box_w * 0.58).max(max_xf - g * 0.72);
    let space1_dot_ink = density(
        dot_zone_x0,
        geom.lines[0] + g * 0.12,
        max_xf,
        geom.lines[1] - g * 0.08,
    );
    let space2_dot_ink = density(
        dot_zone_x0,
        geom.lines[1] + g * 0.12,
        max_xf,
        geom.lines[2] - g * 0.08,
    );
    let on_line1_right = density(
        dot_zone_x0,
        geom.lines[1] - g * 0.1,
        max_xf,
        geom.lines[1] + g * 0.1,
    );
    let has_bass_dots = space1_dot_ink >= 0.09
        && space2_dot_ink >= 0.09
        && on_line1_right < space1_dot_ink.min(space2_dot_ink) * 0.9;

    let above_staff_ink = density(
        min_xf,
        (top_line - g * 1.6).max(0.0),
        max_xf,
        top_line - g * 0.32,
    );
    let below_staff_ink = density(
        min_xf,
        bot_line + g * 0.32,
        max_xf,
        (bot_line + g * 1.6).min((height.saturating_sub(1)) as f64),
    );

    let mut score_alto = 0.0f64;
    if top_protrude <= 0.35 && bot_protrude <= 0.35 {
        score_alto += 2.6;
    } else if top_protrude > 0.65 || bot_protrude > 0.65 {
        score_alto -= 3.8;
    }
    if left_bar_frac >= 0.80 {
        score_alto += 4.2;
    } else if left_bar_frac >= 0.68 {
        score_alto += 2.4;
    } else if left_bar_frac < 0.52 {
        score_alto -= 2.4;
    }
    if left_bar.bar_clusters >= 2 {
        score_alto += 3.0;
    }
    if upper_left_ink >= 0.32 && lower_left_ink >= 0.32 {
        score_alto += 2.0;
    }
    if lower_band_ink >= 0.16 && bot_space_ink >= 0.10 {
        score_alto += 1.6;
    }
    if right_upper_ink >= 0.12
        && right_lower_ink >= 0.12
        && (upper_half_ink - lower_half_ink).abs() <= 0.22
    {
        score_alto += 1.4;
    }
    if bot_space_ink < 0.06 && left_bar_frac < 0.60 {
        score_alto -= 3.0;
    }

    let mut score_bass = 0.0f64;
    if top_protrude <= 0.38 {
        score_bass += 1.4;
    } else if top_protrude > 0.62 {
        score_bass -= 3.2;
    }
    if bot_space_ink < 0.08 {
        score_bass += 3.6;
    } else if bot_space_ink < 0.15 {
        score_bass += 1.6;
    } else if bot_space_ink >= 0.24 {
        score_bass -= 2.8;
    }
    if bot_protrude <= -0.32 {
        score_bass += 2.8;
    } else if bot_protrude > 0.32 {
        score_bass -= 2.6;
    }
    if has_bass_dots {
        score_bass += 2.4;
    } else if space1_dot_ink >= 0.10 && space2_dot_ink >= 0.10 {
        score_bass += 1.2;
    }
    if upper_left_ink >= lower_left_ink * 1.45 + 0.04 {
        score_bass += 1.6;
    }
    if left_bar_frac >= 0.78 {
        score_bass -= 3.8;
    }
    if left_bar.bar_clusters >= 2 && lower_band_ink >= 0.18 {
        score_bass -= 3.2;
    }

    let mut score_treble = 0.0f64;
    if top_protrude >= 0.52 {
        score_treble += 3.6;
    } else if top_protrude >= 0.34 {
        score_treble += 1.5;
    } else if top_protrude <= 0.18 {
        score_treble -= 2.0;
    }
    if bot_protrude >= 0.40 {
        score_treble += 2.6;
    } else if bot_protrude >= 0.24 {
        score_treble += 0.9;
    }
    if above_staff_ink >= 0.06 {
        score_treble += 1.4;
    }
    if below_staff_ink >= 0.05 {
        score_treble += 1.0;
    }
    if left_bar_frac >= 0.78 {
        score_treble -= 3.2;
    }
    if left_bar.bar_clusters >= 2 && top_protrude < 0.35 {
        score_treble -= 3.2;
    }
    if bot_space_ink < 0.08 && bot_protrude < -0.2 {
        score_treble -= 3.2;
    }
    if lower_half_ink >= 0.16 && upper_half_ink >= 0.12 {
        score_treble += 0.6;
    }

    if score_alto >= score_bass && score_alto >= score_treble {
        ClefType::Alto
    } else if score_bass >= score_treble {
        ClefType::Bass
    } else {
        ClefType::Treble
    }
}

pub fn detect_guided_step8_clefs(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
) -> Vec<GuidedClefItem> {
    if width == 0 || height == 0 || bin.len() < (width as usize) * (height as usize) {
        return Vec::new();
    }
    let no_staff = remove_staff_lines_for_guided_systems(bin, width, height, systems);
    let mut clefs = Vec::with_capacity(systems.len());

    for sys in systems {
        let geom = get_system_geometry_at_x(sys, sys.left_x);
        let g = geom.line_gap;
        let first_bar = barlines
            .iter()
            .filter(|b| b.system_id == sys.id && b.x > sys.left_x + g * 2.5)
            .map(|b| b.x)
            .min_by(|a, b| a.total_cmp(b))
            .unwrap_or(sys.right_x);

        let x_start = js_round(sys.left_x + (2.0f64).max(g * 0.12)).max(0.0);
        let x_end = ((width - 1) as f64)
            .min(first_bar - 2.0)
            .min(js_round(sys.left_x + g * 5.8));
        let y0 = (geom.top_y - g * 1.9).floor().max(0.0);
        let y1 = (geom.bottom_y + g * 1.9)
            .ceil()
            .min((height - 1) as f64);

        let raw_comps = extract_header_components_2d(
            &no_staff,
            width,
            height,
            x_start,
            x_end,
            y0,
            y1,
            (js_round(g * 0.25) as usize).max(4),
        );

        let core_top = geom.lines[0] - g * 0.18;
        let core_bot = geom.lines[4] + g * 0.18;
        let valid_comps: Vec<ComponentBox> = raw_comps
            .into_iter()
            .filter(|c| {
                let cw = (c.max_x - c.min_x + 1) as f64;
                let ch = (c.max_y - c.min_y + 1) as f64;
                if (c.max_y as f64) < core_top || (c.min_y as f64) > core_bot {
                    return false;
                }
                if (c.min_x as f64) <= sys.left_x + 3.0
                    && cw <= (js_round(g * 0.22)).max(3.0)
                    && ch >= g * 3.2
                {
                    return false;
                }
                if (c.min_y as f64) < geom.lines[0] - g * 1.15
                    && (c.max_y as f64) > geom.lines[4] + g * 1.15
                    && cw <= g * 0.6
                {
                    return false;
                }
                let overlap_core = ((c.max_y as f64).min(geom.lines[4])
                    - (c.min_y as f64).max(geom.lines[0]))
                .max(0.0);
                if (c.min_x as f64) <= x_start + 2.0
                    && overlap_core < ch * 0.35
                    && ((c.max_y as f64) > geom.lines[4] + g * 0.45
                        || (c.min_y as f64) < geom.lines[0] - g * 0.45)
                {
                    return false;
                }
                true
            })
            .collect();

        let anchor_idx = valid_comps.iter().position(|c| {
            if (c.min_x as f64) > sys.left_x + g * 4.2 {
                return false;
            }
            let overlap_core = ((c.max_y as f64).min(geom.lines[4])
                - (c.min_y as f64).max(geom.lines[0]))
            .max(0.0);
            overlap_core >= g * 0.9 || c.area >= (js_round(g * 1.2) as usize).max(12)
        });

        let mut detected_clef = ClefType::Treble;
        let mut x = js_round(sys.left_x + g * 0.9);
        let mut y_top = js_round(geom.top_y - g * 0.7);
        let mut y_bottom = js_round(geom.bottom_y + g * 0.7);
        let mut clef_width = js_round(g * 2.1);

        if let Some(a_idx) = anchor_idx {
            let anchor = valid_comps[a_idx];
            let mut grp_min_x = anchor.min_x;
            let mut grp_max_x = anchor.max_x;
            let mut grp_min_y = anchor.min_y;
            let mut grp_max_y = anchor.max_y;

            let max_clef_width = g * 2.95;
            let anchor_h = (anchor.max_y - anchor.min_y + 1) as f64;
            let anchor_w = (anchor.max_x - anchor.min_x + 1) as f64;
            let mut looks_like_c_clef_left = anchor_h >= g * 3.0
                && anchor_w <= g * 1.15
                && (anchor.min_y as f64) >= geom.lines[0] - g * 0.38
                && (anchor.max_y as f64) <= geom.lines[4] + g * 0.38;

            for (i, c) in valid_comps.iter().enumerate() {
                if i == a_idx {
                    continue;
                }
                let cw = (c.max_x - c.min_x + 1) as f64;
                let ch = (c.max_y - c.min_y + 1) as f64;
                let cy = (c.min_y + c.max_y) as f64 / 2.0;

                if (c.max_x as f64) < (grp_min_x as f64) - g * 0.35 {
                    continue;
                }

                let next_max_x = grp_max_x.max(c.max_x);
                let next_min_x = grp_min_x.min(c.min_x);
                if ((next_max_x - next_min_x + 1) as f64) > max_clef_width {
                    continue;
                }

                let gap_x = (c.min_x - grp_max_x) as f64;
                let grp_w = (grp_max_x - grp_min_x + 1) as f64;
                let grp_h = (grp_max_y - grp_min_y + 1) as f64;
                let overlaps_x = c.min_x <= grp_max_x + 2 && c.max_x >= grp_min_x - 2;

                let mut should_merge = false;

                if overlaps_x
                    && (c.min_y as f64) >= geom.lines[0] - g * 1.85
                    && (c.max_y as f64) <= geom.lines[4] + g * 1.85
                {
                    should_merge = true;
                } else if cw <= g * 0.72
                    && ch <= g * 0.72
                    && gap_x >= -2.0
                    && gap_x <= g * 0.85
                    && cy >= geom.lines[0] - g * 0.08
                    && cy <= geom.lines[2] + g * 0.25
                    && (grp_max_y as f64) <= geom.lines[3] + g * 0.85
                {
                    should_merge = true;
                } else if looks_like_c_clef_left
                    && gap_x >= -2.0
                    && gap_x <= g * 0.88
                    && (c.min_y as f64) >= geom.lines[0] - g * 0.4
                    && (c.max_y as f64) <= geom.lines[4] + g * 0.4
                {
                    let already_has_full_c_clef = grp_w >= g * 1.55 && grp_h >= g * 3.2;
                    if !already_has_full_c_clef || overlaps_x || gap_x <= g * 0.35 {
                        should_merge = true;
                    }
                } else if gap_x >= -2.0
                    && gap_x <= g * 0.48
                    && grp_w < g * 1.9
                    && (c.min_y as f64) >= geom.lines[0] - g * 0.55
                    && (c.max_y as f64) <= geom.lines[4] + g * 0.55
                {
                    should_merge = true;
                }

                if should_merge {
                    grp_min_x = next_min_x;
                    grp_max_x = next_max_x;
                    grp_min_y = grp_min_y.min(c.min_y);
                    grp_max_y = grp_max_y.max(c.max_y);
                    if !looks_like_c_clef_left
                        && ((grp_max_x - grp_min_x + 1) as f64) <= g * 1.25
                        && ((grp_max_y - grp_min_y + 1) as f64) >= g * 3.0
                        && (grp_min_y as f64) >= geom.lines[0] - g * 0.38
                        && (grp_max_y as f64) <= geom.lines[4] + g * 0.38
                    {
                        looks_like_c_clef_left = true;
                    }
                }
            }

            let trimmed = trim_non_staff_ink_box(
                &no_staff,
                width,
                height,
                grp_min_x as f64,
                ((geom.lines[0] - g * 1.75).floor()).max(grp_min_y as f64),
                grp_max_x as f64,
                ((geom.lines[4] + g * 1.75).ceil()).min(grp_max_y as f64),
            );
            let (bx0, bx1, by0, by1) = match trimmed {
                Some(tb) => (tb.x0, tb.x1, tb.y0, tb.y1),
                None => (grp_min_x, grp_max_x, grp_min_y, grp_max_y),
            };

            detected_clef =
                classify_clef_group(&no_staff, width, height, &geom, bx0, bx1, by0, by1);
            x = js_round((bx0 + bx1) as f64 / 2.0);
            clef_width = js_round(g * 1.6).max(js_round((bx1 - bx0 + 1) as f64));

            match detected_clef {
                ClefType::Alto => {
                    y_top = (by0 as f64).min(js_round(geom.lines[0]));
                    y_bottom = (by1 as f64).max(js_round(geom.lines[4]));
                }
                ClefType::Bass => {
                    y_top = (by0 as f64).min(js_round(geom.lines[0]));
                    y_bottom = (by1 as f64)
                        .max(js_round(geom.lines[3] + g * 0.2))
                        .min(js_round(geom.lines[4] + g * 0.2));
                }
                ClefType::Treble => {
                    y_top = by0 as f64;
                    y_bottom = by1 as f64;
                }
            }
        }

        clefs.push(GuidedClefItem {
            system_id: sys.id.clone(),
            clef: detected_clef,
            x,
            y_top,
            y_bottom,
            width: Some(clef_width),
        });
    }

    clefs
}

#[derive(Debug, Clone)]
struct HeaderColumnStack {
    comps: Vec<ComponentBox>,
    min_x: i32,
    max_x: i32,
    min_y: i32,
    max_y: i32,
    total_w: i32,
    total_h: i32,
}

struct TimeSigCandidate {
    ts: GuidedTimeSignature,
    margin: f64,
}

struct SystemHeaderSegmentation {
    clef_end_x: f64,
    first_bar_x: f64,
    time_sig_candidate: Option<TimeSigCandidate>,
    key_end_limit_x: f64,
}

fn get_header_clef_end_x(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    first_bar: f64,
    sys_clef: Option<&GuidedClefItem>,
) -> f64 {
    let geom = get_system_geometry_at_x(sys, sys.left_x);
    let g = geom.line_gap;
    let clusters = find_header_clusters(no_staff, width, height, sys, first_bar);
    let clef_cluster = match sys_clef {
        Some(sc) => clusters
            .iter()
            .find(|c| sc.x >= (c.min_x as f64) - g * 0.5 && sc.x <= (c.max_x as f64) + g * 0.5),
        None => clusters.first(),
    };

    if let Some(sc) = sys_clef {
        let base = if let Some(w) = sc.width {
            if w != 0.0 {
                sc.x + w / 2.0 + 2.0
            } else if let Some(cc) = clef_cluster {
                (sc.x + g * 1.5).min(cc.max_x as f64 + 2.0)
            } else {
                sc.x + g * 1.15
            }
        } else if let Some(cc) = clef_cluster {
            (sc.x + g * 1.5).min(cc.max_x as f64 + 2.0)
        } else {
            sc.x + g * 1.15
        };
        js_round(sys.left_x + g * 1.6).max(js_round(base))
    } else if let Some(cc) = clef_cluster {
        if (cc.min_x as f64) <= sys.left_x + g * 4.5 {
            js_round(cc.max_x as f64 + 2.0)
        } else {
            js_round(sys.left_x + g * 2.4)
        }
    } else {
        js_round(sys.left_x + g * 2.4)
    }
}

fn group_header_column_stacks(
    comps: &[ComponentBox],
    sys: &GuidedStaffSystem,
) -> Vec<HeaderColumnStack> {
    let geom = get_system_geometry_at_x(sys, sys.left_x);
    let g = geom.line_gap;
    let mut raw_groups: Vec<Vec<ComponentBox>> = Vec::new();

    for &comp in comps {
        let w = comp.max_x - comp.min_x + 1;
        let h = comp.max_y - comp.min_y + 1;
        if w < 2 && h < 3 {
            continue;
        }
        if (comp.max_y as f64) < geom.top_y - g * 0.75
            || (comp.min_y as f64) > geom.bottom_y + g * 0.75
        {
            continue;
        }

        if let Some(grp) = raw_groups.iter_mut().find(|grp| {
            let g_min_x = grp.iter().map(|i| i.min_x).min().unwrap_or(0);
            let g_max_x = grp.iter().map(|i| i.max_x).max().unwrap_or(0);
            g_max_x.min(comp.max_x) >= g_min_x.max(comp.min_x) - 1
        }) {
            grp.push(comp);
        } else {
            raw_groups.push(vec![comp]);
        }
    }

    let mut stacks: Vec<HeaderColumnStack> = raw_groups
        .into_iter()
        .map(|grp| {
            let min_x = grp.iter().map(|c| c.min_x).min().unwrap_or(0);
            let max_x = grp.iter().map(|c| c.max_x).max().unwrap_or(0);
            let min_y = grp.iter().map(|c| c.min_y).min().unwrap_or(0);
            let max_y = grp.iter().map(|c| c.max_y).max().unwrap_or(0);
            HeaderColumnStack {
                comps: grp,
                min_x,
                max_x,
                min_y,
                max_y,
                total_w: max_x - min_x + 1,
                total_h: max_y - min_y + 1,
            }
        })
        .collect();

    stacks.sort_by(|a, b| a.min_x.cmp(&b.min_x).then_with(|| a.min_y.cmp(&b.min_y)));
    stacks
}

#[derive(Clone, Copy)]
enum DigitRole {
    Numerator,
    Denominator,
}

fn classify_time_sig_digit(
    no_staff: &[u8],
    width: u32,
    _height: u32,
    box_rect: &TrimmedInkBox,
    role: DigitRole,
) -> (u8, f64) {
    let w_box = ((box_rect.x1 - box_rect.x0 + 1) as f64).max(1.0);
    let h_box = ((box_rect.y1 - box_rect.y0 + 1) as f64).max(1.0);
    let wu = width as usize;

    let density = |nx0: f64, ny0: f64, nx1: f64, ny1: f64| -> f64 {
        let sx = box_rect
            .x0
            .max(box_rect.x1.min((box_rect.x0 as f64 + nx0 * (w_box - 1.0)).floor() as i32));
        let ex = sx
            .max(box_rect.x1.min((box_rect.x0 as f64 + nx1 * (w_box - 1.0)).ceil() as i32));
        let sy = box_rect
            .y0
            .max(box_rect.y1.min((box_rect.y0 as f64 + ny0 * (h_box - 1.0)).floor() as i32));
        let ey = sy
            .max(box_rect.y1.min((box_rect.y0 as f64 + ny1 * (h_box - 1.0)).ceil() as i32));
        let mut total = 0usize;
        let mut ink = 0usize;
        for y in sy..=ey {
            let off = (y as usize) * wu;
            for x in sx..=ex {
                total += 1;
                if no_staff[off + x as usize] == 1 {
                    ink += 1;
                }
            }
        }
        if total > 0 {
            ink as f64 / total as f64
        } else {
            0.0
        }
    };

    let max_row_ink = |ny0: f64, ny1: f64, nx0: f64, nx1: f64| -> f64 {
        let sx = box_rect
            .x0
            .max(box_rect.x1.min((box_rect.x0 as f64 + nx0 * (w_box - 1.0)).floor() as i32));
        let ex = sx
            .max(box_rect.x1.min((box_rect.x0 as f64 + nx1 * (w_box - 1.0)).ceil() as i32));
        let sy = box_rect
            .y0
            .max(box_rect.y1.min((box_rect.y0 as f64 + ny0 * (h_box - 1.0)).floor() as i32));
        let ey = sy
            .max(box_rect.y1.min((box_rect.y0 as f64 + ny1 * (h_box - 1.0)).ceil() as i32));
        let span = ((ex - sx + 1) as f64).max(1.0);
        let mut best = 0.0f64;
        for y in sy..=ey {
            let off = (y as usize) * wu;
            let mut ink = 0usize;
            for x in sx..=ex {
                if no_staff[off + x as usize] == 1 {
                    ink += 1;
                }
            }
            let r = ink as f64 / span;
            if r > best {
                best = r;
            }
        }
        best
    };

    let max_col_vert_span = |nx0: f64, nx1: f64| -> f64 {
        let sx = box_rect
            .x0
            .max(box_rect.x1.min((box_rect.x0 as f64 + nx0 * (w_box - 1.0)).floor() as i32));
        let ex = sx
            .max(box_rect.x1.min((box_rect.x0 as f64 + nx1 * (w_box - 1.0)).ceil() as i32));
        let mut best_run = 0usize;
        for x in sx..=ex {
            let mut run = 0usize;
            let mut gap = 0usize;
            for y in box_rect.y0..=box_rect.y1 {
                if no_staff[(y as usize) * wu + x as usize] == 1 {
                    run += 1 + gap;
                    gap = 0;
                    if run > best_run {
                        best_run = run;
                    }
                } else if run > 0 && gap < 2 {
                    gap += 1;
                } else {
                    run = 0;
                    gap = 0;
                }
            }
        }
        best_run as f64 / h_box
    };

    let top_left = density(0.0, 0.02, 0.38, 0.28);
    let mid_left_waist = density(0.0, 0.32, 0.34, 0.62);
    let mid_left_cross = density(0.0, 0.48, 0.42, 0.76);
    let mid_left_full = density(0.0, 0.24, 0.38, 0.76);
    let bot_left = density(0.0, 0.78, 0.38, 0.98);
    let bot_full = density(0.04, 0.80, 0.96, 0.98);
    let top_right = density(0.55, 0.05, 0.96, 0.40);
    let mid_right = density(0.55, 0.48, 0.96, 0.76);
    let lower_mid_right = density(0.62, 0.56, 0.98, 0.82);
    let bot_right = density(0.55, 0.62, 0.96, 0.96);
    let crossbar_span = max_row_ink(0.50, 0.78, 0.04, 0.94);
    let right_stem_span = max_col_vert_span(0.42, 0.88);

    let score4 = if bot_left < 0.14 {
        3.2
    } else if bot_left < 0.22 {
        1.4
    } else {
        -3.2
    } + if top_left < 0.24 { 2.0 } else { -1.0 }
        + if crossbar_span >= 0.62 {
            2.6
        } else if crossbar_span >= 0.48 {
            1.2
        } else {
            -1.2
        }
        + if mid_left_cross > bot_left * 1.7 + 0.06 {
            2.2
        } else {
            0.0
        }
        + if right_stem_span >= 0.70 { 2.0 } else { 0.0 };

    let score2 = if bot_full >= 0.42 && bot_left >= 0.28 {
        3.0
    } else {
        -2.6
    } + if top_left >= 0.15 && mid_right < 0.24 {
        2.0
    } else {
        0.0
    } + if lower_mid_right < 0.20 {
        1.8
    } else if lower_mid_right >= 0.30 {
        -2.6
    } else {
        0.0
    } + if bot_left > bot_right + 0.16 {
        1.4
    } else {
        0.0
    } + if crossbar_span >= 0.68 && bot_left < 0.18 {
        -2.0
    } else {
        0.0
    };

    #[derive(Clone, Copy)]
    struct Cand {
        digit: u8,
        score: f64,
    }

    match role {
        DigitRole::Denominator => {
            let top_center = density(0.32, 0.15, 0.68, 0.36);
            let bot_center = density(0.32, 0.62, 0.68, 0.84);
            let score8 =
                if top_left >= 0.20 && top_right >= 0.20 && bot_left >= 0.20 && bot_right >= 0.20
                {
                    3.2
                } else {
                    -1.5
                } + if top_center < 0.36 && bot_center < 0.36 {
                    1.6
                } else {
                    0.0
                } + if bot_left < 0.14 { -3.0 } else { 0.0 };

            let mut cands = [
                Cand {
                    digit: 4,
                    score: score4,
                },
                Cand {
                    digit: 2,
                    score: score2,
                },
                Cand {
                    digit: 8,
                    score: score8,
                },
            ];
            cands.sort_by(|a, b| b.score.total_cmp(&a.score));
            (cands[0].digit, cands[0].score - cands[1].score)
        }
        DigitRole::Numerator => {
            let score3 = if top_left >= 0.14 && bot_left >= 0.14 {
                2.4
            } else {
                0.0
            } + if mid_left_waist < top_left.min(bot_left) * 0.82 {
                2.4
            } else {
                -0.8
            } + if top_right >= 0.20 && bot_right >= 0.20 {
                1.8
            } else {
                0.0
            } + if lower_mid_right >= 0.28 { 2.2 } else { 0.0 }
                + if bot_left >= 0.16 && crossbar_span < 0.56 {
                    1.4
                } else {
                    0.0
                }
                + if bot_left < 0.12 && mid_left_cross > 0.18 {
                    -3.2
                } else {
                    0.0
                };

            let score6 = if mid_left_full >= 0.26
                && bot_left >= 0.22
                && bot_right >= 0.22
                && top_right < 0.28
            {
                3.4
            } else {
                -1.5
            } + if crossbar_span >= 0.62 && bot_left < 0.16 {
                -3.0
            } else {
                0.0
            };

            let mut cands = [
                Cand {
                    digit: 4,
                    score: score4,
                },
                Cand {
                    digit: 3,
                    score: score3,
                },
                Cand {
                    digit: 2,
                    score: score2,
                },
                Cand {
                    digit: 6,
                    score: score6,
                },
            ];
            cands.sort_by(|a, b| b.score.total_cmp(&a.score));
            (cands[0].digit, cands[0].score - cands[1].score)
        }
    }
}

fn classify_time_sig_stack(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    stack: &HeaderColumnStack,
) -> Option<TimeSigCandidate> {
    let min_x = stack.min_x;
    let max_x = stack.max_x;
    let min_y = stack.min_y;
    let max_y = stack.max_y;
    let total_w = stack.total_w as f64;
    let total_h = stack.total_h as f64;
    let local_geom = get_system_geometry_at_x(sys, (min_x + max_x) as f64 / 2.0);
    let lg = local_geom.line_gap;

    // Case 1: Stacked two-digit time signature
    if total_h >= lg * 2.65 && total_h <= lg * 4.85 && total_w >= lg * 0.55 && total_w <= lg * 3.1
    {
        let top_box = trim_non_staff_ink_box(
            no_staff,
            width,
            height,
            min_x as f64,
            local_geom.lines[0] - lg * 0.45,
            max_x as f64,
            local_geom.lines[2] - 1.0,
        );
        let bot_box = trim_non_staff_ink_box(
            no_staff,
            width,
            height,
            min_x as f64,
            local_geom.lines[2] + 1.0,
            max_x as f64,
            local_geom.lines[4] + lg * 0.45,
        );

        if let (Some(tb), Some(bb)) = (top_box, bot_box) {
            let u_h = (tb.y1 - tb.y0 + 1) as f64;
            let u_w = (tb.x1 - tb.x0 + 1) as f64;
            let l_h = (bb.y1 - bb.y0 + 1) as f64;
            let l_w = (bb.x1 - bb.x0 + 1) as f64;

            let mid_band = count_region_ink(
                no_staff,
                width,
                height,
                min_x as f64,
                local_geom.lines[2] - 2.0,
                max_x as f64,
                local_geom.lines[2] + 2.0,
            );
            let mid_r = if mid_band.total > 0 {
                mid_band.ink as f64 / mid_band.total as f64
            } else {
                1.0
            };
            let top_r = tb.ink as f64 / (u_w * u_h).max(1.0);
            let bot_r = bb.ink as f64 / (l_w * l_h).max(1.0);

            if u_h >= lg * 1.12
                && l_h >= lg * 1.12
                && u_w >= lg * 0.42
                && l_w >= lg * 0.42
                && top_r >= 0.14
                && bot_r >= 0.14
                && top_r <= 0.78
                && bot_r <= 0.78
                && (mid_r < top_r.min(bot_r) * 0.78 || (u_h <= lg * 2.25 && l_h <= lg * 2.25))
            {
                let (num_digit, num_margin) =
                    classify_time_sig_digit(no_staff, width, height, &tb, DigitRole::Numerator);
                let (den_digit, _) =
                    classify_time_sig_digit(no_staff, width, height, &bb, DigitRole::Denominator);
                return Some(TimeSigCandidate {
                    ts: GuidedTimeSignature {
                        system_id: Some(sys.id.clone()),
                        beats: num_digit,
                        beat_type: den_digit,
                        x: js_round((min_x + max_x) as f64 / 2.0),
                        y_top: js_round(local_geom.top_y),
                        y_bottom: js_round(local_geom.bottom_y),
                        width: None,
                        detected_by: TimeSignatureDetectedBy::HeaderCv,
                        cleared: None,
                    },
                    margin: num_margin,
                });
            }
        }
    }

    // Case 2: Common Time (C = 4/4) or Cut Time (C| = 2/2)
    if stack.comps.len() == 1
        && total_h >= lg * 1.55
        && total_h <= lg * 3.25
        && total_w >= lg * 0.72
        && total_w <= lg * 2.4
        && (min_y as f64) >= local_geom.lines[0] - lg * 0.25
        && (max_y as f64) <= local_geom.lines[4] + lg * 0.25
    {
        if let Some(c_box) = trim_non_staff_ink_box(
            no_staff,
            width,
            height,
            min_x as f64,
            min_y as f64,
            max_x as f64,
            max_y as f64,
        ) {
            let cw = (c_box.x1 - c_box.x0 + 1) as f64;
            let ch = (c_box.y1 - c_box.y0 + 1) as f64;
            let bx0 = c_box.x0 as f64;
            let by0 = c_box.y0 as f64;
            let bx1 = c_box.x1 as f64;
            let by1 = c_box.y1 as f64;

            let left_arc = count_region_ink(
                no_staff,
                width,
                height,
                bx0,
                by0 + ch * 0.15,
                bx0 + cw * 0.45,
                by0 + ch * 0.85,
            );
            let mid_right_gap = count_region_ink(
                no_staff,
                width,
                height,
                bx0 + cw * 0.56,
                by0 + ch * 0.34,
                bx1,
                by0 + ch * 0.66,
            );
            let top_right = count_region_ink(
                no_staff,
                width,
                height,
                bx0 + cw * 0.5,
                by0,
                bx1,
                by0 + ch * 0.32,
            );
            let bot_right = count_region_ink(
                no_staff,
                width,
                height,
                bx0 + cw * 0.5,
                by0 + ch * 0.68,
                bx1,
                by1,
            );
            let left_r = if left_arc.total > 0 {
                left_arc.ink as f64 / left_arc.total as f64
            } else {
                0.0
            };
            let mid_right_r = if mid_right_gap.total > 0 {
                mid_right_gap.ink as f64 / mid_right_gap.total as f64
            } else {
                1.0
            };
            let tr_r = if top_right.total > 0 {
                top_right.ink as f64 / top_right.total as f64
            } else {
                0.0
            };
            let br_r = if bot_right.total > 0 {
                bot_right.ink as f64 / bot_right.total as f64
            } else {
                0.0
            };

            if left_r >= 0.26 && mid_right_r <= 0.15 && (tr_r >= 0.14 || br_r >= 0.14) {
                let mut has_cut_bar = false;
                let cx_start = ((bx0 + cw * 0.36).floor() as i32).max(0);
                let cx_end = ((bx0 + cw * 0.64).ceil() as i32).min(width as i32 - 1);
                let wu = width as usize;
                for cx in cx_start..=cx_end {
                    let mut col_ink = 0usize;
                    for cy in c_box.y0..=c_box.y1 {
                        if no_staff[(cy as usize) * wu + cx as usize] == 1 {
                            col_ink += 1;
                        }
                    }
                    if (col_ink as f64) / ch >= 0.82 {
                        has_cut_bar = true;
                        break;
                    }
                }
                return Some(TimeSigCandidate {
                    ts: GuidedTimeSignature {
                        system_id: Some(sys.id.clone()),
                        beats: if has_cut_bar { 2 } else { 4 },
                        beat_type: if has_cut_bar { 2 } else { 4 },
                        x: js_round((min_x + max_x) as f64 / 2.0),
                        y_top: js_round(local_geom.top_y),
                        y_bottom: js_round(local_geom.bottom_y),
                        width: None,
                        detected_by: TimeSignatureDetectedBy::HeaderCv,
                        cleared: None,
                    },
                    margin: 3.0,
                });
            }
        }
    }

    None
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum KeyAccidentalShape {
    Sharp,
    Flat,
    Unknown,
}

fn classify_key_accidental_shape(
    no_staff: &[u8],
    width: u32,
    height: u32,
    comp: &ComponentBox,
    g: f64,
    line_thick: f64,
) -> KeyAccidentalShape {
    let w = comp.max_x - comp.min_x + 1;
    let h = comp.max_y - comp.min_y + 1;
    let wf = w as f64;
    let hf = h as f64;
    if wf < (2.0f64).max(g * 0.2) || hf < g * 0.95 || hf > g * 2.9 {
        return KeyAccidentalShape::Unknown;
    }

    let fill_ratio = (comp.area as f64) / (wf * hf).max(1.0);
    if !(0.14..=0.78).contains(&fill_ratio) {
        return KeyAccidentalShape::Unknown;
    }

    let mid_y = (comp.min_y + comp.max_y) as f64 / 2.0;
    let upper = count_region_ink(
        no_staff,
        width,
        height,
        comp.min_x as f64,
        comp.min_y as f64,
        comp.max_x as f64,
        mid_y,
    );
    let lower = count_region_ink(
        no_staff,
        width,
        height,
        comp.min_x as f64,
        mid_y,
        comp.max_x as f64,
        comp.max_y as f64,
    );
    let u_r = if upper.total > 0 {
        upper.ink as f64 / upper.total as f64
    } else {
        0.0
    };
    let l_r = if lower.total > 0 {
        lower.ink as f64 / lower.total as f64
    } else {
        0.0
    };

    let top_right = count_region_ink(
        no_staff,
        width,
        height,
        comp.min_x as f64 + wf * 0.42,
        comp.min_y as f64,
        comp.max_x as f64,
        comp.min_y as f64 + hf * 0.44,
    );
    let tr_r = if top_right.total > 0 {
        top_right.ink as f64 / top_right.total as f64
    } else {
        0.0
    };

    let max_gap = ((line_thick + 1.0).ceil() as usize).max(2);
    let w_usize = w as usize;
    let mut col_runs = vec![0.0f64; w_usize];
    let wu = width as usize;
    let img_w = width as i32;
    let img_h = height as i32;

    for (lx, col_run) in col_runs.iter_mut().enumerate() {
        let x = comp.min_x + lx as i32;
        if x < 0 || x >= img_w {
            continue;
        }
        let mut best_run = 0usize;
        let mut cur_run = 0usize;
        let mut gap = 0usize;
        let mut started = false;
        let ys = comp.min_y.max(0);
        let ye = comp.max_y.min(img_h - 1);
        for y in ys..=ye {
            if no_staff[(y as usize) * wu + x as usize] == 1 {
                if !started {
                    started = true;
                    cur_run = 1;
                } else {
                    cur_run += 1 + gap;
                }
                gap = 0;
                if cur_run > best_run {
                    best_run = cur_run;
                }
            } else if started {
                gap += 1;
                if gap > max_gap {
                    started = false;
                    cur_run = 0;
                    gap = 0;
                }
            }
        }
        *col_run = best_run as f64 / hf;
    }

    let left_cols_end = ((wf * 0.36).ceil() as usize).max(1).min(w_usize);
    let mut left_stem_run = 0.0f64;
    let mut left_stem_x = 0usize;
    for (lx, &run_val) in col_runs[..left_cols_end].iter().enumerate() {
        if run_val > left_stem_run {
            left_stem_run = run_val;
            left_stem_x = lx;
        }
    }

    let right_cols_start = (left_stem_x + 2)
        .max((wf * 0.48).floor() as usize)
        .min(w_usize.saturating_sub(1));
    let mut right_stem_run = 0.0f64;
    for &run_val in &col_runs[right_cols_start..w_usize] {
        if run_val > right_stem_run {
            right_stem_run = run_val;
        }
    }

    if wf <= g * 1.18
        && left_stem_run >= 0.5
        && ((l_r > u_r * 1.24 && tr_r <= 0.22) || (tr_r <= 0.12 && l_r >= u_r * 1.02))
    {
        return KeyAccidentalShape::Flat;
    }

    if wf >= (4.0f64).max(g * 0.36)
        && wf <= g * 1.48
        && left_stem_run >= 0.42
        && right_stem_run >= 0.42
        && u_r >= 0.12
        && l_r >= 0.12
        && u_r.max(l_r) <= u_r.min(l_r) * 2.15
        && tr_r >= 0.12
    {
        return KeyAccidentalShape::Sharp;
    }

    KeyAccidentalShape::Unknown
}

fn segment_guided_system_header(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    barlines: &[GuidedBarline],
    sys_clef: Option<&GuidedClefItem>,
) -> SystemHeaderSegmentation {
    let geom = get_system_geometry_at_x(sys, sys.left_x);
    let g = geom.line_gap;
    let first_bar_x = barlines
        .iter()
        .filter(|b| b.system_id == sys.id && b.x > sys.left_x + g * 3.0)
        .map(|b| b.x)
        .min_by(|a, b| a.total_cmp(b))
        .unwrap_or(sys.right_x);

    let clef_end_x = get_header_clef_end_x(no_staff, width, height, sys, first_bar_x, sys_clef);
    let scan_x1 = (first_bar_x - 2.0).min(js_round(sys.left_x + g * 14.5));
    let roi_y0 = (geom.top_y - g * 1.2).floor().max(0.0);
    let roi_y1 = (geom.bottom_y + g * 1.2)
        .ceil()
        .min((height.saturating_sub(1)) as f64);

    let raw_comps = extract_header_components_2d(
        no_staff,
        width,
        height,
        clef_end_x,
        scan_x1,
        roi_y0,
        roi_y1,
        (js_round(g * 0.45) as usize).max(5),
    );
    let stacks = group_header_column_stacks(&raw_comps, sys);

    let mut time_sig_stack: Option<HeaderColumnStack> = None;
    let mut time_sig_candidate: Option<TimeSigCandidate> = None;

    for stack in &stacks {
        if let Some(ts_cand) = classify_time_sig_stack(no_staff, width, height, sys, stack) {
            time_sig_stack = Some(stack.clone());
            time_sig_candidate = Some(ts_cand);
            break;
        }
    }

    let key_end_limit_x = match &time_sig_stack {
        Some(ts_stack) => clef_end_x.max((ts_stack.min_x - 2) as f64),
        None => first_bar_x - 2.0,
    };

    SystemHeaderSegmentation {
        clef_end_x,
        first_bar_x,
        time_sig_candidate,
        key_end_limit_x,
    }
}

pub fn detect_guided_key_signatures(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    clefs: &[GuidedClefItem],
) -> KeySignatureResult {
    if width == 0 || height == 0 || bin.len() < (width as usize) * (height as usize) {
        return KeySignatureResult {
            key_fifths: 0,
            key_boxes: Vec::new(),
        };
    }

    let no_staff = remove_staff_lines_for_guided_systems(bin, width, height, systems);
    let mut key_fifths: i8 = 0;
    let mut key_boxes: Vec<GuidedKeySignatureBox> = Vec::with_capacity(systems.len());

    for (sys_idx, sys) in systems.iter().enumerate() {
        let geom = get_system_geometry_at_x(sys, sys.left_x);
        let g = geom.line_gap;
        let line_thick = if sys.line_thickness > 0.0 {
            sys.line_thickness
        } else {
            2.0
        };
        let sys_clef = clefs.iter().find(|c| c.system_id == sys.id);

        let header = segment_guided_system_header(&no_staff, width, height, sys, barlines, sys_clef);
        let scan_x0 = header.clef_end_x;
        let scan_x1 = header.key_end_limit_x;
        let roi_y0 = (geom.top_y - g * 1.2).floor().max(0.0);
        let roi_y1 = (geom.bottom_y + g * 1.2).ceil().min((height - 1) as f64);

        let raw_comps = if scan_x1 > scan_x0 {
            extract_header_components_2d(
                &no_staff,
                width,
                height,
                scan_x0,
                scan_x1,
                roi_y0,
                roi_y1,
                (js_round(g * 0.45) as usize).max(5),
            )
        } else {
            Vec::new()
        };

        let mut merged_comps: Vec<ComponentBox> = Vec::new();
        let mut consumed = vec![false; raw_comps.len()];
        for i in 0..raw_comps.len() {
            if consumed[i] {
                continue;
            }
            let mut cur = raw_comps[i];
            consumed[i] = true;
            let cur_h = (cur.max_y - cur.min_y + 1) as f64;
            let cur_w = (cur.max_x - cur.min_x + 1) as f64;
            let cur_cy = (cur.min_y + cur.max_y) as f64 / 2.0;

            if cur_w <= g * 0.65 && cur_h >= g * 0.85 && cur_h <= g * 2.8 {
                for j in (i + 1)..raw_comps.len() {
                    if consumed[j] {
                        continue;
                    }
                    let nxt = raw_comps[j];
                    if ((nxt.min_x - cur.max_x) as f64) > g * 0.62 {
                        break;
                    }
                    let nxt_h = (nxt.max_y - nxt.min_y + 1) as f64;
                    let nxt_w = (nxt.max_x - nxt.min_x + 1) as f64;
                    let nxt_cy = (nxt.min_y + nxt.max_y) as f64 / 2.0;

                    let is_small_bridge = nxt_w <= g * 0.65
                        && nxt_h <= g * 0.8
                        && (nxt.min_y as f64) >= (cur.min_y as f64) - g * 0.25
                        && (nxt.max_y as f64) <= (cur.max_y as f64) + g * 0.25;
                    let is_mate_stem = nxt_w <= g * 0.42
                        && nxt_h >= g * 0.85
                        && nxt_h <= g * 2.8
                        && (nxt_cy - cur_cy).abs() <= g * 0.35
                        && ((nxt.max_x - cur.min_x) as f64) <= g * 1.25;

                    if is_small_bridge || is_mate_stem {
                        cur = ComponentBox {
                            min_x: cur.min_x.min(nxt.min_x),
                            max_x: cur.max_x.max(nxt.max_x),
                            min_y: cur.min_y.min(nxt.min_y),
                            max_y: cur.max_y.max(nxt.max_y),
                            area: cur.area + nxt.area,
                        };
                        consumed[j] = true;
                        if is_mate_stem {
                            break;
                        }
                    }
                }
            }
            merged_comps.push(cur);
        }

        let mut key_start = js_round(match sys_clef {
            Some(sc) => (sys.left_x + g * 2.2).max(
                sc.x + match sc.width {
                    Some(w) if w != 0.0 => w / 2.0 + 2.0,
                    _ => g * 1.25,
                },
            ),
            None => sys.left_x + g * 2.6,
        });
        let mut key_end = key_start;
        let mut sharp_count = 0i8;
        let mut flat_count = 0i8;
        let mut polarity: Option<KeyAccidentalShape> = None;
        let mut found_any_acc = false;

        for c in &merged_comps {
            if sharp_count + flat_count >= 7 {
                break;
            }
            if (c.max_x as f64) > header.key_end_limit_x + 1.0 {
                break;
            }
            if found_any_acc && ((c.min_x as f64) - key_end) > g * 2.4 {
                break;
            }

            let w = (c.max_x - c.min_x + 1) as f64;
            let h = (c.max_y - c.min_y + 1) as f64;

            if h < g * 0.85 || c.area < (js_round(g * 0.8) as usize).max(8) {
                continue;
            }

            if w >= (2.0f64).max(g * 0.2) && w <= g * 1.48 && h >= g * 0.95 && h <= g * 2.9 {
                let shape = classify_key_accidental_shape(&no_staff, width, height, c, g, line_thick);
                if shape == KeyAccidentalShape::Unknown {
                    if found_any_acc {
                        break;
                    }
                    continue;
                }
                if let Some(pol) = polarity {
                    if shape != pol {
                        break;
                    }
                }
                polarity = Some(shape);
                if !found_any_acc {
                    key_start = (c.min_x - 2) as f64;
                    found_any_acc = true;
                }
                key_end = key_end.max((c.max_x + 2) as f64);
                if shape == KeyAccidentalShape::Flat {
                    flat_count += 1;
                } else {
                    sharp_count += 1;
                }
            } else if w > g * 1.48
                && w <= g * 3.1
                && h >= g * 1.0
                && h <= g * 2.95
                && !((c.min_y as f64) <= geom.lines[0] + g * 0.5
                    && (c.max_y as f64) >= geom.lines[4] - g * 0.5)
            {
                let mid_x = js_round((c.min_x + c.max_x) as f64 / 2.0) as i32;
                let left_half = ComponentBox {
                    min_x: c.min_x,
                    max_x: mid_x,
                    min_y: c.min_y,
                    max_y: c.max_y,
                    area: count_region_ink(
                        &no_staff,
                        width,
                        height,
                        c.min_x as f64,
                        c.min_y as f64,
                        mid_x as f64,
                        c.max_y as f64,
                    )
                    .ink,
                };
                let right_half = ComponentBox {
                    min_x: mid_x + 1,
                    max_x: c.max_x,
                    min_y: c.min_y,
                    max_y: c.max_y,
                    area: count_region_ink(
                        &no_staff,
                        width,
                        height,
                        (mid_x + 1) as f64,
                        c.min_y as f64,
                        c.max_x as f64,
                        c.max_y as f64,
                    )
                    .ink,
                };
                let ls =
                    classify_key_accidental_shape(&no_staff, width, height, &left_half, g, line_thick);
                let rs = classify_key_accidental_shape(
                    &no_staff,
                    width,
                    height,
                    &right_half,
                    g,
                    line_thick,
                );
                let mut matched = Vec::new();
                if ls != KeyAccidentalShape::Unknown {
                    matched.push(ls);
                }
                if rs != KeyAccidentalShape::Unknown {
                    matched.push(rs);
                }
                if matched.is_empty() {
                    if found_any_acc {
                        break;
                    }
                    continue;
                }
                if let Some(pol) = polarity {
                    if matched.iter().any(|&m| m != pol) {
                        break;
                    }
                }
                let group_pol = matched[0];
                if !matched.iter().all(|&m| m == group_pol) {
                    break;
                }
                polarity = Some(group_pol);
                if !found_any_acc {
                    key_start = (c.min_x - 2) as f64;
                    found_any_acc = true;
                }
                key_end = key_end.max((c.max_x + 2) as f64);
                let add_count = (matched.len() as i8).min(7 - (sharp_count + flat_count));
                if group_pol == KeyAccidentalShape::Flat {
                    flat_count += add_count;
                } else {
                    sharp_count += add_count;
                }
            } else if found_any_acc {
                break;
            }
        }

        let mut sys_fifths: i8 = 0;
        if sharp_count > 0 && flat_count == 0 {
            sys_fifths = sharp_count.min(7);
        } else if flat_count > 0 && sharp_count == 0 {
            sys_fifths = -(flat_count.min(7));
        }

        if sys_idx == 0 {
            key_fifths = sys_fifths;
        }

        let max_allowed_end_x = (key_start + 6.0).max(header.key_end_limit_x);
        let one_acc_span = js_round(g * 1.4);
        let min_span = if sys_fifths == 0 {
            js_round(one_acc_span / 2.0)
        } else {
            js_round(one_acc_span.max((sys_fifths.abs() as f64) * g * 0.85 + g * 0.55))
        };
        let desired_end_x = if sys_fifths == 0 {
            key_start + min_span
        } else {
            (key_start + min_span).max(key_end)
        };

        key_boxes.push(GuidedKeySignatureBox {
            system_id: sys.id.clone(),
            fifths: Some(sys_fifths),
            x: key_start,
            end_x: max_allowed_end_x.min(desired_end_x),
            y_top: js_round(geom.top_y - g * 0.5),
            y_bottom: js_round(geom.bottom_y + g * 0.5),
        });
    }

    KeySignatureResult {
        key_fifths,
        key_boxes,
    }
}

#[derive(Clone, Copy)]
struct MeterSpec {
    beats: u8,
    beat_type: u8,
}

fn compute_system_beat_sum_estimate(
    sys: &GuidedStaffSystem,
    barlines: &[GuidedBarline],
    noteheads: &[GuidedNotehead],
    rests: &[GuidedRest],
) -> Option<MeterSpec> {
    let g = get_system_geometry_at_x(sys, sys.left_x).line_gap;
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

    let mut sys_rests: Vec<&GuidedRest> = rests
        .iter()
        .filter(|r| r.system_id == sys.id)
        .collect();
    sys_rests.sort_by(|a, b| a.x.total_cmp(&b.x));

    let mut sums: Vec<f64> = Vec::new();
    let mut prev_x = sys.left_x;
    for bar in sys_bars {
        if bar.x - prev_x < g * 2.0 {
            prev_x = bar.x;
            continue;
        }
        let in_bar_notes: Vec<&&GuidedNotehead> = sys_notes
            .iter()
            .filter(|n| n.x >= prev_x && n.x <= bar.x)
            .collect();
        let in_bar_rests: Vec<&&GuidedRest> = sys_rests
            .iter()
            .filter(|r| r.x >= prev_x && r.x <= bar.x)
            .collect();
        if !in_bar_notes.is_empty() || !in_bar_rests.is_empty() {
            let sum: f64 = in_bar_notes.iter().map(|n| n.duration_beats).sum::<f64>()
                + in_bar_rests.iter().map(|r| r.duration_beats).sum::<f64>();
            sums.push(sum);
        }
        prev_x = bar.x;
    }

    if sums.len() < 2 {
        return None;
    }
    sums.sort_by(|a, b| a.total_cmp(b));
    let median = sums[sums.len() / 2];
    if (median - 3.0).abs() <= 0.25 {
        return Some(MeterSpec {
            beats: 3,
            beat_type: 4,
        });
    }
    if (median - 2.0).abs() <= 0.25 {
        return Some(MeterSpec {
            beats: 2,
            beat_type: 4,
        });
    }
    if (median - 4.0).abs() <= 0.25 {
        return Some(MeterSpec {
            beats: 4,
            beat_type: 4,
        });
    }
    if (median - 1.5).abs() <= 0.2 {
        return Some(MeterSpec {
            beats: 3,
            beat_type: 8,
        });
    }
    None
}

pub fn detect_guided_step10_time_signature(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    noteheads: &[GuidedNotehead],
    rests: &[GuidedRest],
    key_boxes: &[GuidedKeySignatureBox],
    clefs: &[GuidedClefItem],
) -> TimeSignatureResult {
    let fallback_ts = || GuidedTimeSignature {
        system_id: None,
        beats: 4,
        beat_type: 4,
        x: 60.0,
        y_top: 40.0,
        y_bottom: 100.0,
        width: None,
        detected_by: TimeSignatureDetectedBy::RhythmFallback,
        cleared: None,
    };

    if systems.is_empty() || width == 0 || height == 0 || bin.len() < (width as usize) * (height as usize)
    {
        return TimeSignatureResult {
            time_signature: fallback_ts(),
            time_signatures: Vec::new(),
        };
    }

    let no_staff = remove_staff_lines_for_guided_systems(bin, width, height, systems);

    let mut ordered_systems: Vec<&GuidedStaffSystem> = systems.iter().collect();
    ordered_systems.sort_by(|a, b| {
        let aa = a.accolade_index.unwrap_or(0);
        let ab = b.accolade_index.unwrap_or(0);
        if aa != ab {
            return aa.cmp(&ab);
        }
        let ta = a.track_index.unwrap_or(0);
        let tb = b.track_index.unwrap_or(0);
        if ta != tb {
            return ta.cmp(&tb);
        }
        a.left_top_y.total_cmp(&b.left_top_y)
    });

    let mut detected_by_sys_id: HashMap<String, GuidedTimeSignature> = HashMap::new();
    let mut active_meter = MeterSpec {
        beats: 4,
        beat_type: 4,
    };

    for (ordered_idx, sys) in ordered_systems.iter().enumerate() {
        let geom = get_system_geometry_at_x(sys, sys.left_x);
        let g = geom.line_gap;
        let sys_clef = clefs.iter().find(|c| c.system_id == sys.id);
        let sys_key_box = key_boxes.iter().find(|k| k.system_id == sys.id);

        let header =
            segment_guided_system_header(&no_staff, width, height, sys, barlines, sys_clef);
        let header_candidate = header.time_sig_candidate;
        let first_bar = header.first_bar_x;
        let key_end = match sys_key_box {
            Some(kb) if kb.fifths.unwrap_or(0) != 0 => {
                (kb.end_x - 1.0).min(header.key_end_limit_x)
            }
            _ => header.clef_end_x,
        };

        let beat_sum_best = compute_system_beat_sum_estimate(sys, barlines, noteheads, rests);
        if let Some(hc) = header_candidate {
            let mut resolved_ts = hc.ts;
            if let Some(bsb) = beat_sum_best {
                if hc.margin < 1.0 && bsb.beats != resolved_ts.beats {
                    resolved_ts.beats = bsb.beats;
                    resolved_ts.beat_type = bsb.beat_type;
                }
            }
            active_meter = MeterSpec {
                beats: resolved_ts.beats,
                beat_type: resolved_ts.beat_type,
            };
            detected_by_sys_id.insert(sys.id.clone(), resolved_ts);
            continue;
        }

        let fallback_x = (first_bar - 6.0).min(js_round(key_end + g * 1.4));
        if ordered_idx == 0 {
            let first_meter = beat_sum_best.unwrap_or(MeterSpec {
                beats: 4,
                beat_type: 4,
            });
            active_meter = first_meter;
            detected_by_sys_id.insert(
                sys.id.clone(),
                GuidedTimeSignature {
                    system_id: Some(sys.id.clone()),
                    beats: first_meter.beats,
                    beat_type: first_meter.beat_type,
                    x: js_round(sys.left_x + g * 1.5).max(fallback_x),
                    y_top: js_round(geom.top_y),
                    y_bottom: js_round(geom.bottom_y),
                    width: None,
                    detected_by: TimeSignatureDetectedBy::RhythmFallback,
                    cleared: None,
                },
            );
            continue;
        }

        let inherited_meter = beat_sum_best.unwrap_or(active_meter);
        active_meter = inherited_meter;
        detected_by_sys_id.insert(
            sys.id.clone(),
            GuidedTimeSignature {
                system_id: Some(sys.id.clone()),
                beats: inherited_meter.beats,
                beat_type: inherited_meter.beat_type,
                x: js_round(sys.left_x + g * 1.5).max(fallback_x),
                y_top: js_round(geom.top_y),
                y_bottom: js_round(geom.bottom_y),
                width: None,
                detected_by: TimeSignatureDetectedBy::Inherited,
                cleared: None,
            },
        );
    }

    let time_signatures: Vec<GuidedTimeSignature> = systems
        .iter()
        .filter_map(|sys| detected_by_sys_id.get(&sys.id).cloned())
        .collect();

    let primary = time_signatures
        .iter()
        .find(|ts| ts.detected_by == TimeSignatureDetectedBy::HeaderCv)
        .cloned()
        .or_else(|| time_signatures.first().cloned())
        .unwrap_or_else(fallback_ts);

    TimeSignatureResult {
        time_signature: primary,
        time_signatures,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::barlines::detect_guided_step2_barlines;
    use crate::staves::detect_initial_staff_systems;

    fn draw_staff(bin: &mut [u8], width: usize, x0: usize, x1: usize, top_y: usize, gap: usize) {
        for l in 0..5 {
            let y = top_y + l * gap;
            for x in x0..=x1 {
                bin[y * width + x] = 1;
            }
        }
    }

    fn fill_rect(bin: &mut [u8], width: usize, x0: usize, y0: usize, x1: usize, y1: usize) {
        for y in y0..=y1 {
            for x in x0..=x1 {
                bin[y * width + x] = 1;
            }
        }
    }

    #[test]
    fn detects_alto_clef_and_two_sharps_and_cut_time_c() {
        let width = 700usize;
        let height = 220usize;
        let mut bin = vec![0u8; width * height];
        // Staff top=60, gap=12 -> lines at 60, 72, 84, 96, 108
        draw_staff(&mut bin, width, 50, 650, 60, 12);

        // Alto clef at x=62..78 spanning lines[0]..lines[4] cleanly (2 vertical bars + right lobes)
        fill_rect(&mut bin, width, 62, 61, 64, 107);
        fill_rect(&mut bin, width, 67, 61, 68, 107);
        fill_rect(&mut bin, width, 71, 62, 77, 80);
        fill_rect(&mut bin, width, 71, 88, 77, 106);

        // Key signature: 1 sharp at x=94..104, y=54..70 (left stem, right stem, upper/lower ink)
        fill_rect(&mut bin, width, 95, 54, 96, 70);
        fill_rect(&mut bin, width, 101, 54, 102, 70);
        fill_rect(&mut bin, width, 93, 58, 104, 60);
        fill_rect(&mut bin, width, 93, 64, 104, 66);

        // Common time C at x=122..136, y=72..96
        fill_rect(&mut bin, width, 122, 73, 125, 95); // left arc
        fill_rect(&mut bin, width, 125, 72, 134, 75); // top
        fill_rect(&mut bin, width, 125, 93, 134, 96); // bottom

        // Barline at x=400
        fill_rect(&mut bin, width, 400, 60, 401, 108);

        let systems = detect_initial_staff_systems(&bin, width as u32, height as u32);
        assert_eq!(systems.len(), 1);
        let barlines = detect_guided_step2_barlines(&bin, width as u32, height as u32, &systems);
        let clefs = detect_guided_step8_clefs(&bin, width as u32, height as u32, &systems, &barlines);
        assert_eq!(clefs.len(), 1);
        assert_eq!(clefs[0].clef, ClefType::Alto);

        let key_res =
            detect_guided_key_signatures(&bin, width as u32, height as u32, &systems, &barlines, &clefs);
        assert_eq!(key_res.key_fifths, 1);

        let ts_res = detect_guided_step10_time_signature(
            &bin,
            width as u32,
            height as u32,
            &systems,
            &barlines,
            &[],
            &[],
            &key_res.key_boxes,
            &clefs,
        );
        assert_eq!(ts_res.time_signature.beats, 4);
        assert_eq!(ts_res.time_signature.beat_type, 4);
        assert_eq!(ts_res.time_signature.detected_by, TimeSignatureDetectedBy::HeaderCv);
    }

    #[test]
    fn detects_bass_clef_and_flat_key() {
        let width = 700usize;
        let height = 220usize;
        let mut bin = vec![0u8; width * height];
        draw_staff(&mut bin, width, 50, 650, 60, 12);

        // Bass clef: mostly in lines[0]..lines[2], bottom space 3..4 empty, two dots on right
        fill_rect(&mut bin, width, 62, 62, 74, 86);
        fill_rect(&mut bin, width, 76, 63, 79, 66); // dot 1
        fill_rect(&mut bin, width, 76, 75, 79, 78); // dot 2

        // 1 flat at x=96..103, y=70..92 (tall left stem + lower belly, empty top-right)
        fill_rect(&mut bin, width, 96, 70, 97, 92);
        fill_rect(&mut bin, width, 98, 82, 103, 91);

        let systems = detect_initial_staff_systems(&bin, width as u32, height as u32);
        let barlines = detect_guided_step2_barlines(&bin, width as u32, height as u32, &systems);
        let clefs = detect_guided_step8_clefs(&bin, width as u32, height as u32, &systems, &barlines);
        assert_eq!(clefs[0].clef, ClefType::Bass);

        let key_res =
            detect_guided_key_signatures(&bin, width as u32, height as u32, &systems, &barlines, &clefs);
        assert_eq!(key_res.key_fifths, -1);
    }
}
