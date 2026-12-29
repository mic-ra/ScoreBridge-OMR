use std::cell::RefCell;

use std::collections::BTreeMap;

use js_sys::Uint8Array;
use omr_core::{
    detect_guided_key_signatures, detect_guided_local_accidentals,
    detect_guided_step10_time_signature, detect_guided_step2_barlines,
    detect_guided_step3_noteheads_with_ledger_lines, detect_guided_step4_stems,
    detect_guided_step5_dots, detect_guided_step6_rests, detect_guided_step7_arcs,
    detect_guided_step8_clefs, detect_initial_staff_systems,
    detect_lyric_bands_and_rows_for_systems, preprocess_image_bytes, recompute_guided_noteheads,
    run_classical_offline_omr as core_run_classical_offline_omr, ChordSearchBand,
    ClassicalOmrOptions, DetectLyricBandsOptions, GuidedArc, GuidedBarline, GuidedBeam,
    GuidedBeamSpan, GuidedClefItem, GuidedHarmonyItem, GuidedKeySignatureBox, GuidedLedgerLine,
    GuidedNotehead, GuidedRest, GuidedStaffSystem, GuidedTimeSignature, LyricSearchBand, OmrError,
    SessionCache, MAX_CACHED_SESSIONS,
};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_wasm_bindgen::Serializer;
use wasm_bindgen::prelude::*;

thread_local! {
    static SESSION_CACHE: RefCell<SessionCache> = RefCell::new(SessionCache::new(MAX_CACHED_SESSIONS));
}

fn to_js_error(err: OmrError) -> JsValue {
    JsValue::from_str(&err.to_string())
}

fn to_plain_js<T: Serialize>(value: &T) -> Result<JsValue, JsValue> {
    let serializer = Serializer::json_compatible();
    value
        .serialize(&serializer)
        .map_err(|err| JsValue::from_str(&format!("Serialization error: {err}")))
}

fn from_js_or_default<T: DeserializeOwned + Default>(
    value: JsValue,
    label: &str,
) -> Result<T, JsValue> {
    if value.is_null() || value.is_undefined() {
        return Ok(T::default());
    }
    serde_wasm_bindgen::from_value(value)
        .map_err(|err| JsValue::from_str(&format!("Invalid {label} payload: {err}")))
}

fn from_js_optional<T: DeserializeOwned>(value: JsValue, label: &str) -> Result<Option<T>, JsValue> {
    if value.is_null() || value.is_undefined() {
        return Ok(None);
    }
    serde_wasm_bindgen::from_value(value)
        .map(Some)
        .map_err(|err| JsValue::from_str(&format!("Invalid {label} payload: {err}")))
}

fn with_session_raster<T, F>(session_id: &str, f: F) -> Result<T, JsValue>
where
    F: FnOnce(&[u8], u32, u32) -> T,
{
    SESSION_CACHE.with(|cache| {
        let mut borrowed = cache.borrow_mut();
        let session = borrowed.get(session_id).ok_or_else(|| {
            to_js_error(OmrError::SessionNotFound(
                "Lokale Bildsitzung abgelaufen. Bitte Datei erneut laden.".to_string(),
            ))
        })?;
        Ok(f(&session.bin, session.width, session.height))
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WasmKeySignatureResult {
    key_fifths: i8,
    key_boxes: Vec<GuidedKeySignatureBox>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WasmTimeSignatureResult {
    time_signature: GuidedTimeSignature,
    time_signatures: Vec<GuidedTimeSignature>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WasmNoteheadsResult {
    noteheads: Vec<GuidedNotehead>,
    ledger_lines: Vec<GuidedLedgerLine>,
    beam_spans: Vec<GuidedBeamSpan>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WasmStemsBeamsResult {
    noteheads: Vec<GuidedNotehead>,
    beams: Vec<GuidedBeam>,
    beam_spans: Vec<GuidedBeamSpan>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WasmDotsResult {
    noteheads: Vec<GuidedNotehead>,
    rests: Vec<GuidedRest>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct WasmGeometryStepPayload {
    #[serde(default)]
    systems: Vec<GuidedStaffSystem>,
    #[serde(default)]
    barlines: Vec<GuidedBarline>,
    #[serde(default)]
    noteheads: Vec<GuidedNotehead>,
    #[serde(default)]
    rests: Vec<GuidedRest>,
    #[serde(default)]
    beams: Vec<GuidedBeam>,
    #[serde(default)]
    arcs: Vec<GuidedArc>,
    #[serde(default)]
    clefs: Vec<GuidedClefItem>,
    #[serde(default)]
    key_fifths: i8,
    #[serde(default)]
    key_boxes: Vec<GuidedKeySignatureBox>,
    #[serde(default)]
    time_signature: Option<GuidedTimeSignature>,
    #[serde(default)]
    time_signatures: Option<Vec<GuidedTimeSignature>>,
    #[serde(default)]
    ledger_lines: Option<Vec<GuidedLedgerLine>>,
    #[serde(default)]
    beam_spans: Option<Vec<GuidedBeamSpan>>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct WasmLyricBandsOptionsPayload {
    #[serde(default)]
    clefs: Vec<GuidedClefItem>,
    #[serde(default)]
    key_boxes: Vec<GuidedKeySignatureBox>,
    #[serde(default)]
    time_signature: Option<GuidedTimeSignature>,
    #[serde(default)]
    time_signatures: Option<Vec<GuidedTimeSignature>>,
    #[serde(default)]
    barlines: Vec<GuidedBarline>,
    #[serde(default)]
    noteheads: Vec<GuidedNotehead>,
    #[serde(default)]
    beams: Vec<GuidedBeam>,
    #[serde(default)]
    rests: Vec<GuidedRest>,
    #[serde(default)]
    arcs: Vec<GuidedArc>,
    #[serde(default)]
    harmonies: Vec<GuidedHarmonyItem>,
    #[serde(default)]
    chord_search_bands: Option<BTreeMap<String, ChordSearchBand>>,
    #[serde(default)]
    search_bands: Option<BTreeMap<String, LyricSearchBand>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WasmGeometryStepResult {
    session_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    systems: Option<Vec<GuidedStaffSystem>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    barlines: Option<Vec<GuidedBarline>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    clefs: Option<Vec<GuidedClefItem>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    key_fifths: Option<i8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    key_boxes: Option<Vec<GuidedKeySignatureBox>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    time_signature: Option<GuidedTimeSignature>,
    #[serde(skip_serializing_if = "Option::is_none")]
    time_signatures: Option<Vec<GuidedTimeSignature>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    noteheads: Option<Vec<GuidedNotehead>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ledger_lines: Option<Vec<GuidedLedgerLine>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    beam_spans: Option<Vec<GuidedBeamSpan>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    beams: Option<Vec<GuidedBeam>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    rests: Option<Vec<GuidedRest>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    arcs: Option<Vec<GuidedArc>>,
}

#[wasm_bindgen]
pub fn max_cached_sessions() -> usize {
    MAX_CACHED_SESSIONS
}

#[wasm_bindgen]
pub fn session_count() -> usize {
    SESSION_CACHE.with(|cache| cache.borrow().len())
}

#[wasm_bindgen]
pub fn has_session(session_id: &str) -> bool {
    SESSION_CACHE.with(|cache| cache.borrow().contains(session_id))
}

#[wasm_bindgen]
pub fn evict_session(session_id: &str) -> bool {
    SESSION_CACHE.with(|cache| cache.borrow_mut().remove(session_id))
}

#[wasm_bindgen]
pub fn clear_sessions() {
    SESSION_CACHE.with(|cache| cache.borrow_mut().clear());
}

/// Decodes, normalizes, binarizes, and deskews an input PNG/JPEG image buffer,
/// storing the resulting binary raster (`bin`, `width`, `height`) in the Rust LRU cache
/// (capacity 8) and returning only lightweight metadata (+ optional preview PNG data URL).
#[wasm_bindgen]
pub fn init_session_from_image(
    bytes: &[u8],
    mime_type: &str,
    filename: &str,
    include_png_data_url: bool,
) -> Result<JsValue, JsValue> {
    let preprocessed =
        preprocess_image_bytes(bytes, mime_type, filename, include_png_data_url)
            .map_err(to_js_error)?;
    let meta = preprocessed
        .session
        .to_preprocess_meta(preprocessed.normalized_png_data_url);

    SESSION_CACHE.with(|cache| {
        cache.borrow_mut().insert(preprocessed.session);
    });

    to_plain_js(&meta)
}

#[wasm_bindgen]
pub fn get_session_info(session_id: &str) -> Result<JsValue, JsValue> {
    let info = SESSION_CACHE.with(|cache| {
        cache
            .borrow_mut()
            .get(session_id)
            .map(|session| session.to_info())
    });

    match info {
        Some(meta) => to_plain_js(&meta),
        None => Err(to_js_error(OmrError::SessionNotFound(
            "Lokale Bildsitzung abgelaufen. Bitte Datei erneut laden.".to_string(),
        ))),
    }
}

#[wasm_bindgen]
pub fn get_session_bin(session_id: &str) -> Result<Uint8Array, JsValue> {
    SESSION_CACHE.with(|cache| {
        let mut borrowed = cache.borrow_mut();
        let session = borrowed.get(session_id).ok_or_else(|| {
            to_js_error(OmrError::SessionNotFound(
                "Lokale Bildsitzung abgelaufen. Bitte Datei erneut laden.".to_string(),
            ))
        })?;
        Ok(Uint8Array::from(session.bin.as_slice()))
    })
}

#[wasm_bindgen]
pub fn detect_staves(session_id: &str) -> Result<JsValue, JsValue> {
    let systems = with_session_raster(session_id, detect_initial_staff_systems)?;
    to_plain_js(&systems)
}

#[wasm_bindgen]
pub fn detect_barlines(session_id: &str, systems_js: JsValue) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let barlines = with_session_raster(session_id, |bin, width, height| {
        detect_guided_step2_barlines(bin, width, height, &systems)
    })?;
    to_plain_js(&barlines)
}

#[wasm_bindgen]
pub fn detect_clefs(
    session_id: &str,
    systems_js: JsValue,
    barlines_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let barlines: Vec<GuidedBarline> = from_js_or_default(barlines_js, "barlines")?;
    let clefs = with_session_raster(session_id, |bin, width, height| {
        detect_guided_step8_clefs(bin, width, height, &systems, &barlines)
    })?;
    to_plain_js(&clefs)
}

#[wasm_bindgen]
pub fn detect_key_signatures(
    session_id: &str,
    systems_js: JsValue,
    barlines_js: JsValue,
    clefs_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let barlines: Vec<GuidedBarline> = from_js_or_default(barlines_js, "barlines")?;
    let clefs: Vec<GuidedClefItem> = from_js_or_default(clefs_js, "clefs")?;
    let key_res = with_session_raster(session_id, |bin, width, height| {
        detect_guided_key_signatures(bin, width, height, &systems, &barlines, &clefs)
    })?;
    to_plain_js(&WasmKeySignatureResult {
        key_fifths: key_res.key_fifths,
        key_boxes: key_res.key_boxes,
    })
}

#[wasm_bindgen]
pub fn detect_time_signatures(
    session_id: &str,
    systems_js: JsValue,
    barlines_js: JsValue,
    noteheads_js: JsValue,
    rests_js: JsValue,
    key_boxes_js: JsValue,
    clefs_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let barlines: Vec<GuidedBarline> = from_js_or_default(barlines_js, "barlines")?;
    let noteheads: Vec<GuidedNotehead> = from_js_or_default(noteheads_js, "noteheads")?;
    let rests: Vec<GuidedRest> = from_js_or_default(rests_js, "rests")?;
    let key_boxes: Vec<GuidedKeySignatureBox> = from_js_or_default(key_boxes_js, "keyBoxes")?;
    let clefs: Vec<GuidedClefItem> = from_js_or_default(clefs_js, "clefs")?;
    let ts_res = with_session_raster(session_id, |bin, width, height| {
        detect_guided_step10_time_signature(
            bin, width, height, &systems, &barlines, &noteheads, &rests, &key_boxes, &clefs,
        )
    })?;
    to_plain_js(&WasmTimeSignatureResult {
        time_signature: ts_res.time_signature,
        time_signatures: ts_res.time_signatures,
    })
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn detect_noteheads(
    session_id: &str,
    systems_js: JsValue,
    barlines_js: JsValue,
    clefs_js: JsValue,
    key_fifths: i8,
    key_boxes_js: JsValue,
    time_signature_js: JsValue,
    time_signatures_js: JsValue,
    existing_ledger_lines_js: JsValue,
    existing_beam_spans_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let barlines: Vec<GuidedBarline> = from_js_or_default(barlines_js, "barlines")?;
    let clefs: Vec<GuidedClefItem> = from_js_or_default(clefs_js, "clefs")?;
    let key_boxes: Vec<GuidedKeySignatureBox> = from_js_or_default(key_boxes_js, "keyBoxes")?;
    let time_signature: Option<GuidedTimeSignature> =
        from_js_optional(time_signature_js, "timeSignature")?;
    let time_signatures: Option<Vec<GuidedTimeSignature>> =
        from_js_optional(time_signatures_js, "timeSignatures")?;
    let existing_ledger_lines: Option<Vec<GuidedLedgerLine>> =
        from_js_optional(existing_ledger_lines_js, "existingLedgerLines")?;
    let existing_beam_spans: Option<Vec<GuidedBeamSpan>> =
        from_js_optional(existing_beam_spans_js, "existingBeamSpans")?;

    let res = with_session_raster(session_id, |bin, width, height| {
        detect_guided_step3_noteheads_with_ledger_lines(
            bin,
            width,
            height,
            &systems,
            &barlines,
            &clefs,
            key_fifths,
            &key_boxes,
            time_signature.as_ref(),
            time_signatures.as_deref(),
            existing_ledger_lines.as_deref(),
            existing_beam_spans.as_deref(),
        )
    })?;

    to_plain_js(&WasmNoteheadsResult {
        noteheads: res.noteheads,
        ledger_lines: res.ledger_lines,
        beam_spans: res.beam_spans,
    })
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn detect_stems_and_beams(
    session_id: &str,
    systems_js: JsValue,
    noteheads_js: JsValue,
    barlines_js: JsValue,
    clefs_js: JsValue,
    key_boxes_js: JsValue,
    time_signature_js: JsValue,
    time_signatures_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let noteheads: Vec<GuidedNotehead> = from_js_or_default(noteheads_js, "noteheads")?;
    let barlines: Vec<GuidedBarline> = from_js_or_default(barlines_js, "barlines")?;
    let clefs: Vec<GuidedClefItem> = from_js_or_default(clefs_js, "clefs")?;
    let key_boxes: Vec<GuidedKeySignatureBox> = from_js_or_default(key_boxes_js, "keyBoxes")?;
    let time_signature: Option<GuidedTimeSignature> =
        from_js_optional(time_signature_js, "timeSignature")?;
    let time_signatures: Option<Vec<GuidedTimeSignature>> =
        from_js_optional(time_signatures_js, "timeSignatures")?;

    let res = with_session_raster(session_id, |bin, width, height| {
        detect_guided_step4_stems(
            bin,
            width,
            height,
            &systems,
            &noteheads,
            &barlines,
            &clefs,
            &key_boxes,
            time_signature.as_ref(),
            time_signatures.as_deref(),
            None,
        )
    })?;

    to_plain_js(&WasmStemsBeamsResult {
        noteheads: res.noteheads,
        beams: res.beams,
        beam_spans: res.beam_spans,
    })
}

#[wasm_bindgen]
pub fn detect_dots(
    session_id: &str,
    systems_js: JsValue,
    noteheads_js: JsValue,
    barlines_js: JsValue,
    beams_js: JsValue,
    rests_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let noteheads: Vec<GuidedNotehead> = from_js_or_default(noteheads_js, "noteheads")?;
    let barlines: Vec<GuidedBarline> = from_js_or_default(barlines_js, "barlines")?;
    let beams: Vec<GuidedBeam> = from_js_or_default(beams_js, "beams")?;
    let rests: Vec<GuidedRest> = from_js_or_default(rests_js, "rests")?;

    let res = with_session_raster(session_id, |bin, width, height| {
        detect_guided_step5_dots(bin, width, height, &systems, &noteheads, &barlines, &beams, &rests)
    })?;

    to_plain_js(&WasmDotsResult {
        noteheads: res.noteheads,
        rests: res.rests,
    })
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn detect_rests(
    session_id: &str,
    systems_js: JsValue,
    barlines_js: JsValue,
    noteheads_js: JsValue,
    clefs_js: JsValue,
    key_boxes_js: JsValue,
    time_signature_js: JsValue,
    time_signatures_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let barlines: Vec<GuidedBarline> = from_js_or_default(barlines_js, "barlines")?;
    let noteheads: Vec<GuidedNotehead> = from_js_or_default(noteheads_js, "noteheads")?;
    let clefs: Vec<GuidedClefItem> = from_js_or_default(clefs_js, "clefs")?;
    let key_boxes: Vec<GuidedKeySignatureBox> = from_js_or_default(key_boxes_js, "keyBoxes")?;
    let time_signature: Option<GuidedTimeSignature> =
        from_js_optional(time_signature_js, "timeSignature")?;
    let time_signatures: Option<Vec<GuidedTimeSignature>> =
        from_js_optional(time_signatures_js, "timeSignatures")?;

    let rests = with_session_raster(session_id, |bin, width, height| {
        detect_guided_step6_rests(
            bin,
            width,
            height,
            &systems,
            &barlines,
            &noteheads,
            &clefs,
            &key_boxes,
            time_signature.as_ref(),
            time_signatures.as_deref(),
        )
    })?;

    to_plain_js(&rests)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn detect_arcs(
    session_id: &str,
    systems_js: JsValue,
    barlines_js: JsValue,
    noteheads_js: JsValue,
    beams_js: JsValue,
    existing_beam_spans_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let barlines: Vec<GuidedBarline> = from_js_or_default(barlines_js, "barlines")?;
    let noteheads: Vec<GuidedNotehead> = from_js_or_default(noteheads_js, "noteheads")?;
    let beams: Vec<GuidedBeam> = from_js_or_default(beams_js, "beams")?;
    let existing_beam_spans: Option<Vec<GuidedBeamSpan>> =
        from_js_optional(existing_beam_spans_js, "existingBeamSpans")?;

    let arcs = with_session_raster(session_id, |bin, width, height| {
        detect_guided_step7_arcs(
            bin,
            width,
            height,
            &systems,
            &barlines,
            &noteheads,
            &beams,
            existing_beam_spans.as_deref(),
        )
    })?;

    to_plain_js(&arcs)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn detect_local_accidentals(
    session_id: &str,
    systems_js: JsValue,
    barlines_js: JsValue,
    noteheads_js: JsValue,
    clefs_js: JsValue,
    key_fifths: i8,
    key_boxes_js: JsValue,
    time_signature_js: JsValue,
    time_signatures_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let barlines: Vec<GuidedBarline> = from_js_or_default(barlines_js, "barlines")?;
    let noteheads: Vec<GuidedNotehead> = from_js_or_default(noteheads_js, "noteheads")?;
    let clefs: Vec<GuidedClefItem> = from_js_or_default(clefs_js, "clefs")?;
    let key_boxes: Vec<GuidedKeySignatureBox> = from_js_or_default(key_boxes_js, "keyBoxes")?;
    let time_signature: Option<GuidedTimeSignature> =
        from_js_optional(time_signature_js, "timeSignature")?;
    let time_signatures: Option<Vec<GuidedTimeSignature>> =
        from_js_optional(time_signatures_js, "timeSignatures")?;

    let updated = with_session_raster(session_id, |bin, width, height| {
        detect_guided_local_accidentals(
            bin,
            width,
            height,
            &systems,
            &barlines,
            &noteheads,
            &clefs,
            key_fifths,
            &key_boxes,
            time_signature.as_ref(),
            time_signatures.as_deref(),
        )
    })?;

    to_plain_js(&updated)
}

#[wasm_bindgen]
pub fn detect_lyric_bands(
    session_id: &str,
    systems_js: JsValue,
    options_js: JsValue,
) -> Result<JsValue, JsValue> {
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let opts: WasmLyricBandsOptionsPayload = from_js_or_default(options_js, "lyricBandsOptions")?;

    let bands = with_session_raster(session_id, |bin, width, height| {
        let core_opts = DetectLyricBandsOptions {
            clefs: &opts.clefs,
            key_boxes: &opts.key_boxes,
            time_signature: opts.time_signature.as_ref(),
            time_signatures: opts.time_signatures.as_deref(),
            barlines: &opts.barlines,
            noteheads: &opts.noteheads,
            beams: &opts.beams,
            rests: &opts.rests,
            arcs: &opts.arcs,
            harmonies: &opts.harmonies,
            chord_search_bands: opts.chord_search_bands.as_ref(),
            search_bands: opts.search_bands.as_ref(),
        };
        detect_lyric_bands_and_rows_for_systems(bin, width, height, &systems, &core_opts)
    })?;

    to_plain_js(&bands)
}

#[wasm_bindgen]
pub fn run_classical_offline_omr(
    bytes: &[u8],
    mime_type: &str,
    options_js: JsValue,
) -> Result<JsValue, JsValue> {
    let options: ClassicalOmrOptions = from_js_or_default(options_js, "classicalOptions")?;
    let result = core_run_classical_offline_omr(bytes, mime_type, &options).map_err(to_js_error)?;
    to_plain_js(&result)
}

#[wasm_bindgen]
pub fn recompute_noteheads(
    noteheads_js: JsValue,
    systems_js: JsValue,
    clefs_js: JsValue,
    key_fifths: i8,
    key_boxes_js: JsValue,
) -> Result<JsValue, JsValue> {
    let noteheads: Vec<GuidedNotehead> = from_js_or_default(noteheads_js, "noteheads")?;
    let systems: Vec<GuidedStaffSystem> = from_js_or_default(systems_js, "systems")?;
    let clefs: Vec<GuidedClefItem> = from_js_or_default(clefs_js, "clefs")?;
    let key_boxes: Vec<GuidedKeySignatureBox> = from_js_or_default(key_boxes_js, "keyBoxes")?;
    let updated = recompute_guided_noteheads(
        &noteheads,
        &systems,
        &clefs,
        key_fifths,
        if key_boxes.is_empty() {
            None
        } else {
            Some(key_boxes.as_slice())
        },
    );
    to_plain_js(&updated)
}

#[wasm_bindgen]
pub fn run_guided_geometry_step(
    session_id: &str,
    target_step: u8,
    payload_js: JsValue,
) -> Result<JsValue, JsValue> {
    let payload: WasmGeometryStepPayload = from_js_or_default(payload_js, "stepPayload")?;

    let mut result = WasmGeometryStepResult {
        session_id: session_id.to_string(),
        systems: None,
        barlines: None,
        clefs: None,
        key_fifths: None,
        key_boxes: None,
        time_signature: None,
        time_signatures: None,
        noteheads: None,
        ledger_lines: None,
        beam_spans: None,
        beams: None,
        rests: None,
        arcs: None,
    };

    match target_step {
        1 => {
            result.systems = Some(with_session_raster(session_id, detect_initial_staff_systems)?);
        }
        2 => {
            result.barlines = Some(with_session_raster(session_id, |bin, width, height| {
                detect_guided_step2_barlines(bin, width, height, &payload.systems)
            })?);
        }
        3 => {
            let clefs = with_session_raster(session_id, |bin, width, height| {
                detect_guided_step8_clefs(bin, width, height, &payload.systems, &payload.barlines)
            })?;
            if !payload.noteheads.is_empty() {
                result.noteheads = Some(recompute_guided_noteheads(
                    &payload.noteheads,
                    &payload.systems,
                    &clefs,
                    payload.key_fifths,
                    Some(payload.key_boxes.as_slice()),
                ));
            }
            result.clefs = Some(clefs);
        }
        4 => {
            let key_res = with_session_raster(session_id, |bin, width, height| {
                detect_guided_key_signatures(
                    bin,
                    width,
                    height,
                    &payload.systems,
                    &payload.barlines,
                    &payload.clefs,
                )
            })?;
            if !payload.noteheads.is_empty() {
                result.noteheads = Some(recompute_guided_noteheads(
                    &payload.noteheads,
                    &payload.systems,
                    &payload.clefs,
                    key_res.key_fifths,
                    Some(key_res.key_boxes.as_slice()),
                ));
            }
            result.key_fifths = Some(key_res.key_fifths);
            result.key_boxes = Some(key_res.key_boxes);
        }
        5 => {
            let ts_res = with_session_raster(session_id, |bin, width, height| {
                detect_guided_step10_time_signature(
                    bin,
                    width,
                    height,
                    &payload.systems,
                    &payload.barlines,
                    &payload.noteheads,
                    &payload.rests,
                    &payload.key_boxes,
                    &payload.clefs,
                )
            })?;
            result.time_signature = Some(ts_res.time_signature);
            result.time_signatures = Some(ts_res.time_signatures);
        }
        6 => {
            let nh_res = with_session_raster(session_id, |bin, width, height| {
                detect_guided_step3_noteheads_with_ledger_lines(
                    bin,
                    width,
                    height,
                    &payload.systems,
                    &payload.barlines,
                    &payload.clefs,
                    payload.key_fifths,
                    &payload.key_boxes,
                    payload.time_signature.as_ref(),
                    payload.time_signatures.as_deref(),
                    payload.ledger_lines.as_deref(),
                    payload.beam_spans.as_deref(),
                )
            })?;
            result.noteheads = Some(nh_res.noteheads);
            result.ledger_lines = Some(nh_res.ledger_lines);
            result.beam_spans = Some(nh_res.beam_spans);
        }
        7 => {
            let sb_res = with_session_raster(session_id, |bin, width, height| {
                detect_guided_step4_stems(
                    bin,
                    width,
                    height,
                    &payload.systems,
                    &payload.noteheads,
                    &payload.barlines,
                    &payload.clefs,
                    &payload.key_boxes,
                    payload.time_signature.as_ref(),
                    payload.time_signatures.as_deref(),
                    payload.beam_spans.as_deref(),
                )
            })?;
            result.noteheads = Some(sb_res.noteheads);
            result.beams = Some(sb_res.beams);
            result.beam_spans = Some(sb_res.beam_spans);
        }
        8 => {
            let dot_res = with_session_raster(session_id, |bin, width, height| {
                detect_guided_step5_dots(
                    bin,
                    width,
                    height,
                    &payload.systems,
                    &payload.noteheads,
                    &payload.barlines,
                    &payload.beams,
                    &[],
                )
            })?;
            result.noteheads = Some(dot_res.noteheads);
        }
        9 => {
            let rest_res = with_session_raster(session_id, |bin, width, height| {
                let detected_rests = detect_guided_step6_rests(
                    bin,
                    width,
                    height,
                    &payload.systems,
                    &payload.barlines,
                    &payload.noteheads,
                    &payload.clefs,
                    &payload.key_boxes,
                    payload.time_signature.as_ref(),
                    payload.time_signatures.as_deref(),
                );
                detect_guided_step5_dots(
                    bin,
                    width,
                    height,
                    &payload.systems,
                    &payload.noteheads,
                    &payload.barlines,
                    &payload.beams,
                    &detected_rests,
                )
                .rests
            })?;
            result.rests = Some(rest_res);
        }
        10 => {
            let arcs = with_session_raster(session_id, |bin, width, height| {
                detect_guided_step7_arcs(
                    bin,
                    width,
                    height,
                    &payload.systems,
                    &payload.barlines,
                    &payload.noteheads,
                    &payload.beams,
                    payload.beam_spans.as_deref(),
                )
            })?;
            result.arcs = Some(arcs);
        }
        11 => {
            let updated_noteheads = with_session_raster(session_id, |bin, width, height| {
                detect_guided_local_accidentals(
                    bin,
                    width,
                    height,
                    &payload.systems,
                    &payload.barlines,
                    &payload.noteheads,
                    &payload.clefs,
                    payload.key_fifths,
                    &payload.key_boxes,
                    payload.time_signature.as_ref(),
                    payload.time_signatures.as_deref(),
                )
            })?;
            result.noteheads = Some(updated_noteheads);
        }
        12 => {
            // Step 12 (Chords OCR) runs separately via Tesseract; geometry step is a no-op.
        }
        _ => {
            return Err(JsValue::from_str(&format!(
                "Unsupported Rust guided geometry targetStep: {target_step} (expected 1..12)."
            )));
        }
    }

    to_plain_js(&result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_cache_capacity_matches_contract() {
        assert_eq!(max_cached_sessions(), 8);
    }
}
