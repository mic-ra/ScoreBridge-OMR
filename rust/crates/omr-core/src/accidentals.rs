use crate::geometry::{
    count_region_ink, get_system_geometry_at_x, recompute_guided_noteheads,
    remove_staff_lines_for_guided_systems,
};
use crate::header::{detect_guided_key_signatures, mask_confirmed_header_regions};
use crate::types::{
    GuidedBarline, GuidedClefItem, GuidedKeySignatureBox, GuidedNotehead, GuidedStaffSystem,
    GuidedTimeSignature, LocalAccidental,
};

#[derive(Debug, Clone, PartialEq)]
pub struct Step9AccidentalsResult {
    pub key_fifths: i8,
    pub key_boxes: Vec<GuidedKeySignatureBox>,
    pub noteheads: Vec<GuidedNotehead>,
}

pub fn detect_guided_local_accidentals(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    noteheads: &[GuidedNotehead],
    clefs: &[GuidedClefItem],
    key_fifths: i8,
    key_boxes: &[GuidedKeySignatureBox],
    time_signature: Option<&GuidedTimeSignature>,
    time_signatures: Option<&[GuidedTimeSignature]>,
) -> Vec<GuidedNotehead> {
    if width == 0 || height == 0 || bin.len() < (width as usize) * (height as usize) {
        return noteheads.to_vec();
    }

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

    let with_accidentals: Vec<GuidedNotehead> = noteheads
        .iter()
        .map(|nh| {
            let Some(sys) = systems.iter().find(|s| s.id == nh.system_id) else {
                return nh.clone();
            };
            let g = get_system_geometry_at_x(sys, nh.x).line_gap;

            let acc_box = count_region_ink(
                &no_staff,
                width,
                height,
                nh.x - g * 1.65,
                nh.y - g * 0.9,
                nh.x - g * 0.72,
                nh.y + g * 0.9,
            );
            let ratio = if acc_box.total > 0 {
                (acc_box.ink as f64) / (acc_box.total as f64)
            } else {
                0.0
            };

            let mut local_accidental = LocalAccidental::None;
            if ratio >= 0.17 && acc_box.ink >= 9 {
                let upper = count_region_ink(
                    &no_staff,
                    width,
                    height,
                    nh.x - g * 1.6,
                    nh.y - g * 0.85,
                    nh.x - g * 0.75,
                    nh.y,
                );
                let lower = count_region_ink(
                    &no_staff,
                    width,
                    height,
                    nh.x - g * 1.6,
                    nh.y,
                    nh.x - g * 0.75,
                    nh.y + g * 0.85,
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
                    local_accidental = LocalAccidental::Flat;
                } else if ratio < 0.27 {
                    local_accidental = LocalAccidental::Natural;
                } else {
                    local_accidental = LocalAccidental::Sharp;
                }
            }

            let mut updated = nh.clone();
            updated.local_accidental = local_accidental;
            updated
        })
        .collect();

    recompute_guided_noteheads(&with_accidentals, systems, clefs, key_fifths, Some(key_boxes))
}

pub fn detect_guided_step9_accidentals(
    bin: &[u8],
    width: u32,
    height: u32,
    systems: &[GuidedStaffSystem],
    barlines: &[GuidedBarline],
    noteheads: &[GuidedNotehead],
    clefs: &[GuidedClefItem],
) -> Step9AccidentalsResult {
    let key_res = detect_guided_key_signatures(bin, width, height, systems, barlines, clefs);
    let resolved = detect_guided_local_accidentals(
        bin,
        width,
        height,
        systems,
        barlines,
        noteheads,
        clefs,
        key_res.key_fifths,
        &key_res.key_boxes,
        None,
        None,
    );
    Step9AccidentalsResult {
        key_fifths: key_res.key_fifths,
        key_boxes: key_res.key_boxes,
        noteheads: resolved,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{ClefType, NoteType, NoteheadFill, Pitch, PitchStep, StemDirection};

    #[test]
    fn detects_local_sharp_and_updates_final_pitch() {
        let width = 200u32;
        let height = 140u32;
        let mut bin = vec![0u8; (width * height) as usize];
        let sys = GuidedStaffSystem {
            id: "sys-1".to_string(),
            left_x: 10.0,
            right_x: 190.0,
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
            staff_group_type: None,
            grand_staff_group_id: None,
            voice_count: Some(1),
            chords_enabled: None,
            lyrics_enabled: None,
        };

        let nh = GuidedNotehead {
            id: "nh-1".to_string(),
            system_id: "sys-1".to_string(),
            x: 120.0,
            y: 60.0,
            fill: NoteheadFill::Filled,
            staff_pos: 4,
            preliminary_pitch: Pitch {
                step: PitchStep::B,
                alter: Some(0),
                octave: 4,
            },
            stem_direction: StemDirection::Down,
            stem_length: 30.0,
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
        };

        // Fill balanced sharp-like block in [104..=112, 52..=68]
        for y in 52..=68 {
            for x in 105..=111 {
                bin[y * width as usize + x] = 1;
            }
        }

        let clefs = vec![GuidedClefItem {
            system_id: "sys-1".to_string(),
            clef: ClefType::Treble,
            x: 15.0,
            y_top: 35.0,
            y_bottom: 85.0,
            width: Some(18.0),
        }];

        let out = detect_guided_local_accidentals(
            &bin,
            width,
            height,
            &[sys],
            &[],
            &[nh],
            &clefs,
            0,
            &[],
            None,
            None,
        );
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].local_accidental, LocalAccidental::Sharp);
        assert_eq!(out[0].final_pitch.as_ref().and_then(|p| p.alter), Some(1));
    }
}
