//! Port of Quranica AI chat stream logic from
//! Muhammadrival023/quranica `src/services/apiClient.ts`
//! (`streamChatMessage` SSE parsing, chat modes, quota).
//! Pure functions only. No network, no API key.

pub mod tafsir;

/// Chat mode. Default: `tafsir`.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub enum ChatMode {
    #[default]
    Tafsir,
    Master,
    Maqashid,
    Genz,
    DeepResearch,
}

impl std::str::FromStr for ChatMode {
    type Err = std::convert::Infallible;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        Ok(match s {
            "master" => ChatMode::Master,
            "maqashid" => ChatMode::Maqashid,
            "genz" => ChatMode::Genz,
            "deep_research" => ChatMode::DeepResearch,
            _ => ChatMode::Tafsir,
        })
    }
}

impl ChatMode {
    pub fn as_str(self) -> &'static str {
        match self {
            ChatMode::Tafsir => "tafsir",
            ChatMode::Master => "master",
            ChatMode::Maqashid => "maqashid",
            ChatMode::Genz => "genz",
            ChatMode::DeepResearch => "deep_research",
        }
    }
}

/// Default models, matching `apiClient.ts`.
pub const CHAT_MODEL: &str = "gemini-3.8-flash";
pub const STREAM_MODEL: &str = "gemini-3.1-flash-lite";

/// One parsed SSE `data:` line. Mirrors the TS payload handling:
/// `chunk` wins over `text`, `error` throws, bad JSON is ignored.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct SseEvent {
    pub chunk: String,
    pub model: Option<String>,
    pub done: bool,
}

pub fn parse_sse_line(line: &str) -> Result<Option<SseEvent>, String> {
    let t = line.trim();
    let Some(raw) = t.strip_prefix("data:") else {
        return Ok(None);
    };
    let raw = raw.trim();
    if raw.is_empty() {
        return Ok(None);
    }
    let v: serde_json::Value = match serde_json::from_str(raw) {
        Ok(v) => v,
        Err(_) => return Ok(None), // TS swallows JSON parse errors
    };
    if let Some(e) = v.get("error").and_then(|e| e.as_str()) {
        return Err(e.to_string());
    }
    let chunk = v
        .get("chunk")
        .or_else(|| v.get("text"))
        .and_then(|c| c.as_str())
        .unwrap_or("")
        .to_string();
    Ok(Some(SseEvent {
        chunk,
        model: v
            .get("model")
            .and_then(|m| m.as_str())
            .map(|s| s.to_string()),
        done: v.get("done").and_then(|d| d.as_bool()).unwrap_or(false),
    }))
}

/// Feed whole SSE body. Returns (accumulated text, last model, done).
/// Matches TS: `connected` handshake only updates model, `done` ends.
pub fn accumulate_sse(body: &str, model: &str) -> Result<(String, String, bool), String> {
    let mut text = String::new();
    let mut model = model.to_string();
    let mut done = false;
    for line in body.lines() {
        if let Some(ev) = parse_sse_line(line)? {
            text.push_str(&ev.chunk);
            if let Some(m) = ev.model {
                model = m;
            }
            if ev.done {
                done = true;
            }
        }
    }
    Ok((text, model, done))
}

/// Remaining quota. `None` limit = unlimited. Never negative.
pub fn remaining_quota(limit: Option<u64>, used: u64) -> Option<u64> {
    limit.map(|l| l.saturating_sub(used))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn chunk_and_text() {
        assert_eq!(
            parse_sse_line(r#"data: {"chunk":"Halo "}"#)
                .unwrap()
                .unwrap()
                .chunk,
            "Halo "
        );
        assert_eq!(
            parse_sse_line(r#"data: {"text":"dunia"}"#)
                .unwrap()
                .unwrap()
                .chunk,
            "dunia"
        );
    }
    #[test]
    fn bad_json_ignored_and_error_throws() {
        assert_eq!(parse_sse_line("data: not-json").unwrap(), None);
        assert_eq!(parse_sse_line("data:").unwrap(), None);
        assert_eq!(parse_sse_line("event: ping").unwrap(), None);
        assert!(parse_sse_line(r#"data: {"error":"gagal"}"#).is_err());
    }
    #[test]
    fn accumulate_stream() {
        let body = "data: {\"connected\":true,\"model\":\"gemini-3.8-flash\"}\n\ndata: {\"chunk\":\"Halo \"}\ndata: {\"text\":\"dunia\",\"done\":true}\n";
        assert_eq!(
            accumulate_sse(body, STREAM_MODEL).unwrap(),
            (
                "Halo dunia".to_string(),
                "gemini-3.8-flash".to_string(),
                true
            )
        );
    }
    #[test]
    fn modes_and_quota() {
        assert_eq!("bogus".parse::<ChatMode>().unwrap(), ChatMode::Tafsir);
        assert_eq!(ChatMode::DeepResearch.as_str(), "deep_research");
        assert_eq!(remaining_quota(Some(10), 3), Some(7));
        assert_eq!(remaining_quota(Some(10), 99), Some(0));
        assert_eq!(remaining_quota(None, 99), None);
    }
}
