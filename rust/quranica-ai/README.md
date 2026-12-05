# quranica_ai (Rust)

Pure Rust port of the Quranica AI chat-stream logic from
`src/services/apiClient.ts` (`streamChatMessage` SSE parsing).

- `parse_sse_line` — one SSE `data:` line
- `accumulate_sse` — whole SSE body to text, model, done
- `ChatMode` — tafsir / master / maqashid / genz / deep_research
- `remaining_quota` — quota left, never negative

No network, no API key. Run: `cargo test`
