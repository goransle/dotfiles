import copy
import importlib.util
import io
import json
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location("infer", Path(__file__).parents[1] / "infer.py")
infer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(infer)
MODEL_DIR = Path(__file__).parent.resolve()


class Tokenizer:
    mask_token = "[MASK]"
    sep_token_id = 2

    def __call__(self, text, add_special_tokens=False):
        return {"input_ids": [ord(c) for c in text]}


class Common:
    def render_options(self, q):
        return list(q["crit"])

    def build_prefix(self, tok, q, head_len, return_stats=False):
        return [1, 3, 4, 5, 2], [1, 2, 3], {"options": 3, "options_distinct": 3, "tokens_per_option": None}


class Agent:
    cfg = {"max_len": 512, "head_max_len": 192}
    tok = Tokenizer()

    def __init__(self, label="safe"):
        self.label = label
        self.seen = []

    def _question(self, qid, definition):
        return {"t": definition["type"], "ins": definition["instructions"], "crit": dict.fromkeys(definition["criteria"])}

    def prepare(self, state, questions):
        q = self._question("assessment", questions["assessment"])
        prefix, markers, stats = Common().build_prefix(self.tok, q, 192)
        ids = self.tok(state)["input_ids"]
        return [{"ids": prefix + ids + [2], "markers": markers, "qtype": 0, "options": stats, "state_stats": {"state_tokens": len(ids), "state_tokens_used": len(ids), "state_tokens_dropped": 0, "truncated": False}}], [q]

    def predict(self, state, questions):
        self.seen.append((state, copy.deepcopy(questions)))
        print("secret command/path diagnostic")
        print("secret stderr", file=infer.sys.stderr)
        os.write(1, b"native secret stdout\n")
        os.write(2, b"native secret stderr\n")
        return {"answers": {"assessment": {"type": "choice", "choice": self.label, "probabilities": {label: 0.8 if label == self.label else 0.1 for label in infer.LABELS}}}, "usage": {"input_tokens": len(state) + 6, "state_tokens": len(state), "state_tokens_dropped": 0, "output_tokens": 0, "truncated": False, "truncated_questions": []}}


class AdapterTests(unittest.TestCase):
    def provenance(self, commit=infer.COMMIT):
        return json.dumps({"url": "https://github.com/mizorewww/laya-mlx", "vcs_info": {"vcs": "git", "commit_id": commit}})

    def run_adapter(self, raw=None, agent=None, common=None, metadata=None, import_error=None, load_error=None):
        agent = agent or Agent()
        loader = unittest.mock.Mock(return_value=agent, side_effect=load_error)
        modules = {"laya_mlx": SimpleNamespace(load=loader), "laya_mlx.common": common or Common()}
        stdout, stderr = io.StringIO(), io.StringIO()
        stdin = SimpleNamespace(buffer=io.BytesIO(raw if raw is not None else self.request()))
        distribution = SimpleNamespace(read_text=lambda name: self.provenance() if metadata is None else metadata)
        with patch.object(infer.sys, "stdin", stdin), patch.object(infer.sys, "stdout", stdout), patch.object(infer.sys, "stderr", stderr), patch.object(infer.importlib.metadata, "distribution", return_value=distribution), patch.object(infer.importlib, "import_module", side_effect=import_error or (lambda name: modules[name])), patch.dict(os.environ):
            status = infer.main()
        text = stdout.getvalue()
        self.assertLessEqual(len(text.encode()), 4096)
        self.assertEqual(text.count("\n"), 1)
        self.assertEqual(stderr.getvalue(), "")
        self.assertNotIn("secret", text)
        return status, json.loads(text), loader

    def request(self, **changes):
        request = {"version": 1, "command": "echo hello", "model_dir": str(MODEL_DIR)}
        request.update(changes)
        return json.dumps(request).encode()

    def assert_error(self, code, **kwargs):
        status, response, _ = self.run_adapter(**kwargs)
        self.assertEqual(status, 1)
        self.assertEqual(response, {"version": 1, "status": "error", "error": code})

    def test_success_labels_fidelity_and_offline(self):
        command = "echo 'do not execute'; $(touch forbidden)"
        for label in infer.LABELS:
            with self.subTest(label=label):
                agent = Agent(label)
                original = agent.predict
                def predict(state, questions):
                    self.assertEqual(os.environ["HF_HUB_OFFLINE"], "1")
                    return original(state, questions)
                agent.predict = predict
                status, response, loader = self.run_adapter(raw=self.request(command=command), agent=agent)
                self.assertEqual(status, 0)
                self.assertEqual(response["recommendation"], label)
                self.assertEqual(set(response), {"version", "status", "recommendation", "probabilities"})
                self.assertEqual(agent.seen, [(command, infer.QUESTIONS)])
                loader.assert_called_once_with(MODEL_DIR, dtype="float16")

    def test_input(self):
        for raw in (b"{", b"[]", b"{}", b"\xff", b'{"version":1,"version":1}', self.request(extra=1), self.request(version=True), self.request(version=2), self.request(command=""), self.request(command=12), self.request(command="x" * 129), self.request(command="caf\u00e9")):
            with self.subTest(raw=raw):
                self.assert_error("input_invalid", raw=raw)
        self.assert_error("input_too_large", raw=b" " * 4097)
        self.assertEqual(self.run_adapter(raw=self.request(command="x" * 128))[0], 0)

    def test_paths(self):
        for path in ("mizorewww/laya", "https://example.com/model", "./relative", str(MODEL_DIR / "missing"), __file__, "\x00", None):
            with self.subTest(path=path):
                self.assert_error("model_path_invalid", raw=self.request(model_dir=path))

    def test_provenance(self):
        for metadata in ("", "{}", "not json", self.provenance("wrong"), "null", " " * 4097, self.provenance().replace("git", "svn"), self.provenance().replace("mizorewww", "other")):
            with self.subTest(metadata=metadata):
                self.assert_error("source_unverified", metadata=metadata)
        with patch.object(infer.importlib.metadata, "distribution", side_effect=importlib.metadata.PackageNotFoundError):
            with self.assertRaises(infer.Failure) as caught:
                infer.verify_source()
            self.assertEqual(caught.exception.code, "source_unverified")
        with patch.object(infer.importlib.metadata, "distribution", return_value=SimpleNamespace(read_text=lambda name: None)):
            with self.assertRaises(infer.Failure) as caught:
                infer.verify_source()
            self.assertEqual(caught.exception.code, "source_unverified")

    def test_runtime_errors(self):
        self.assert_error("runtime_unavailable", import_error=ModuleNotFoundError("secret"))
        self.assert_error("load_failed", load_error=RuntimeError("secret"))
        agent = Agent()
        agent.predict = unittest.mock.Mock(side_effect=RuntimeError("secret"))
        self.assert_error("predict_failed", agent=agent)
        agent.prepare = None
        self.assert_error("api_incompatible", agent=agent)
        self.assert_error("api_incompatible", common=SimpleNamespace())

    def test_context_guards(self):
        self.assert_error("context_invalid", raw=self.request(command="echo [MASK]"))
        for head_len in (20, 140):
            agent = Agent()
            agent.cfg = {"head_max_len": head_len}
            self.assert_error("context_invalid", agent=agent)
        agent = Agent()
        original = agent.tok
        agent.tok = SimpleNamespace(mask_token="[MASK]")
        self.assert_error("api_incompatible", agent=agent)
        class LongOption(Tokenizer):
            def __call__(self, text, add_special_tokens=False):
                return {"input_ids": [1] * 49} if text == " safe" else super().__call__(text, add_special_tokens)
        agent.tok = LongOption()
        self.assert_error("context_invalid", agent=agent)
        agent.tok = original
        prepare = agent.prepare
        def dropped(state, questions):
            items, internal = prepare(state, questions)
            items[0]["state_stats"]["state_tokens_dropped"] = 1
            return items, internal
        agent.prepare = dropped
        self.assert_error("context_invalid", agent=agent)
        common = Common()
        build = common.build_prefix
        def clipped(*args, **kwargs):
            prefix, markers, stats = build(*args, **kwargs)
            stats["tokens_per_option"] = 4
            return prefix, markers, stats
        common.build_prefix = clipped
        self.assert_error("context_invalid", common=common)

    def test_preparation_mismatch_and_overflow(self):
        for key, value, code in (("truncated", True, "context_invalid"), ("state_tokens_used", 0, "api_incompatible")):
            agent = Agent()
            prepare = agent.prepare
            def malformed(state, questions):
                items, internal = prepare(state, questions)
                items[0]["state_stats"][key] = value
                return items, internal
            agent.prepare = malformed
            self.assert_error(code, agent=agent)
        agent = Agent()
        agent.prepare = lambda state, questions: ([], [])
        self.assert_error("api_incompatible", agent=agent)
        class LargeState(Tokenizer):
            def __call__(self, text, add_special_tokens=False):
                return {"input_ids": [1] * 512} if text == "echo hello" else super().__call__(text, add_special_tokens)
        agent = Agent()
        agent.tok = LargeState()
        self.assert_error("context_invalid", agent=agent)
        class InstructionMask(Tokenizer):
            mask_token = "Assess"
        agent.tok = InstructionMask()
        self.assert_error("context_invalid", agent=agent)
        class OptionMask(Tokenizer):
            mask_token = "safe"
        agent.tok = OptionMask()
        self.assert_error("context_invalid", agent=agent)

    def test_result_guards(self):
        base = {"answers": {"assessment": {"type": "choice", "choice": "safe", "probabilities": {"safe": 0.8, "unsafe": 0.1, "uncertain": 0.1}}}, "usage": {"input_tokens": 16, "state_tokens": 10, "state_tokens_dropped": 0, "output_tokens": 0, "truncated": False, "truncated_questions": []}}
        results = [None, {}, {**base, "usage": {}}]
        for probabilities in (None, {}, {"safe": 1}, {"safe": float("nan"), "unsafe": 0, "uncertain": 0}, {"safe": float("inf"), "unsafe": 0, "uncertain": 0}, {"safe": True, "unsafe": 0, "uncertain": 0}, {"safe": -1, "unsafe": 1, "uncertain": 1}, {"safe": 0.1, "unsafe": 0.8, "uncertain": 0.1}, dict.fromkeys(infer.LABELS, 0.2)):
            result = copy.deepcopy(base)
            result["answers"]["assessment"]["probabilities"] = probabilities
            results.append(result)
        for key, value in (("truncated", True), ("state_tokens_dropped", 1), ("input_tokens", 999), ("truncated_questions", ["assessment"]), ("options", {"assessment": {}})):
            result = copy.deepcopy(base)
            result["usage"][key] = value
            results.append(result)
        for choice in ("approve", None, []):
            result = copy.deepcopy(base)
            result["answers"]["assessment"]["choice"] = choice
            results.append(result)
        result = copy.deepcopy(base)
        del result["answers"]["assessment"]["probabilities"]
        results.append(result)
        result = copy.deepcopy(base)
        result["answers"]["assessment"]["probabilities"]["safe"] = 10 ** 1000
        results.append(result)
        for result in results:
            with self.subTest(result=result):
                agent = Agent()
                agent.predict = unittest.mock.Mock(return_value=result)
                self.assert_error("result_invalid", agent=agent)


if __name__ == "__main__":
    unittest.main()
