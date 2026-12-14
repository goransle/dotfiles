"""Policy parity checks, without running any candidate command."""

import ast
import importlib.util
import json
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("laya_codex_safety", ROOT / "laya-codex/safety.py")
SAFETY = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SAFETY)
SOURCE = (ROOT / "laya-approval/safety.ts").read_text()
SOURCE_TESTS = (ROOT / "laya-approval/safety.test.ts").read_text()


def read_table(text, pattern):
    return {
        quoted or bare: frozenset(json.loads(values or "[]"))
        for quoted, bare, values in re.findall(pattern, text, re.MULTILINE)
    }


TABLE = read_table(
    SOURCE,
    r'^  (?:(?:"([^"]+)")|(\w+)): new Set\((\[[^\n]*\])?\),$',
)


class SafetyTests(unittest.TestCase):
    def test_exact_source_tables(self):
        source_test_table = read_table(
            SOURCE_TESTS,
            r'^    (?:(?:"([^"]+)")|(\w+)): (\[[^\n]*\]),$',
        )
        self.assertEqual(len(TABLE), 21)
        self.assertEqual(TABLE, source_test_table)
        self.assertEqual(SAFETY._OPTIONS, TABLE)

    def test_all_source_examples(self):
        groups = re.findall(r'test\.each\(\[(.*?)\]\)\("([^"]+)"', SOURCE_TESTS, re.DOTALL)
        self.assertEqual(len(groups), 4)
        for body, label in groups:
            examples = re.findall(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', body)
            self.assertTrue(examples)
            for literal in examples:
                command = ast.literal_eval(literal)
                with self.subTest(command=command, source_group=label):
                    self.assertIs(SAFETY.is_allowlisted(command), label.startswith("allows"))

    def test_every_option_across_every_command(self):
        all_options = set().union(*TABLE.values()) | {"-", "--", "--unknown", "-5"}
        for name, options in TABLE.items():
            with self.subTest(command=name):
                self.assertTrue(SAFETY.is_allowlisted(name))
                self.assertTrue(SAFETY.is_allowlisted(f"{name} positional ./-file x=y"))
            for option in all_options:
                expected = option in options or (option in ("-1", "-5") and name in ("head", "tail", "git log"))
                with self.subTest(command=name, option=option):
                    self.assertIs(SAFETY.is_allowlisted(f"{name} {option}"), expected)
            for option in options:
                for mutation in (option + "x", option + "=x"):
                    with self.subTest(command=name, mutation=mutation):
                        self.assertFalse(SAFETY.is_allowlisted(f"{name} {mutation}"))

    def test_ascii_alphabet_and_unicode(self):
        alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_./:=@%+,-"
        for char in map(chr, range(128)):
            with self.subTest(char=repr(char)):
                self.assertIs(SAFETY.is_allowlisted("cat x" + char + "x"), char in alphabet or char == " ")
        for char in ("é", "中", "١", "１", "\u00a0", "\u200b", "\u2028", "\u2029", "\ufeff", "😀"):
            with self.subTest(char=char):
                self.assertFalse(SAFETY.is_allowlisted("cat x" + char))

    def test_spacing_executables_and_assignments(self):
        for command in (
            " cat", "cat ", "cat  file", "cat\tfile", "cat\nfile", "cat\rfile",
            "cat\n", "cat\r\n", "git  status", "/bin/cat", "./cat", "bin/cat",
            "cat=x", "X=x cat", "env cat", "command cat", "CAT", "Git status",
            "git Status", "git", "git --version", "git status -s;pwd",
        ):
            with self.subTest(command=command):
                self.assertFalse(SAFETY.is_allowlisted(command))
        for command in ("cat x=y", "cat ../file", "git status -s -s", "pwd arbitrary"):
            with self.subTest(command=command):
                self.assertTrue(SAFETY.is_allowlisted(command))

    def test_numeric_boundaries(self):
        accepted = ("-0", "-1", "-9", "-10", "-999", "-9999", "-0000", "-0001", "-0999")
        rejected = ("-", "--1", "-10000", "-00000", "-1.0", "-1x", "-١", "-１")
        for name, options in TABLE.items():
            for option in accepted + rejected:
                expected = option in options or (name in ("head", "tail", "git log") and option in accepted)
                with self.subTest(command=name, option=option):
                    self.assertIs(SAFETY.is_allowlisted(f"{name} {option}"), expected)

    def test_wrong_runtime_types(self):
        for value in (None, True, False, 0, 1, 1.5, b"ls", [], {}, ["ls"], object()):
            with self.subTest(value=value):
                self.assertFalse(SAFETY.is_allowlisted(value))


if __name__ == "__main__":
    unittest.main()
