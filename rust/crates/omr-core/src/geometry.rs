use std::collections::VecDeque;

use crate::preprocess::js_round;
use crate::types::{
    BeamSide, ClefType, GuidedClefItem, GuidedKeySignatureBox, GuidedNotehead, GuidedStaffSystem,
    LocalAccidental, NoteType, NoteheadFill, Pitch, PitchStep, StemDirection, StemSide,
    VoiceAssignment,
};

#[derive(Debug, Clone, PartialEq)]
pub struct SystemGeometry {
    pub top_y: f64,
    pub bottom_y: f64,
    pub line_gap: f64,
    pub lines: [f64; 5],
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ComponentBox {
    pub min_x: i32,
    pub max_x: i32,
    pub min_y: i32,
    pub max_y: i32,
    pub area: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RegionInk {
    pub ink: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TrimmedInkBox {
    pub x0: i32,
    pub y0: i32,
    pub x1: i32,
    pub y1: i32,
    pub ink: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VerticalRunStats {
    pub max_run: usize,
    pub bar_cols: usize,
    pub bar_clusters: usize,
}

pub fn get_system_geometry_at_x(sys: &GuidedStaffSystem, x: f64) -> SystemGeometry {
    let span = (sys.right_x - sys.left_x).max(1.0);
    let t = ((x - sys.left_x) / span).clamp(0.0, 1.0);
    let top_y = sys.left_top_y + (sys.right_top_y - sys.left_top_y) * t;
    let bottom_y = sys.left_bottom_y + (sys.right_bottom_y - sys.left_bottom_y) * t;
    let line_gap = ((bottom_y - top_y) / 4.0).max(4.0);
    let lines = [
        top_y,
        top_y + line_gap,
        top_y + line_gap * 2.0,
        top_y + line_gap * 3.0,
        bottom_y,
    ];
    SystemGeometry {
        top_y,
        bottom_y,
        line_gap,
        lines,
    }
}

pub fn y_to_staff_pos(sys: &GuidedStaffSystem, x: f64, y: f64) -> i32 {
    let geom = get_system_geometry_at_x(sys, x);
    let raw = js_round((geom.bottom_y - y) / (geom.line_gap / 2.0)) as i32;
    raw.clamp(-8, 16)
}

pub fn staff_pos_to_y(sys: &GuidedStaffSystem, x: f64, staff_pos: i32) -> f64 {
    let geom = get_system_geometry_at_x(sys, x);
    geom.bottom_y - (staff_pos as f64) * (geom.line_gap / 2.0)
}

const STEPS: [PitchStep; 7] = [
    PitchStep::C,
    PitchStep::D,
    PitchStep::E,
    PitchStep::F,
    PitchStep::G,
    PitchStep::A,
    PitchStep::B,
];

const SHARP_ORDER: [PitchStep; 7] = [
    PitchStep::F,
    PitchStep::C,
    PitchStep::G,
    PitchStep::D,
    PitchStep::A,
    PitchStep::E,
    PitchStep::B,
];

const FLAT_ORDER: [PitchStep; 7] = [
    PitchStep::B,
    PitchStep::E,
    PitchStep::A,
    PitchStep::D,
    PitchStep::G,
    PitchStep::C,
    PitchStep::F,
];

pub fn staff_pos_to_pitch(
    pos: i32,
    clef: ClefType,
    key_fifths: i8,
    local_accidental: LocalAccidental,
) -> Pitch {
    let base_diatonic = match clef {
        ClefType::Bass => 18,
        ClefType::Alto => 24,
        ClefType::Treble => 30,
    };
    let diatonic = base_diatonic + pos;
    let octave = diatonic.div_euclid(7) as i8;
    let step_idx = diatonic.rem_euclid(7) as usize;
    let step = STEPS[step_idx];

    let alter = match local_accidental {
        LocalAccidental::Sharp => 1,
        LocalAccidental::Flat => -1,
        LocalAccidental::Natural => 0,
        LocalAccidental::None => {
            if key_fifths > 0 {
                let count = (key_fifths as usize).min(7);
                if SHARP_ORDER[..count].contains(&step) {
                    1
                } else {
                    0
                }
            } else if key_fifths < 0 {
                let count = (key_fifths.unsigned_abs() as usize).min(7);
                if FLAT_ORDER[..count].contains(&step) {
                    -1
                } else {
                    0
                }
            } else {
                0
            }
        }
    };

    Pitch {
        step,
        alter: Some(alter),
        octave,
    }
}

pub fn derive_note_type(
    fill: NoteheadFill,
    stem_direction: StemDirection,
    beam_level: u8,
) -> NoteType {
    if fill == NoteheadFill::Hollow {
        return if stem_direction == StemDirection::None {
            NoteType::Whole
        } else {
            NoteType::Half
        };
    }
    match beam_level {
        4 => NoteType::SixtyFourth,
        3 => NoteType::ThirtySecond,
        2 => NoteType::Sixteenth,
        1 => NoteType::Eighth,
        _ => NoteType::Quarter,
    }
}

pub fn note_type_to_beats(note_type: NoteType, dots: u8) -> f64 {
    let mut b = match note_type {
        NoteType::Whole => 4.0,
        NoteType::Half => 2.0,
        NoteType::Quarter => 1.0,
        NoteType::Eighth => 0.5,
        NoteType::Sixteenth => 0.25,
        NoteType::ThirtySecond => 0.125,
        NoteType::SixtyFourth => 0.0625,
    };
    if dots == 1 {
        b *= 1.5;
    } else if dots == 2 {
        b *= 1.75;
    }
    b
}

pub fn get_system_voice_count(sys: Option<&GuidedStaffSystem>) -> u8 {
    match sys.and_then(|s| s.voice_count) {
        Some(4) => 4,
        Some(3) => 3,
        Some(2) => 2,
        _ => 1,
    }
}

pub fn get_notehead_voices(nh: &GuidedNotehead) -> Vec<u8> {
    if let Some(ref voices) = nh.voices {
        if !voices.is_empty() {
            let mut out: Vec<u8> = voices.clone();
            out.sort_unstable();
            out.dedup();
            return out;
        }
    }
    if let Some(ref voice) = nh.voice {
        match voice {
            VoiceAssignment::Both(s) if s == "both" => return vec![1, 2],
            VoiceAssignment::Single(2) => return vec![2],
            _ => {}
        }
    }
    if nh.stem_direction == StemDirection::Both {
        return vec![1, 2];
    }
    vec![1]
}

pub fn voices_to_legacy_voice(voices: &[u8]) -> VoiceAssignment {
    let has_up = voices.iter().any(|&v| v == 1 || v == 3);
    let has_down = voices.iter().any(|&v| v == 2 || v == 4);
    if has_up && has_down {
        VoiceAssignment::Both("both".to_string())
    } else if has_down {
        VoiceAssignment::Single(2)
    } else {
        VoiceAssignment::Single(1)
    }
}

pub fn get_notehead_stem_x(nh: &GuidedNotehead, side: BeamSide, line_gap: f64) -> f64 {
    let rx = (4.5f64).max(line_gap * 0.54);
    match side {
        BeamSide::Up => {
            if nh.up_stem_side == Some(StemSide::Left) {
                nh.x - rx * 0.9
            } else {
                nh.x + rx * 0.9
            }
        }
        BeamSide::Down => {
            if nh.down_stem_side == Some(StemSide::Right) {
                nh.x + rx * 0.9
            } else {
                nh.x - rx * 0.9
            }
        }
    }
}

pub fn get_system_key_fifths(
    system_id: &str,
    key_boxes: Option<&[GuidedKeySignatureBox]>,
    fallback_key_fifths: i8,
) -> i8 {
    if let Some(boxes) = key_boxes {
        if let Some(found) = boxes.iter().find(|kb| kb.system_id == system_id) {
            if let Some(fifths) = found.fifths {
                return fifths;
            }
        }
        if !boxes.is_empty() {
            return 0;
        }
    }
    fallback_key_fifths
}

pub fn resolve_single_voice_stem_direction(nh: &GuidedNotehead) -> StemDirection {
    if nh.fill == NoteheadFill::Hollow && nh.stem_direction == StemDirection::None {
        return StemDirection::None;
    }
    if matches!(
        nh.stem_direction,
        StemDirection::Up | StemDirection::Down | StemDirection::None
    ) {
        return nh.stem_direction;
    }
    let down_beam = nh.down_beam_level.unwrap_or(0);
    if down_beam > nh.beam_level {
        return StemDirection::Down;
    }
    if nh.beam_level > down_beam {
        return StemDirection::Up;
    }
    let down_len = nh.down_stem_length.unwrap_or(0.0);
    if down_len > nh.stem_length * 1.15 {
        return StemDirection::Down;
    }
    if nh.stem_length > down_len * 1.15 {
        return StemDirection::Up;
    }
    if nh.staff_pos >= 4 {
        StemDirection::Down
    } else {
        StemDirection::Up
    }
}

pub fn recompute_guided_noteheads(
    noteheads: &[GuidedNotehead],
    systems: &[GuidedStaffSystem],
    clefs: &[GuidedClefItem],
    key_fifths: i8,
    key_boxes: Option<&[GuidedKeySignatureBox]>,
) -> Vec<GuidedNotehead> {
    noteheads
        .iter()
        .map(|nh| {
            let sys = systems.iter().find(|s| s.id == nh.system_id);
            let clef = clefs
                .iter()
                .find(|c| c.system_id == nh.system_id)
                .map(|c| c.clef)
                .unwrap_or(ClefType::Treble);
            let sys_fifths = get_system_key_fifths(&nh.system_id, key_boxes, key_fifths);
            let is_single_voice = sys.map(|s| get_system_voice_count(Some(s)) == 1).unwrap_or(false);

            let mut next_stem_dir = nh.stem_direction;
            let mut next_stem_len = nh.stem_length;
            let mut next_beam_level = nh.beam_level;
            let mut next_down_stem_len = nh.down_stem_length;
            let mut next_down_beam_level = nh.down_beam_level;
            let mut next_voices = nh.voices.clone();
            let mut next_voice = nh.voice.clone();

            if is_single_voice {
                if next_stem_dir == StemDirection::Both {
                    let picked = resolve_single_voice_stem_direction(nh);
                    if picked == StemDirection::Down {
                        next_stem_len = nh.down_stem_length.unwrap_or(nh.stem_length);
                        next_beam_level = nh.down_beam_level.unwrap_or(nh.beam_level);
                    }
                    next_stem_dir = picked;
                }
                next_down_stem_len = None;
                next_down_beam_level = None;
                next_voices = Some(vec![1]);
                next_voice = Some(VoiceAssignment::Single(1));
            }

            let note_type = derive_note_type(nh.fill, next_stem_dir, next_beam_level);
            let duration_beats = note_type_to_beats(note_type, nh.dots);
            let clamped_x = match sys {
                Some(s) => nh.x.max(s.left_x).min(s.right_x),
                None => nh.x,
            };
            let y = match sys {
                Some(s) => staff_pos_to_y(s, clamped_x, nh.staff_pos),
                None => nh.y,
            };
            let preliminary_pitch =
                staff_pos_to_pitch(nh.staff_pos, ClefType::Treble, 0, LocalAccidental::None);
            let final_pitch =
                staff_pos_to_pitch(nh.staff_pos, clef, sys_fifths, nh.local_accidental);

            let mut updated = nh.clone();
            updated.x = clamped_x;
            updated.y = y;
            updated.stem_direction = next_stem_dir;
            updated.stem_length = next_stem_len;
            updated.beam_level = next_beam_level;
            updated.down_stem_length = next_down_stem_len;
            updated.down_beam_level = next_down_beam_level;
            updated.voices = next_voices;
            updated.voice = next_voice;
            updated.note_type = note_type;
            updated.duration_beats = duration_beats;
            updated.preliminary_pitch = preliminary_pitch;
            updated.final_pitch = Some(final_pitch);
            updated
        })
        .collect()
}

pub fn remove_staff_lines_for_guided_systems(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
) -> Vec<u8> {
    let w = width as usize;
    let h = height as usize;
    let mut cleaned = bin.to_vec();
    if w == 0 || h == 0 {
        return cleaned;
    }

    for sys in systems {
        let thickness = if sys.line_thickness > 0.0 {
            sys.line_thickness
        } else {
            2.0
        };
        let max_run = ((thickness * 2.15).ceil() as usize).max(2);
        let x0 = (js_round(sys.left_x) as i32).max(0);
        let x1 = (js_round(sys.right_x) as i32).min(w as i32 - 1);

        if x0 > x1 {
            continue;
        }

        for x_i in x0..=x1 {
            let x = x_i as usize;
            let geom = get_system_geometry_at_x(sys, x as f64);
            for ly_float in geom.lines {
                let mut local_y = js_round(ly_float) as i32;
                if local_y < 0 || local_y >= h as i32 {
                    continue;
                }

                if cleaned[(local_y as usize) * w + x] == 0 {
                    if local_y > 0 && cleaned[((local_y - 1) as usize) * w + x] == 1 {
                        local_y -= 1;
                    } else if local_y + 1 < h as i32
                        && cleaned[((local_y + 1) as usize) * w + x] == 1
                    {
                        local_y += 1;
                    } else {
                        continue;
                    }
                }

                let ly = local_y as usize;
                let mut top = ly;
                while top > 0 && cleaned[(top - 1) * w + x] == 1 && ly - top < max_run + 2 {
                    top -= 1;
                }
                let mut bottom = ly;
                while bottom < h - 1
                    && cleaned[(bottom + 1) * w + x] == 1
                    && bottom - ly < max_run + 2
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

pub fn count_region_ink(
    img: &[u8],
    width: u32,
    height: u32,
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
) -> RegionInk {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return RegionInk { ink: 0, total: 0 };
    }
    let xs = (x0.floor() as i32).max(0);
    let xe = (x1.ceil() as i32).min(w - 1);
    let ys = (y0.floor() as i32).max(0);
    let ye = (y1.ceil() as i32).min(h - 1);
    if xe < xs || ye < ys {
        return RegionInk { ink: 0, total: 0 };
    }
    let mut ink = 0usize;
    let mut total = 0usize;
    let wu = width as usize;
    for y in ys..=ye {
        let off = (y as usize) * wu;
        for x in xs..=xe {
            ink += img[off + x as usize] as usize;
            total += 1;
        }
    }
    RegionInk { ink, total }
}

pub fn trim_non_staff_ink_box(
    no_staff: &[u8],
    width: u32,
    height: u32,
    bx0: f64,
    by0: f64,
    bx1: f64,
    by1: f64,
) -> Option<TrimmedInkBox> {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return None;
    }
    let xs = (bx0.floor() as i32).max(0);
    let xe = (bx1.ceil() as i32).min(w - 1);
    let ys = (by0.floor() as i32).max(0);
    let ye = (by1.ceil() as i32).min(h - 1);
    if xe < xs || ye < ys {
        return None;
    }

    let mut x0 = xe + 1;
    let mut x1 = xs - 1;
    let mut y0 = ye + 1;
    let mut y1 = ys - 1;
    let mut ink = 0usize;
    let wu = width as usize;

    for y in ys..=ye {
        let off = (y as usize) * wu;
        for x in xs..=xe {
            if no_staff[off + x as usize] == 1 {
                ink += 1;
                if x < x0 {
                    x0 = x;
                }
                if x > x1 {
                    x1 = x;
                }
                if y < y0 {
                    y0 = y;
                }
                if y > y1 {
                    y1 = y;
                }
            }
        }
    }
    if ink < 6 || x1 < x0 || y1 < y0 {
        return None;
    }
    Some(TrimmedInkBox { x0, y0, x1, y1, ink })
}

pub fn find_header_clusters(
    no_staff: &[u8],
    width: u32,
    height: u32,
    sys: &GuidedStaffSystem,
    max_search_x: f64,
) -> Vec<ComponentBox> {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return Vec::new();
    }
    let start_geom = get_system_geometry_at_x(sys, sys.left_x);
    let y0 = ((start_geom.top_y - start_geom.line_gap * 1.6).floor() as i32).max(0);
    let y1 = ((start_geom.bottom_y + start_geom.line_gap * 1.6).ceil() as i32).min(h - 1);
    let x_start = ((js_round(sys.left_x) as i32).max(0).min(w - 1) + 3).min(w);
    let x_end = (js_round(max_search_x) as i32)
        .min(js_round(sys.left_x + start_geom.line_gap * 16.0) as i32);

    if x_start >= x_end || y0 > y1 {
        return Vec::new();
    }

    let wu = width as usize;
    let mut clusters = Vec::new();
    let mut x = x_start;
    while x < x_end {
        let mut col_ink = 0usize;
        let mut min_y = y1;
        let mut max_y = y0;
        for y in y0..=y1 {
            if no_staff[(y as usize) * wu + x as usize] == 1 {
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
                for y in y0..=y1 {
                    if no_staff[(y as usize) * wu + x as usize] == 1 {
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

pub fn extract_header_components_2d(
    no_staff: &[u8],
    width: u32,
    height: u32,
    x0: f64,
    x1: f64,
    y0: f64,
    y1: f64,
    min_area: usize,
) -> Vec<ComponentBox> {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return Vec::new();
    }
    let xs = (x0.floor() as i32).max(0);
    let xe = (x1.ceil() as i32).min(w - 1);
    let ys = (y0.floor() as i32).max(0);
    let ye = (y1.ceil() as i32).min(h - 1);
    if xe < xs || ye < ys {
        return Vec::new();
    }
    let roi_w = (xe - xs + 1) as usize;
    let roi_h = (ye - ys + 1) as usize;
    if roi_w <= 1 || roi_h <= 1 {
        return Vec::new();
    }

    let wu = width as usize;
    let mut visited = vec![0u8; roi_w * roi_h];
    let mut queue: VecDeque<(i32, i32)> = VecDeque::new();
    let mut comps = Vec::new();

    for y in ys..=ye {
        for x in xs..=xe {
            let lx = (x - xs) as usize;
            let ly = (y - ys) as usize;
            let v_idx = ly * roi_w + lx;
            if visited[v_idx] != 0 || no_staff[(y as usize) * wu + x as usize] != 1 {
                continue;
            }

            visited[v_idx] = 1;
            queue.clear();
            queue.push_back((x, y));

            let mut min_x = x;
            let mut max_x = x;
            let mut min_y = y;
            let mut max_y = y;
            let mut area = 0usize;

            while let Some((cx, cy)) = queue.pop_front() {
                area += 1;
                if cx < min_x {
                    min_x = cx;
                }
                if cx > max_x {
                    max_x = cx;
                }
                if cy < min_y {
                    min_y = cy;
                }
                if cy > max_y {
                    max_y = cy;
                }

                for dy in -1..=1 {
                    let ny = cy + dy;
                    if ny < ys || ny > ye {
                        continue;
                    }
                    let nly = (ny - ys) as usize;
                    for dx in -1..=1 {
                        if dx == 0 && dy == 0 {
                            continue;
                        }
                        let nx = cx + dx;
                        if nx < xs || nx > xe {
                            continue;
                        }
                        let nlx = (nx - xs) as usize;
                        let nv_idx = nly * roi_w + nlx;
                        if visited[nv_idx] != 0 || no_staff[(ny as usize) * wu + nx as usize] != 1 {
                            continue;
                        }
                        visited[nv_idx] = 1;
                        queue.push_back((nx, ny));
                    }
                }
            }

            if area >= min_area {
                comps.push(ComponentBox {
                    min_x,
                    max_x,
                    min_y,
                    max_y,
                    area,
                });
            }
        }
    }

    comps.sort_by(|a, b| a.min_x.cmp(&b.min_x).then_with(|| a.min_y.cmp(&b.min_y)));
    comps
}

pub fn count_max_vertical_run(
    img: &[u8],
    width: u32,
    height: u32,
    x0: f64,
    x1: f64,
    y0: f64,
    y1: f64,
    max_gap: usize,
) -> VerticalRunStats {
    let w = width as i32;
    let h = height as i32;
    if w <= 0 || h <= 0 {
        return VerticalRunStats {
            max_run: 0,
            bar_cols: 0,
            bar_clusters: 0,
        };
    }
    let xs = (x0.floor() as i32).max(0);
    let xe = (x1.ceil() as i32).min(w - 1);
    let ys = (y0.floor() as i32).max(0);
    let ye = ((y1.ceil() as i32).max(ys)).min(h - 1);
    if xe < xs || ye < ys {
        return VerticalRunStats {
            max_run: 0,
            bar_cols: 0,
            bar_clusters: 0,
        };
    }

    let target_h = ((ye - ys + 1) as f64).max(1.0);
    let wu = width as usize;
    let mut max_run = 0usize;
    let mut bar_cols = 0usize;
    let mut bar_clusters = 0usize;
    let mut in_bar = false;

    for x in xs..=xe {
        let mut best_col_run = 0usize;
        let mut run = 0usize;
        let mut gap = 0usize;
        for y in ys..=ye {
            if img[(y as usize) * wu + x as usize] == 1 {
                run += 1 + gap;
                gap = 0;
                if run > best_col_run {
                    best_col_run = run;
                }
            } else if run > 0 && gap < max_gap {
                gap += 1;
            } else {
                run = 0;
                gap = 0;
            }
        }
        if best_col_run > max_run {
            max_run = best_col_run;
        }
        if (best_col_run as f64) >= target_h * 0.72 {
            bar_cols += 1;
            if !in_bar {
                bar_clusters += 1;
                in_bar = true;
            }
        } else if in_bar {
            in_bar = false;
        }
    }

    VerticalRunStats {
        max_run,
        bar_cols,
        bar_clusters,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_system() -> GuidedStaffSystem {
        GuidedStaffSystem {
            id: "sys-1".to_string(),
            left_x: 50.0,
            right_x: 950.0,
            left_top_y: 100.0,
            left_bottom_y: 140.0,
            right_top_y: 100.0,
            right_bottom_y: 140.0,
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

    #[test]
    fn pitch_mapping_matches_treble_bass_alto() {
        assert_eq!(
            staff_pos_to_pitch(0, ClefType::Treble, 0, LocalAccidental::None),
            Pitch {
                step: PitchStep::E,
                alter: Some(0),
                octave: 4,
            }
        );
        assert_eq!(
            staff_pos_to_pitch(2, ClefType::Treble, 1, LocalAccidental::None),
            Pitch {
                step: PitchStep::G,
                alter: Some(0),
                octave: 4,
            }
        );
        assert_eq!(
            staff_pos_to_pitch(1, ClefType::Treble, 1, LocalAccidental::None),
            Pitch {
                step: PitchStep::F,
                alter: Some(1),
                octave: 4,
            }
        );
        assert_eq!(
            staff_pos_to_pitch(0, ClefType::Bass, -1, LocalAccidental::None),
            Pitch {
                step: PitchStep::G,
                alter: Some(0),
                octave: 2,
            }
        );
        assert_eq!(
            staff_pos_to_pitch(4, ClefType::Alto, 0, LocalAccidental::None),
            Pitch {
                step: PitchStep::C,
                alter: Some(0),
                octave: 4,
            }
        );
    }

    #[test]
    fn staff_line_removal_clears_thin_staff_rows_only() {
        let sys = sample_system();
        let width = 100u32;
        let height = 160u32;
        let mut bin = vec![0u8; (width * height) as usize];
        // Draw 5 staff lines (thickness 2) from x=50..=95
        let geom = get_system_geometry_at_x(&sys, 50.0);
        for ly in geom.lines {
            for y in (ly as usize)..=(ly as usize + 1) {
                for x in 50..=95 {
                    bin[y * width as usize + x] = 1;
                }
            }
        }
        // Draw thick barline (spans across line 0..4) at x=80
        for y in 100..=140 {
            bin[y * width as usize + 80] = 1;
        }
        let cleaned = remove_staff_lines_for_guided_systems(&bin, width, height, &[sys]);
        // At x=60, line 0 should be erased
        assert_eq!(cleaned[100 * width as usize + 60], 0);
        // At x=80 (thick vertical barline), pixel at y=100 must remain 1
        assert_eq!(cleaned[100 * width as usize + 80], 1);
    }
}
