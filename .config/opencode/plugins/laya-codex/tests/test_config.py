from dataclasses import FrozenInstanceError
import os
from pathlib import Path
import sys
import tempfile
import traceback
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import ConfigurationError, Settings, load_settings


class SettingsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(
            dir="/private/var/folders/dr/m80rcwms0td2nf_67npgfjl40000gp/T/opencode"
        )
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.model = self.root / "private-model"
        self.model.mkdir()
        self.file = self.root / "private-file"
        self.file.write_text("fixture")
        self.file.chmod(0o600)
        self.env = {
            "LAYA_PYTHON": sys.executable,
            "LAYA_MODEL_DIR": str(self.model),
        }

    def assert_invalid(self, env, code):
        with self.assertRaises(ConfigurationError) as caught:
            load_settings(env)
        self.assertEqual(str(caught.exception), code)
        formatted = "".join(traceback.format_exception(caught.exception))
        self.assertNotIn(str(self.root), formatted)
        self.assertNotIn("private-secret", formatted)

    def test_defaults_and_unrelated_keys(self):
        self.env["UNRELATED"] = "private-secret"
        settings = load_settings(self.env)
        self.assertEqual(settings, Settings(Path(sys.executable), self.model, "shadow", 0.8, 15))

    def test_auto_and_numeric_boundaries(self):
        for minimum in ("0.500001", "1", ".8", "8e-1"):
            for timeout in ("1", "30"):
                with self.subTest(minimum=minimum, timeout=timeout):
                    settings = load_settings({**self.env, "LAYA_MODE": "auto",
                                              "LAYA_MIN_SAFE": minimum,
                                              "LAYA_TIMEOUT_SECONDS": timeout})
                    self.assertEqual(settings.mode, "auto")
                    self.assertEqual(settings.min_safe, float(minimum))
                    self.assertEqual(settings.timeout_seconds, int(timeout))

    def test_immutable(self):
        settings = load_settings(self.env)
        for field, value in (("python", self.file), ("model_dir", self.root),
                             ("mode", "auto"), ("min_safe", 1.0), ("timeout_seconds", 1)):
            with self.subTest(field=field), self.assertRaises(FrozenInstanceError):
                setattr(settings, field, value)

    def test_none_uses_environment_and_empty_mapping_does_not(self):
        with patch.dict(os.environ, self.env, clear=True):
            self.assertEqual(load_settings(), load_settings(self.env))
            self.assert_invalid({}, "python_invalid")

    def test_required_paths(self):
        for key, code in (("LAYA_PYTHON", "python_invalid"),
                          ("LAYA_MODEL_DIR", "model_dir_invalid")):
            missing = dict(self.env)
            del missing[key]
            with self.subTest(key=key, case="missing"):
                self.assert_invalid(missing, code)
            wrong_kind = self.model if key == "LAYA_PYTHON" else self.file
            for value in ("", "relative/private-secret", "~/private-secret", "$HOME/private-secret",
                          str(self.root / "missing-private-secret"), str(wrong_kind),
                          str(self.root) + "\x00private-secret"):
                with self.subTest(key=key, value=value):
                    self.assert_invalid({**self.env, key: value}, code)

    def test_python_must_be_executable(self):
        self.assert_invalid({**self.env, "LAYA_PYTHON": str(self.file)}, "python_invalid")

    def test_path_os_errors_are_private(self):
        for method, code in (("is_file", "python_invalid"), ("is_dir", "model_dir_invalid")):
            with self.subTest(method=method), patch.object(Path, method, side_effect=OSError("private-secret")):
                self.assert_invalid(self.env, code)

    def test_mode_requires_exact_opt_in(self):
        for value in ("", "AUTO", "Auto", " auto", "auto ", "true", "private-secret"):
            with self.subTest(value=value):
                self.assert_invalid({**self.env, "LAYA_MODE": value}, "mode_invalid")

    def test_invalid_min_safe(self):
        for value in ("", "0", "0.5", "-1", "1.00001", "nan", "NaN", "inf", "-inf",
                      "1e999", "private-secret", "0,8", "0.8x", " 0.8", "0.8 ", "0_8"):
            with self.subTest(value=value):
                self.assert_invalid({**self.env, "LAYA_MIN_SAFE": value}, "min_safe_invalid")

    def test_invalid_timeout(self):
        for value in ("", "0", "31", "-1", "+1", "1.0", "1e1", "nan", "inf",
                      "private-secret", " 15", "15 ", "1_5", "１５", "9" * 5000):
            with self.subTest(value=value):
                self.assert_invalid({**self.env, "LAYA_TIMEOUT_SECONDS": value}, "timeout_invalid")


if __name__ == "__main__":
    unittest.main()
