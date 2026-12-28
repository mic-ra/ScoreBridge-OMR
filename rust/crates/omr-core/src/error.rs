use std::fmt;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OmrError {
    InvalidImage(String),
    ImageTooLarge(String),
    UnsupportedFormat(String),
    SessionNotFound(String),
    InvalidInput(String),
}

impl fmt::Display for OmrError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            OmrError::InvalidImage(msg)
            | OmrError::ImageTooLarge(msg)
            | OmrError::UnsupportedFormat(msg)
            | OmrError::SessionNotFound(msg)
            | OmrError::InvalidInput(msg) => write!(f, "{msg}"),
        }
    }
}

impl std::error::Error for OmrError {}

impl From<png::DecodingError> for OmrError {
    fn from(err: png::DecodingError) -> Self {
        OmrError::InvalidImage(format!("Ungültige PNG-Datei: {err}"))
    }
}

impl From<png::EncodingError> for OmrError {
    fn from(err: png::EncodingError) -> Self {
        OmrError::InvalidImage(format!("PNG-Kodierung fehlgeschlagen: {err}"))
    }
}

impl From<jpeg_decoder::Error> for OmrError {
    fn from(err: jpeg_decoder::Error) -> Self {
        OmrError::InvalidImage(format!("Ungültige JPEG-Datei: {err}"))
    }
}
