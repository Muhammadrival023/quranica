# Quranica AI — Versi Python

Port Python dari sistem output Tab Tafsir (`api/tafsirOutputSpec.cjs`).
Satu aturan, tiga bahasa: **JS (server)**, **Rust** (`rust/quranica-ai/src/tafsir.rs`),
dan **Python** (folder ini) menghasilkan system prompt yang **identik**
(dites paritas).

## Isi

- `quranica_tafsir/tafsir_output.py` — router model, kaidah akademik
  (IMRAD + sitasi APA + Daftar Pustaka, Pedoman UIN SGD 2022), prompt per
  mode (tafsir / master / maqashid / genz / deep_research), deteksi tuntas.
- `tests/test_tafsir_output.py` — tes unit + paritas vs JS dan Rust.

## Pakai

```python
from quranica_tafsir.tafsir_output import build_system_instruction

prompt = build_system_instruction(
    mode="tafsir",
    model_key="gemini-3.1-flash-lite",
    reference_context="[Sumber #1] Tafsir Ibnu Katsir ...",
)
```

## Tes

Dari root repo:

```bash
python3 -m unittest discover -s python -v
```

Tes paritas membandingkan output Python dengan versi JS (butuh `node`)
dan versi Rust (butuh `cargo` + crate di `~/workspace/quranica-rust-ai`);
keduanya di-skip otomatis bila tool-nya tidak ada.
