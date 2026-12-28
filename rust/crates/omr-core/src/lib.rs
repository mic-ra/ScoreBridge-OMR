pub mod accidentals;
pub mod arcs;
pub mod barlines;
pub mod classical;
pub mod dots;
pub mod error;
pub mod geometry;
pub mod header;
pub mod lyric_bands;
pub mod noteheads;
pub mod preprocess;
pub mod rests;
pub mod session;
pub mod staves;
pub mod stems_beams;
pub mod types;

pub use accidentals::{
    detect_guided_local_accidentals, detect_guided_step9_accidentals, Step9AccidentalsResult,
};
pub use arcs::detect_guided_step7_arcs;
pub use barlines::detect_guided_step2_barlines;
pub use classical::run_classical_offline_omr;
pub use dots::{detect_guided_step5_dots, DotsResult};
pub use error::OmrError;
pub use geometry::{
    count_max_vertical_run, count_region_ink, derive_note_type, extract_header_components_2d,
    find_header_clusters, get_notehead_stem_x, get_notehead_voices, get_system_geometry_at_x,
    get_system_key_fifths, get_system_voice_count, note_type_to_beats, recompute_guided_noteheads,
    remove_staff_lines_for_guided_systems, resolve_single_voice_stem_direction, staff_pos_to_pitch,
    staff_pos_to_y, trim_non_staff_ink_box, voices_to_legacy_voice, y_to_staff_pos, ComponentBox,
    RegionInk, SystemGeometry, TrimmedInkBox, VerticalRunStats,
};
pub use header::{
    classify_clef_group, detect_guided_key_signatures, detect_guided_step10_time_signature,
    detect_guided_step8_clefs, estimate_header_end_x_for_note_search,
    get_system_confirmed_header_rects, mask_confirmed_header_regions,
    resolve_guided_content_start_x, HeaderBoxRect, KeySignatureResult, TimeSignatureResult,
};
pub use lyric_bands::{
    detect_lyric_bands_and_rows_for_systems, get_grand_staff_lower_system_ids,
    DetectLyricBandsOptions,
};
pub use noteheads::{
    detect_guided_ledger_lines, detect_guided_step3_noteheads,
    detect_guided_step3_noteheads_with_ledger_lines, extract_guided_system_beams,
    has_vertical_stem, mark_guided_system_beams, mask_thin_ledger_lines_in_place,
    rasterize_beam_spans_to_mask, to_raw_beam_span, NoteheadsResult, RawDetectedBeamSpan,
    StemDetection, LEDGER_SCAN_STAFF_POSITIONS,
};
pub use preprocess::{
    assert_safe_png_dimensions, decode_image_buffer, encode_rgba_to_png_data_url,
    estimate_and_correct_skew_bin, estimate_and_correct_skew_with_rgba, format_preprocessing_info,
    normalize_resolution, normalize_resolution_max_width, preprocess_image_bytes,
    to_grayscale_and_adaptive_bin, BinarizationResult, DecodedImage, DeskewResult,
    PreprocessedImage, MAX_IMAGE_BUFFER_BYTES, MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS,
    NORMALIZE_MAX_WIDTH,
};
pub use rests::detect_guided_step6_rests;
pub use session::{CachedSession, SessionCache, MAX_CACHED_SESSIONS};
pub use staves::{detect_initial_staff_systems, detect_system_accolades};
pub use stems_beams::{
    detect_beam_level_for_tip, detect_guided_step4_stems, detect_notehead_fill_at,
    detect_secondary_beam_at_offset, has_vertical_stem_ink_between, is_system_polyphonic,
    SecondaryBeamOpts, StemsBeamsResult,
};
pub use types::*;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pipeline_runs_steps_2_to_6_on_engraved_png() {
        let width = 900u32;
        let height = 240u32;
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

        // Draw 5 staff lines (thickness 2, gap 12)
        for l in 0..5u32 {
            let y = 70 + l * 12;
            draw_rect(60, y, 840, y + 1);
        }
        // Treble-like tall opening symbol at x=75..89 protruding above & below staff
        draw_rect(80, 56, 82, 132);
        draw_rect(76, 76, 88, 102);

        // Barlines at x=450 and final at x=834..840
        draw_rect(450, 70, 451, 119);
        draw_rect(828, 70, 829, 119);
        draw_rect(835, 70, 840, 119);

        let mut png_bytes = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().expect("png header");
            writer.write_image_data(&rgba).expect("encode png");
        }

        let preprocessed = preprocess_image_bytes(&png_bytes, "image/png", "test.png", false)
            .expect("preprocess");
        let s = &preprocessed.session;

        let systems = detect_initial_staff_systems(&s.bin, s.width, s.height);
        assert_eq!(systems.len(), 1);

        let barlines = detect_guided_step2_barlines(&s.bin, s.width, s.height, &systems);
        assert_eq!(barlines.len(), 2);
        assert_eq!(barlines[0].kind, BarlineKind::Single);
        assert_eq!(barlines[1].kind, BarlineKind::Final);

        let clefs = detect_guided_step8_clefs(&s.bin, s.width, s.height, &systems, &barlines);
        assert_eq!(clefs.len(), 1);
        assert_eq!(clefs[0].clef, ClefType::Treble);

        let keys =
            detect_guided_key_signatures(&s.bin, s.width, s.height, &systems, &barlines, &clefs);
        assert_eq!(keys.key_fifths, 0);
        assert_eq!(keys.key_boxes.len(), 1);

        let ts = detect_guided_step10_time_signature(
            &s.bin,
            s.width,
            height_of(s),
            &systems,
            &barlines,
            &[],
            &[],
            &keys.key_boxes,
            &clefs,
        );
        assert_eq!(ts.time_signatures.len(), 1);
    }

    fn height_of(s: &CachedSession) -> u32 {
        s.height
    }
}
