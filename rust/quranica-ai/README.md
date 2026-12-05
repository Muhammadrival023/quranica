# quranica_ai (Rust)

Pure Rust port of the Quranica AI chat-stream logic from
`src/services/apiClient.ts` (`streamChatMessage` SSE parsing).

- `parse_sse_line` — one SSE `data:` line
- `accumulate_sse` — whole SSE body to text, model, done
- `ChatMode` — tafsir / master / maqashid / genz / deep_research
- `remaining_quota` — quota left, never negative

Plus `src/tafsir.rs` — port of the Tafsir output system
(`api/tafsirOutputSpec.cjs`): Gemini model router, academic rules
(IMRAD + APA, Pedoman UIN SGD 2022), per-mode prompts, completion check.
Output identical to the JS and Python versions (parity-tested).
Run the parity example: `cargo run --example tafsir_prompt -- tafsir gemini-3.1-flash-lite`

No network, no API key. Run: `cargo test`
