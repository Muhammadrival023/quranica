"""Tes unit + paritas untuk python/quranica_tafsir/tafsir_output.py.

Jalankan dari root repo:  python3 -m unittest discover -s python -v
Tes paritas membandingkan output Python dengan versi JS (node) dan versi
Rust (cargo run --example tafsir_prompt); keduanya di-skip bila tool-nya
tidak ada di mesin.
"""
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from quranica_tafsir.tafsir_output import (
    build_system_instruction,
    is_complete_output,
    resolve_chat_model,
)

MODES = ["tafsir", "master", "maqashid", "genz", "deep_research"]
MODELS = ["gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-flash-latest", "bogus"]
REPO_ROOT = Path(__file__).resolve().parents[2]


class TestSpec(unittest.TestCase):
    def test_semua_mode_semua_model_punya_kaidah(self):
        for mode in MODES:
            for key in MODELS:
                p = build_system_instruction(mode, key, "[Sumber #1] Test")
                for wajib in ("IMRAD", "APA", "Wallahu", "Daftar Pustaka", "[Sumber #1]"):
                    self.assertIn(wajib, p, f"{mode} {key} kehilangan {wajib}")

    def test_router_sama_dengan_js(self):
        self.assertEqual(
            resolve_chat_model("gemini-3.1-flash-lite")["gemini_candidates"],
            ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-latest"],
        )
        self.assertEqual(
            resolve_chat_model("gemini-3.8-flash")["gemini_candidates"],
            ["gemini-3.5-flash", "gemini-3.8-flash", "gemini-flash-latest"],
        )
        self.assertEqual(
            resolve_chat_model("gemini-flash-latest")["gemini_candidates"],
            ["gemini-flash-latest", "gemini-3.5-flash", "gemini-3.5-flash-lite"],
        )
        self.assertEqual(resolve_chat_model("bogus")["label"], "Gemini 3.1 Flash Lite")
        self.assertEqual(resolve_chat_model("gemini-3.8-flash")["depth"], "mendalam")
        self.assertEqual(resolve_chat_model("gemini-3.1-flash-lite")["max_output_tokens"], 8192)
        self.assertAlmostEqual(resolve_chat_model("gemini-3.8-flash")["temperature"], 0.7)

    def test_cek_tuntas(self):
        self.assertTrue(
            is_complete_output(
                "Kesimpulan paragraf. Daftar Pustaka: Ibnu Katsir, 2003. Tafsir. Pustaka."
            )
        )
        self.assertFalse(is_complete_output("jawaban terpotong di tengah"))
        self.assertFalse(is_complete_output("Kesimpulan saja, tanpa referensi."))
        self.assertFalse(is_complete_output(""))


@unittest.skipUnless(shutil.which("node"), "node tidak tersedia")
class TestParitasJs(unittest.TestCase):
    def test_prompt_python_sama_dengan_js(self):
        js = (
            "const s = require('./api/tafsirOutputSpec.cjs');"
            "for (const mode of %s) { for (const mk of %s) {"
            " process.stdout.write(s.buildSystemInstruction(mode, mk, { referenceContext: '[Sumber #1] Test' }) + '\\u0000'); } }"
            % (MODES, MODELS[:3])
        )
        out = subprocess.run(
            ["node", "-e", js], cwd=REPO_ROOT, capture_output=True, text=True, check=True
        ).stdout.split("\u0000")[:-1]
        self.assertEqual(len(out), 15)
        i = 0
        for mode in MODES:
            for key in MODELS[:3]:
                py = build_system_instruction(mode, key, "[Sumber #1] Test")
                self.assertEqual(py, out[i], f"paritas JS gagal: {mode} {key}")
                i += 1


@unittest.skipUnless(
    shutil.which("cargo") or (Path.home() / ".cargo" / "bin" / "cargo").exists(),
    "cargo tidak tersedia",
)
class TestParitasRust(unittest.TestCase):
    def test_prompt_python_sama_dengan_rust(self):
        cargo = shutil.which("cargo") or str(Path.home() / ".cargo" / "bin" / "cargo")
        crate = Path.home() / "workspace" / "quranica-rust-ai"
        self.assertTrue((crate / "Cargo.toml").exists(), "crate Rust tidak ditemukan")
        for mode in MODES:
            for key in MODELS[:3]:
                out = subprocess.run(
                    [cargo, "run", "--quiet", "--example", "tafsir_prompt", "--", mode, key],
                    cwd=crate, capture_output=True, text=True, check=True,
                ).stdout
                py = build_system_instruction(mode, key, "[Sumber #1] Test")
                self.assertEqual(py, out, f"paritas Rust gagal: {mode} {key}")


if __name__ == "__main__":
    unittest.main()
