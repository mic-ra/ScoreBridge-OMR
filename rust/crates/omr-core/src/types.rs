use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum NoteType {
    #[serde(rename = "whole")]
    Whole,
    #[serde(rename = "half")]
    Half,
    #[serde(rename = "quarter")]
    Quarter,
    #[serde(rename = "eighth")]
    Eighth,
    #[serde(rename = "16th")]
    Sixteenth,
    #[serde(rename = "32nd")]
    ThirtySecond,
    #[serde(rename = "64th")]
    SixtyFourth,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ClefType {
    Treble,
    Bass,
    Alto,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum BarlineKind {
    Single,
    Double,
    Final,
    RepeatStart,
    RepeatEnd,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StemDirection {
    Up,
    Down,
    None,
    Both,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum StaffGroupType {
    Single,
    System,
    Bracket,
    GrandStaff,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ArcKind {
    Tie,
    Slur,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ArcPlacement {
    Above,
    Below,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PitchStep {
    C,
    D,
    E,
    F,
    G,
    A,
    B,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pitch {
    pub step: PitchStep,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub alter: Option<i8>,
    pub octave: i8,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstrumentTranspose {
    pub diatonic: i8,
    pub chromatic: i8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub octave_change: Option<i8>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedStaffSystem {
    pub id: String,
    pub left_x: f64,
    pub right_x: f64,
    pub left_top_y: f64,
    pub left_bottom_y: f64,
    pub right_top_y: f64,
    pub right_bottom_y: f64,
    pub line_thickness: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub accolade_index: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track_index: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub part_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub part_abbreviation: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub transpose: Option<InstrumentTranspose>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub midi_program: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub staff_group_type: Option<StaffGroupType>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub grand_staff_group_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice_count: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chords_enabled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lyrics_enabled: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedBarline {
    pub id: String,
    pub system_id: String,
    pub x: f64,
    pub kind: BarlineKind,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedClefItem {
    pub system_id: String,
    pub clef: ClefType,
    pub x: f64,
    pub y_top: f64,
    pub y_bottom: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedKeySignatureBox {
    pub system_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fifths: Option<i8>,
    pub x: f64,
    pub end_x: f64,
    pub y_top: f64,
    pub y_bottom: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TimeSignatureDetectedBy {
    HeaderCv,
    RhythmFallback,
    Manual,
    Inherited,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedTimeSignature {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub system_id: Option<String>,
    pub beats: u8,
    pub beat_type: u8,
    pub x: f64,
    pub y_top: f64,
    pub y_bottom: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<f64>,
    pub detected_by: TimeSignatureDetectedBy,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cleared: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NoteheadFill {
    Filled,
    Hollow,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LocalAccidental {
    None,
    Sharp,
    Flat,
    Natural,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StemSide {
    Left,
    Right,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BeamSide {
    Up,
    Down,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum VoiceAssignment {
    Single(u8),
    Both(String),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedNotehead {
    pub id: String,
    pub system_id: String,
    pub x: f64,
    pub y: f64,
    pub fill: NoteheadFill,
    pub staff_pos: i32,
    pub preliminary_pitch: Pitch,
    pub stem_direction: StemDirection,
    pub stem_length: f64,
    pub beam_level: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub up_stem_side: Option<StemSide>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub down_stem_side: Option<StemSide>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub down_stem_length: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub down_beam_level: Option<u8>,
    pub dots: u8,
    pub note_type: NoteType,
    pub duration_beats: f64,
    pub local_accidental: LocalAccidental,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub final_pitch: Option<Pitch>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice: Option<VoiceAssignment>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voices: Option<Vec<u8>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedLedgerLine {
    pub id: String,
    pub system_id: String,
    pub x0: f64,
    pub x1: f64,
    pub y: f64,
    pub staff_pos: i32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedBeamSpan {
    pub id: String,
    pub system_id: String,
    pub start_x: f64,
    pub end_x: f64,
    pub start_y: f64,
    pub end_y: f64,
    pub mean_thickness: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedBeam {
    pub id: String,
    pub system_id: String,
    pub note_ids: Vec<String>,
    pub stem_side: BeamSide,
    pub beam_level: u8,
    pub start_x: f64,
    pub start_y: f64,
    pub end_x: f64,
    pub end_y: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedRest {
    pub id: String,
    pub system_id: String,
    pub x: f64,
    pub y: f64,
    pub rest_type: NoteType,
    pub dots: u8,
    pub duration_beats: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice: Option<VoiceAssignment>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voices: Option<Vec<u8>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedArc {
    pub id: String,
    pub system_id: String,
    pub kind: ArcKind,
    pub start_note_id: String,
    pub end_note_id: String,
    pub placement: ArcPlacement,
    pub arch_height: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice: Option<VoiceAssignment>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voices: Option<Vec<u8>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricRowBand {
    pub id: String,
    pub system_id: String,
    pub y_top: f64,
    pub y_bottom: f64,
    pub verses: Vec<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repeats: Option<Vec<u32>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricSearchBand {
    pub top_y: f64,
    pub bottom_y: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rows: Option<Vec<LyricRowBand>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreprocessSessionMeta {
    pub session_id: String,
    pub filename: String,
    pub image_width: u32,
    pub image_height: u32,
    pub otsu_threshold: u8,
    pub used_adaptive: bool,
    pub skew_angle_deg: f64,
    pub preprocessing_info: String,
    pub normalized_png_data_url: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub session_id: String,
    pub filename: String,
    pub width: u32,
    pub height: u32,
    pub otsu_threshold: u8,
    pub used_adaptive: bool,
    pub skew_angle_deg: f64,
    pub preprocessing_info: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChordSearchBand {
    pub top_y: f64,
    pub bottom_y: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidedHarmonyItem {
    #[serde(default)]
    pub id: String,
    pub system_id: String,
    #[serde(default)]
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassicalOmrNote {
    pub id: String,
    pub is_rest: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pitch: Option<Pitch>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chord_pitches: Option<Vec<Pitch>>,
    #[serde(rename = "type")]
    pub note_type: NoteType,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dots: Option<u8>,
    pub duration_beats: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassicalOmrMeasure {
    pub number: u32,
    pub notes: Vec<ClassicalOmrNote>,
    pub confidence: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_pickup: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub implicit: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note_hint: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ClassicalClefHint {
    Auto,
    Treble,
    Bass,
    Alto,
}

impl Default for ClassicalClefHint {
    fn default() -> Self {
        Self::Auto
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassicalOmrOptions {
    #[serde(default)]
    pub filename: Option<String>,
    #[serde(default)]
    pub clef_hint: ClassicalClefHint,
    #[serde(default = "default_true")]
    pub auto_quantize: bool,
    #[serde(default = "default_true")]
    pub include_dynamics: bool,
}

fn default_true() -> bool {
    true
}

impl Default for ClassicalOmrOptions {
    fn default() -> Self {
        Self {
            filename: None,
            clef_hint: ClassicalClefHint::Auto,
            auto_quantize: true,
            include_dynamics: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassicalOmrResult {
    pub key_fifths: i8,
    pub time_beats: u8,
    pub time_beat_type: u8,
    pub clef: ClefType,
    pub measures: Vec<ClassicalOmrMeasure>,
    pub diagnostics: Vec<String>,
    pub width: u32,
    pub height: u32,
    pub otsu_threshold: u8,
    pub used_adaptive: bool,
    pub skew_angle_deg: f64,
    pub system_count: usize,
    pub avg_gap: f64,
    pub total_detected_notes: usize,
}

