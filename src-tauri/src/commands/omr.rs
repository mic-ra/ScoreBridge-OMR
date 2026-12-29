use crate::paths::AppPaths;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use omr_core::{
    detect_guided_key_signatures, detect_guided_local_accidentals,
    detect_guided_step10_time_signature, detect_guided_step2_barlines,
    detect_guided_step3_noteheads_with_ledger_lines, detect_guided_step4_stems,
    detect_guided_step5_dots, detect_guided_step6_rests, detect_guided_step7_arcs,
    detect_guided_step8_clefs, detect_initial_staff_systems,
    detect_lyric_bands_and_rows_for_systems, preprocess_image_bytes, recompute_guided_noteheads,
    ChordSearchBand, DetectLyricBandsOptions, GuidedArc, GuidedBarline, GuidedBeam,
    GuidedBeamSpan, GuidedClefItem, GuidedHarmonyItem, GuidedKeySignatureBox, GuidedLedgerLine,
    GuidedNotehead, GuidedRest, GuidedStaffSystem, GuidedTimeSignature, LyricSearchBand,
    SessionCache, TimeSignatureDetectedBy,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;
use std::sync::Mutex;

const MAX_DECODED_IMAGE_BYTES: usize = 20 * 1024 * 1024;
const MAX_TESSDATA_FILE_BYTES: u64 = 25 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedInitPayload {
    pub file_base64: String,
    pub mime_type: String,
    #[serde(default)]
    pub filename: String,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GuidedStepPayload {
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub file_base64: Option<String>,
    #[serde(default)]
    pub mime_type: Option<String>,
    #[serde(default)]
    pub filename: Option<String>,
    pub target_step: u8,
    #[serde(default)]
    pub systems: Vec<GuidedStaffSystem>,
    #[serde(default)]
    pub barlines: Vec<GuidedBarline>,
    #[serde(default)]
    pub noteheads: Vec<GuidedNotehead>,
    #[serde(default)]
    pub ledger_lines: Option<Vec<GuidedLedgerLine>>,
    #[serde(default)]
    pub beam_spans: Option<Vec<GuidedBeamSpan>>,
    #[serde(default)]
    pub beams: Vec<GuidedBeam>,
    #[serde(default)]
    pub rests: Vec<GuidedRest>,
    #[serde(default)]
    pub arcs: Vec<GuidedArc>,
    #[serde(default)]
    pub clefs: Vec<GuidedClefItem>,
    #[serde(default)]
    pub key_fifths: i8,
    #[serde(default)]
    pub key_boxes: Vec<GuidedKeySignatureBox>,
    #[serde(default)]
    pub time_signature: Option<GuidedTimeSignature>,
    #[serde(default)]
    pub time_signatures: Option<Vec<GuidedTimeSignature>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedStepResult {
    pub session_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub systems: Option<Vec<GuidedStaffSystem>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub barlines: Option<Vec<GuidedBarline>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clefs: Option<Vec<GuidedClefItem>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub key_fifths: Option<i8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub key_boxes: Option<Vec<GuidedKeySignatureBox>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time_signature: Option<GuidedTimeSignature>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time_signatures: Option<Vec<GuidedTimeSignature>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub noteheads: Option<Vec<GuidedNotehead>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ledger_lines: Option<Vec<GuidedLedgerLine>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub beam_spans: Option<Vec<GuidedBeamSpan>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub beams: Option<Vec<GuidedBeam>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rests: Option<Vec<GuidedRest>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub arcs: Option<Vec<GuidedArc>>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DetectLyricBandsPayload {
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub file_base64: Option<String>,
    #[serde(default)]
    pub mime_type: Option<String>,
    #[serde(default)]
    pub filename: Option<String>,
    #[serde(default)]
    pub systems: Vec<GuidedStaffSystem>,
    #[serde(default)]
    pub clefs: Vec<GuidedClefItem>,
    #[serde(default)]
    pub key_boxes: Vec<GuidedKeySignatureBox>,
    #[serde(default)]
    pub time_signature: Option<GuidedTimeSignature>,
    #[serde(default)]
    pub time_signatures: Option<Vec<GuidedTimeSignature>>,
    #[serde(default)]
    pub barlines: Vec<GuidedBarline>,
    #[serde(default)]
    pub beams: Vec<GuidedBeam>,
    #[serde(default)]
    pub arcs: Vec<GuidedArc>,
    #[serde(default)]
    pub noteheads: Vec<GuidedNotehead>,
    #[serde(default)]
    pub rests: Vec<GuidedRest>,
    #[serde(default)]
    pub harmonies: Vec<GuidedHarmonyItem>,
    #[serde(default)]
    pub chord_search_bands: Option<BTreeMap<String, ChordSearchBand>>,
    #[serde(default)]
    pub search_bands: Option<BTreeMap<String, LyricSearchBand>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectLyricBandsResponse {
    pub session_id: String,
    pub resolved_search_bands: BTreeMap<String, LyricSearchBand>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SessionRasterPayload {
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub file_base64: Option<String>,
    #[serde(default)]
    pub mime_type: Option<String>,
    #[serde(default)]
    pub filename: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionRasterResponse {
    pub session_id: String,
    pub width: u32,
    pub height: u32,
    pub bin_base64: String,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExtractInstrumentCropsPayload {
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub file_base64: Option<String>,
    #[serde(default)]
    pub mime_type: Option<String>,
    #[serde(default)]
    pub filename: Option<String>,
    #[serde(default)]
    pub systems: Vec<GuidedStaffSystem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstrumentCropItem {
    pub system_id: String,
    pub png_base64: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractInstrumentCropsResponse {
    pub session_id: String,
    pub crops: Vec<InstrumentCropItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TessdataFileResponse {
    pub lang: String,
    pub gzip: bool,
    pub data_base64: String,
}

pub fn decode_validated_image_base64(
    file_base64: &str,
    mime_type: &str,
) -> Result<(Vec<u8>, String), String> {
    let normalized_mime = mime_type.trim().to_ascii_lowercase();
    if !matches!(
        normalized_mime.as_str(),
        "image/png" | "image/jpeg" | "image/jpg"
    ) {
        return Err("Only rasterized PNG or JPEG images are accepted in offline mode.".to_string());
    }

    let clean_b64 = file_base64
        .split_once(',')
        .map(|(_, rest)| rest)
        .unwrap_or(file_base64)
        .trim();
    if clean_b64.is_empty() {
        return Err("Image data is empty.".to_string());
    }

    let decoded = BASE64
        .decode(clean_b64)
        .map_err(|e| format!("Invalid Base64 image payload: {e}"))?;
    if decoded.is_empty() || decoded.len() > MAX_DECODED_IMAGE_BYTES {
        return Err("Image data is empty or exceeds the 20 MB limit.".to_string());
    }
    Ok((decoded, normalized_mime))
}

pub fn sanitize_display_filename(raw: Option<&str>) -> String {
    let Some(s) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return "Notenblatt".to_string();
    };
    let without_suffix = strip_pdf_page_suffix(s);
    let base = without_suffix
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(without_suffix)
        .trim();
    if base.is_empty() {
        "Notenblatt".to_string()
    } else {
        base.chars().take(200).collect()
    }
}

fn strip_pdf_page_suffix(name: &str) -> &str {
    if let Some(idx) = name.rfind(" (S. ") {
        if name.ends_with(')') {
            return &name[..idx];
        }
    }
    if let Some(idx) = name.rfind(" (p. ") {
        if name.ends_with(')') {
            return &name[..idx];
        }
    }
    name
}

fn ensure_session_id(
    cache_mutex: &Mutex<SessionCache>,
    session_id: Option<&str>,
    file_base64: Option<&str>,
    mime_type: Option<&str>,
    filename: Option<&str>,
) -> Result<String, String> {
    if let Some(id) = session_id.filter(|s| !s.trim().is_empty()) {
        let cache = cache_mutex
            .lock()
            .map_err(|_| "OMR session cache lock poisoned.".to_string())?;
        if cache.contains(id) {
            return Ok(id.to_string());
        }
    }

    let (Some(b64), Some(mime)) = (file_base64, mime_type) else {
        return Err("Local image session expired. Please reload the file.".to_string());
    };
    let (bytes, safe_mime) = decode_validated_image_base64(b64, mime)?;
    let safe_name = sanitize_display_filename(filename);

    let preprocessed = preprocess_image_bytes(&bytes, &safe_mime, &safe_name, false)
        .map_err(|e| e.to_string())?;
    let new_id = preprocessed.session.session_id.clone();

    let mut cache = cache_mutex
        .lock()
        .map_err(|_| "OMR session cache lock poisoned.".to_string())?;
    cache.insert(preprocessed.session);
    Ok(new_id)
}

fn with_session_raster<T, F>(
    cache_mutex: &Mutex<SessionCache>,
    session_id: &str,
    f: F,
) -> Result<T, String>
where
    F: FnOnce(&[u8], u32, u32) -> T,
{
    let mut cache = cache_mutex
        .lock()
        .map_err(|_| "OMR session cache lock poisoned.".to_string())?;
    let session = cache
        .get(session_id)
        .ok_or_else(|| "Local image session expired. Please reload the file.".to_string())?;
    Ok(f(&session.bin, session.width, session.height))
}

pub fn guided_init_impl(
    cache_mutex: &Mutex<SessionCache>,
    payload: GuidedInitPayload,
) -> Result<Value, String> {
    let (bytes, safe_mime) = decode_validated_image_base64(&payload.file_base64, &payload.mime_type)?;
    let safe_filename = sanitize_display_filename(Some(&payload.filename));

    let preprocessed = preprocess_image_bytes(&bytes, &safe_mime, &safe_filename, true)
        .map_err(|e| e.to_string())?;
    let systems = detect_initial_staff_systems(
        &preprocessed.session.bin,
        preprocessed.session.width,
        preprocessed.session.height,
    );
    let meta = preprocessed
        .session
        .to_preprocess_meta(preprocessed.normalized_png_data_url);

    {
        let mut cache = cache_mutex
            .lock()
            .map_err(|_| "OMR session cache lock poisoned.".to_string())?;
        cache.insert(preprocessed.session);
    }

    Ok(json!({
        "sessionId": meta.session_id,
        "filename": meta.filename,
        "imageWidth": meta.image_width,
        "imageHeight": meta.image_height,
        "normalizedPngDataUrl": meta.normalized_png_data_url,
        "preprocessingInfo": meta.preprocessing_info,
        "systems": systems,
        "barlines": [],
        "noteheads": [],
        "beams": [],
        "rests": [],
        "arcs": [],
        "clefs": [],
        "keyFifths": 0,
        "keyBoxes": [],
        "timeSignature": GuidedTimeSignature {
            system_id: None,
            beats: 4,
            beat_type: 4,
            x: 60.0,
            y_top: 40.0,
            y_bottom: 100.0,
            width: None,
            detected_by: TimeSignatureDetectedBy::RhythmFallback,
            cleared: None,
        },
        "timeSignatures": [],
    }))
}

pub fn guided_step_impl(
    cache_mutex: &Mutex<SessionCache>,
    payload: GuidedStepPayload,
) -> Result<GuidedStepResult, String> {
    let session_id = ensure_session_id(
        cache_mutex,
        payload.session_id.as_deref(),
        payload.file_base64.as_deref(),
        payload.mime_type.as_deref(),
        payload.filename.as_deref(),
    )?;

    let mut result = GuidedStepResult {
        session_id: session_id.clone(),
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

    match payload.target_step {
        1 => {
            result.systems = Some(with_session_raster(
                cache_mutex,
                &session_id,
                detect_initial_staff_systems,
            )?);
        }
        2 => {
            result.barlines = Some(with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                detect_guided_step2_barlines(bin, w, h, &payload.systems)
            })?);
        }
        3 => {
            let clefs = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                detect_guided_step8_clefs(bin, w, h, &payload.systems, &payload.barlines)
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
            let key_res = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                detect_guided_key_signatures(
                    bin,
                    w,
                    h,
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
            let ts_res = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                detect_guided_step10_time_signature(
                    bin,
                    w,
                    h,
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
            let nh_res = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                detect_guided_step3_noteheads_with_ledger_lines(
                    bin,
                    w,
                    h,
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
            let sb_res = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                detect_guided_step4_stems(
                    bin,
                    w,
                    h,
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
            let dot_res = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                detect_guided_step5_dots(
                    bin,
                    w,
                    h,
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
            let rests = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                let detected_rests = detect_guided_step6_rests(
                    bin,
                    w,
                    h,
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
                    w,
                    h,
                    &payload.systems,
                    &payload.noteheads,
                    &payload.barlines,
                    &payload.beams,
                    &detected_rests,
                )
                .rests
            })?;
            result.rests = Some(rests);
        }
        10 => {
            let arcs = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                detect_guided_step7_arcs(
                    bin,
                    w,
                    h,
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
            let updated = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
                detect_guided_local_accidentals(
                    bin,
                    w,
                    h,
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
            result.noteheads = Some(updated);
        }
        12 => {
            // Step 12 (Chords OCR) runs via the offline Tesseract worker bridge.
        }
        step => {
            return Err(format!(
                "Unsupported guided geometry targetStep: {step} (expected 1..12)."
            ));
        }
    }

    Ok(result)
}

pub fn detect_lyric_bands_impl(
    cache_mutex: &Mutex<SessionCache>,
    payload: DetectLyricBandsPayload,
) -> Result<DetectLyricBandsResponse, String> {
    if payload.systems.is_empty() {
        return Ok(DetectLyricBandsResponse {
            session_id: payload.session_id.unwrap_or_default(),
            resolved_search_bands: BTreeMap::new(),
        });
    }

    let session_id = ensure_session_id(
        cache_mutex,
        payload.session_id.as_deref(),
        payload.file_base64.as_deref(),
        payload.mime_type.as_deref(),
        payload.filename.as_deref(),
    )?;

    let resolved = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
        let opts = DetectLyricBandsOptions {
            clefs: &payload.clefs,
            key_boxes: &payload.key_boxes,
            time_signature: payload.time_signature.as_ref(),
            time_signatures: payload.time_signatures.as_deref(),
            barlines: &payload.barlines,
            noteheads: &payload.noteheads,
            beams: &payload.beams,
            rests: &payload.rests,
            arcs: &payload.arcs,
            harmonies: &payload.harmonies,
            chord_search_bands: payload.chord_search_bands.as_ref(),
            search_bands: payload.search_bands.as_ref(),
        };
        detect_lyric_bands_and_rows_for_systems(bin, w, h, &payload.systems, &opts)
    })?;

    Ok(DetectLyricBandsResponse {
        session_id,
        resolved_search_bands: resolved,
    })
}

pub fn get_session_raster_impl(
    cache_mutex: &Mutex<SessionCache>,
    payload: SessionRasterPayload,
) -> Result<SessionRasterResponse, String> {
    let session_id = ensure_session_id(
        cache_mutex,
        payload.session_id.as_deref(),
        payload.file_base64.as_deref(),
        payload.mime_type.as_deref(),
        payload.filename.as_deref(),
    )?;

    let (width, height, bin_base64) = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
        (w, h, BASE64.encode(bin))
    })?;

    Ok(SessionRasterResponse {
        session_id,
        width,
        height,
        bin_base64,
    })
}

fn find_tessdata_file(dir: &Path, lang: &str) -> Option<(std::path::PathBuf, bool)> {
    let subdirs = ["", "4.0.0_best_int", "4.0.0"];
    for sub in subdirs {
        let base = if sub.is_empty() {
            dir.to_path_buf()
        } else {
            dir.join(sub)
        };
        for (ext, gzip) in [(".traineddata.gz", true), (".traineddata", false)] {
            let candidate = base.join(format!("{lang}{ext}"));
            if let Ok(meta) = fs::symlink_metadata(&candidate) {
                if !meta.file_type().is_symlink() && meta.is_file() && meta.len() > 0 {
                    return Some((candidate, gzip));
                }
            }
        }
    }
    None
}

pub fn read_tessdata_file_impl(
    paths: &AppPaths,
    custom_dir: Option<&str>,
    lang_raw: &str,
) -> Result<TessdataFileResponse, String> {
    let lang = lang_raw.trim().to_ascii_lowercase();
    if lang != "deu" && lang != "eng" {
        return Err("Unsupported OCR language (only 'deu' or 'eng' are allowed).".to_string());
    }

    let dir = custom_dir
        .map(Path::new)
        .filter(|p| p.is_dir())
        .unwrap_or(&paths.tessdata_dir);

    let Some((file_path, gzip)) = find_tessdata_file(dir, &lang) else {
        return Err(format!("Offline OCR language file for '{lang}' not found."));
    };

    let meta = fs::symlink_metadata(&file_path)
        .map_err(|e| format!("Failed to inspect OCR language file: {e}"))?;
    if meta.file_type().is_symlink() || !meta.is_file() || meta.len() > MAX_TESSDATA_FILE_BYTES {
        return Err("Invalid or oversized OCR language file.".to_string());
    }

    let bytes = fs::read(&file_path)
        .map_err(|e| format!("Failed to read OCR language file: {e}"))?;
    Ok(TessdataFileResponse {
        lang,
        gzip,
        data_base64: BASE64.encode(bytes),
    })
}

fn find_instrument_text_right_boundary(
    bin: &[u8],
    width: u32,
    height: u32,
    left_x: f64,
    y_top: f64,
    y_bottom: f64,
    avg_gap: f64,
) -> i32 {
    let ys = (y_top.floor() as i32).clamp(0, height.saturating_sub(1) as i32);
    let ye = (y_bottom.ceil() as i32).clamp(ys, height.saturating_sub(1) as i32);
    let span_h = (ye - ys + 1).max(1) as f64;
    let scan_start = (left_x.floor() as i32 - 2).max(0);
    let max_bracket_scan = (avg_gap * 4.2).round().max(24.0) as i32;
    let scan_stop = (scan_start - max_bracket_scan).max(0);

    let mut seen_bracket_ink = false;
    let mut empty_run = 0i32;
    let mut last_bracket_x = scan_start;
    let w = width as usize;

    let mut x = scan_start;
    while x >= scan_stop {
        let mut ink = 0usize;
        for y in ys..=ye {
            if bin[y as usize * w + x as usize] == 1 {
                ink += 1;
            }
        }
        let col_ratio = ink as f64 / span_h;
        let is_strong_vertical = (ink as f64) >= (span_h * 0.28).max(8.0);
        let is_any_ink = ink >= 2 && col_ratio >= 0.015;

        if is_strong_vertical {
            seen_bracket_ink = true;
            empty_run = 0;
            last_bracket_x = x;
        } else if seen_bracket_ink {
            if !is_any_ink {
                empty_run += 1;
                if empty_run >= 4 {
                    return (x - 1).max(0);
                }
            } else if (last_bracket_x - x) as f64 <= (avg_gap * 2.1).max(18.0) {
                empty_run = 0;
                last_bracket_x = x;
            } else {
                return (last_bracket_x - 4).max(0);
            }
        } else if !is_any_ink {
            empty_run += 1;
            if empty_run >= (avg_gap * 0.6).round().max(5.0) as i32 {
                return (x - 1).max(0);
            }
        }
        x -= 1;
    }

    if seen_bracket_ink {
        (last_bracket_x - 4).max(0)
    } else {
        (scan_start - 6).max(0)
    }
}

fn crop_instrument_band_to_png(
    bin: &[u8],
    width: u32,
    height: u32,
    text_right_x: i32,
    y_top: f64,
    y_bottom: f64,
) -> Option<(Vec<u8>, u32, u32)> {
    if text_right_x < 12 || width < 16 || height < 8 {
        return None;
    }
    let ys = (y_top.floor() as i32).clamp(0, height.saturating_sub(1) as i32);
    let ye = (y_bottom.ceil() as i32).clamp(ys, height.saturating_sub(1) as i32);
    let x_min = 2i32;
    let x_max = text_right_x.min(width.saturating_sub(1) as i32);
    if x_max <= x_min {
        return None;
    }

    let w = width as usize;
    let mut min_x = x_max + 1;
    let mut max_x = -1i32;
    let mut min_y = ye + 1;
    let mut max_y = -1i32;
    let mut ink_total = 0usize;

    for x in x_min..=x_max {
        for y in ys..=ye {
            if bin[y as usize * w + x as usize] == 1 {
                ink_total += 1;
                min_x = min_x.min(x);
                max_x = max_x.max(x);
                min_y = min_y.min(y);
                max_y = max_y.max(y);
            }
        }
    }

    if ink_total < 12 || max_x <= min_x || max_y <= min_y {
        return None;
    }

    let box_w = (max_x - min_x + 1) as u32;
    let box_h = (max_y - min_y + 1) as u32;
    if box_w < 6 || box_h < 6 {
        return None;
    }

    const MAX_CROP_RGBA_BYTES: usize = 32 * 1024 * 1024;
    let scale = 2u32;
    let pad = 12u32;
    let out_w = box_w.checked_mul(scale)?.checked_add(pad * 2)?;
    let out_h = box_h.checked_mul(scale)?.checked_add(pad * 2)?;
    let rgba_len = (out_w as usize)
        .checked_mul(out_h as usize)?
        .checked_mul(4)?;
    if rgba_len > MAX_CROP_RGBA_BYTES {
        return None;
    }
    let mut rgba = vec![255u8; rgba_len];

    for y in 0..box_h {
        for x in 0..box_w {
            if bin[(min_y as u32 + y) as usize * w + (min_x as u32 + x) as usize] == 1 {
                for sy in 0..scale {
                    for sx in 0..scale {
                        let ox = pad + x * scale + sx;
                        let oy = pad + y * scale + sy;
                        let off = ((oy * out_w + ox) * 4) as usize;
                        rgba[off] = 0;
                        rgba[off + 1] = 0;
                        rgba[off + 2] = 0;
                        rgba[off + 3] = 255;
                    }
                }
            }
        }
    }

    let mut png_bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png_bytes, out_w, out_h);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(&rgba).ok()?;
    }

    Some((png_bytes, box_w, box_h))
}

pub fn extract_instrument_crops_impl(
    cache_mutex: &Mutex<SessionCache>,
    payload: ExtractInstrumentCropsPayload,
) -> Result<ExtractInstrumentCropsResponse, String> {
    if payload.systems.is_empty() {
        return Ok(ExtractInstrumentCropsResponse {
            session_id: payload.session_id.unwrap_or_default(),
            crops: Vec::new(),
        });
    }

    let session_id = ensure_session_id(
        cache_mutex,
        payload.session_id.as_deref(),
        payload.file_base64.as_deref(),
        payload.mime_type.as_deref(),
        payload.filename.as_deref(),
    )?;

    let crops = with_session_raster(cache_mutex, &session_id, |bin, w, h| {
        let mut out = Vec::new();
        for sys in &payload.systems {
            let lh = (sys.left_bottom_y - sys.left_top_y).max(16.0);
            let rh = (sys.right_bottom_y - sys.right_top_y).max(16.0);
            let avg_gap = ((lh + rh) / 8.0).max(6.0);
            let y_top = sys.left_top_y.min(sys.right_top_y) - avg_gap * 1.4;
            let y_bottom = sys.left_bottom_y.max(sys.right_bottom_y) + avg_gap * 1.4;
            let right_x =
                find_instrument_text_right_boundary(bin, w, h, sys.left_x, y_top, y_bottom, avg_gap);
            if let Some((png_bytes, cw, ch)) =
                crop_instrument_band_to_png(bin, w, h, right_x, y_top, y_bottom)
            {
                out.push(InstrumentCropItem {
                    system_id: sys.id.clone(),
                    png_base64: BASE64.encode(png_bytes),
                    width: cw,
                    height: ch,
                });
            }
        }
        out
    })?;

    Ok(ExtractInstrumentCropsResponse { session_id, crops })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_pdf_page_suffix_and_traversal() {
        assert_eq!(
            sanitize_display_filename(Some("C:\\scores\\Ode (S. 1/2)")),
            "Ode"
        );
        assert_eq!(
            sanitize_display_filename(Some("../../secret/score.pdf (p. 2/5)")),
            "score.pdf"
        );
        assert_eq!(sanitize_display_filename(None), "Notenblatt");
    }

    #[test]
    fn rejects_invalid_mime_and_empty_image_base64() {
        assert!(decode_validated_image_base64("AAAA", "image/svg+xml").is_err());
        assert!(decode_validated_image_base64("", "image/png").is_err());
    }

    #[test]
    fn native_omr_init_and_steps_work_with_session_cache() {
        let width = 900u32;
        let height = 240u32;
        let mut rgba = vec![255u8; (width * height * 4) as usize];
        for l in 0..5u32 {
            let y = 70 + l * 12;
            for yy in y..=(y + 1) {
                for x in 60..=840u32 {
                    let off = ((yy * width + x) * 4) as usize;
                    rgba[off] = 0;
                    rgba[off + 1] = 0;
                    rgba[off + 2] = 0;
                }
            }
        }

        let mut png_bytes = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            encoder.write_header().unwrap().write_image_data(&rgba).unwrap();
        }

        let cache = Mutex::new(SessionCache::default());
        let init = guided_init_impl(
            &cache,
            GuidedInitPayload {
                file_base64: BASE64.encode(&png_bytes),
                mime_type: "image/png".to_string(),
                filename: "test.png".to_string(),
            },
        )
        .unwrap();
        let session_id = init["sessionId"].as_str().unwrap().to_string();
        let systems: Vec<GuidedStaffSystem> =
            serde_json::from_value(init["systems"].clone()).unwrap();
        assert_eq!(systems.len(), 1);

        let step2 = guided_step_impl(
            &cache,
            GuidedStepPayload {
                session_id: Some(session_id.clone()),
                target_step: 2,
                systems,
                ..Default::default()
            },
        )
        .unwrap();
        assert!(step2.barlines.is_some());

        let raster = get_session_raster_impl(
            &cache,
            SessionRasterPayload {
                session_id: Some(session_id),
                ..Default::default()
            },
        )
        .unwrap();
        assert!(raster.width > 0 && raster.height > 0 && !raster.bin_base64.is_empty());
    }

    #[test]
    fn tessdata_reader_blocks_invalid_lang() {
        let paths = AppPaths {
            app_dir: std::path::PathBuf::from("/tmp/app"),
            data_dir: std::path::PathBuf::from("/tmp/data"),
            exports_dir: std::path::PathBuf::from("/tmp/data/exports"),
            runtime_config_path: std::path::PathBuf::from("/tmp/data/runtime-config.json"),
            tessdata_dir: std::path::PathBuf::from("/tmp/app/tessdata"),
            is_portable: false,
        };
        assert!(read_tessdata_file_impl(&paths, None, "../etc/passwd").is_err());
        assert!(read_tessdata_file_impl(&paths, None, "fra").is_err());
    }
}
