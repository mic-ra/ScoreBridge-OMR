use std::sync::atomic::{AtomicU64, Ordering};

use crate::types::{PreprocessSessionMeta, SessionInfo};

pub const MAX_CACHED_SESSIONS: usize = 8;

static NEXT_SESSION_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone)]
pub struct CachedSession {
    pub session_id: String,
    pub filename: String,
    pub width: u32,
    pub height: u32,
    pub bin: Vec<u8>,
    pub otsu_threshold: u8,
    pub used_adaptive: bool,
    pub skew_angle_deg: f64,
    pub preprocessing_info: String,
}

impl CachedSession {
    pub fn to_info(&self) -> SessionInfo {
        SessionInfo {
            session_id: self.session_id.clone(),
            filename: self.filename.clone(),
            width: self.width,
            height: self.height,
            otsu_threshold: self.otsu_threshold,
            used_adaptive: self.used_adaptive,
            skew_angle_deg: self.skew_angle_deg,
            preprocessing_info: self.preprocessing_info.clone(),
        }
    }

    pub fn to_preprocess_meta(&self, normalized_png_data_url: String) -> PreprocessSessionMeta {
        PreprocessSessionMeta {
            session_id: self.session_id.clone(),
            filename: self.filename.clone(),
            image_width: self.width,
            image_height: self.height,
            otsu_threshold: self.otsu_threshold,
            used_adaptive: self.used_adaptive,
            skew_angle_deg: self.skew_angle_deg,
            preprocessing_info: self.preprocessing_info.clone(),
            normalized_png_data_url,
        }
    }
}

#[derive(Debug)]
pub struct SessionCache {
    max_entries: usize,
    entries: Vec<CachedSession>,
}

impl Default for SessionCache {
    fn default() -> Self {
        Self::new(MAX_CACHED_SESSIONS)
    }
}

impl SessionCache {
    pub fn new(max_entries: usize) -> Self {
        Self {
            max_entries: max_entries.max(1),
            entries: Vec::with_capacity(max_entries.max(1)),
        }
    }

    pub fn next_session_id() -> String {
        let seq = NEXT_SESSION_SEQ.fetch_add(1, Ordering::Relaxed);
        format!("omr-session-{seq:08x}")
    }

    pub fn insert(&mut self, session: CachedSession) {
        if let Some(pos) = self
            .entries
            .iter()
            .position(|entry| entry.session_id == session.session_id)
        {
            self.entries.remove(pos);
        } else if self.entries.len() >= self.max_entries {
            // Evict least-recently-used entry at index 0
            self.entries.remove(0);
        }
        self.entries.push(session);
    }

    pub fn get(&mut self, session_id: &str) -> Option<&CachedSession> {
        let pos = self
            .entries
            .iter()
            .position(|entry| entry.session_id == session_id)?;
        if pos + 1 < self.entries.len() {
            let entry = self.entries.remove(pos);
            self.entries.push(entry);
        }
        self.entries.last()
    }

    pub fn peek(&self, session_id: &str) -> Option<&CachedSession> {
        self.entries
            .iter()
            .find(|entry| entry.session_id == session_id)
    }

    pub fn contains(&self, session_id: &str) -> bool {
        self.entries
            .iter()
            .any(|entry| entry.session_id == session_id)
    }

    pub fn remove(&mut self, session_id: &str) -> bool {
        if let Some(pos) = self
            .entries
            .iter()
            .position(|entry| entry.session_id == session_id)
        {
            self.entries.remove(pos);
            true
        } else {
            false
        }
    }

    pub fn clear(&mut self) {
        self.entries.clear();
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dummy_session(id: &str) -> CachedSession {
        CachedSession {
            session_id: id.to_string(),
            filename: format!("{id}.png"),
            width: 10,
            height: 10,
            bin: vec![0; 100],
            otsu_threshold: 160,
            used_adaptive: false,
            skew_angle_deg: 0.0,
            preprocessing_info: "10×10 px · Otsu 160/255".to_string(),
        }
    }

    #[test]
    fn lru_evicts_oldest_when_exceeding_max_8() {
        let mut cache = SessionCache::default();
        for i in 1..=8 {
            cache.insert(dummy_session(&format!("s{i}")));
        }
        assert_eq!(cache.len(), 8);

        // Touch s1 so s2 becomes the LRU entry
        assert!(cache.get("s1").is_some());

        cache.insert(dummy_session("s9"));
        assert_eq!(cache.len(), 8);
        assert!(cache.contains("s1"));
        assert!(!cache.contains("s2"));
        assert!(cache.contains("s9"));
    }
}
