//! Cetak system instruction (mode + model dari argumen) untuk uji paritas
//! dengan versi JS (`api/tafsirOutputSpec.cjs`) dan Python.
//! Pakai: cargo run --example tafsir_prompt -- tafsir gemini-3.1-flash-lite
use quranica_ai::tafsir::build_system_instruction;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let mode = args
        .get(1)
        .map(|s| s.as_str())
        .unwrap_or("tafsir")
        .parse::<quranica_ai::ChatMode>()
        .unwrap_or(quranica_ai::ChatMode::Tafsir);
    let model = args
        .get(2)
        .map(|s| s.as_str())
        .unwrap_or("gemini-3.1-flash-lite");
    print!(
        "{}",
        build_system_instruction(
            mode,
            model,
            Some("[Sumber #1] Test"),
            None,
            None,
            None,
            None,
            None,
            None,
            None,
            None
        )
    );
}
