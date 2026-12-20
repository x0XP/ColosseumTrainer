import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.request import urlopen

spec = importlib.util.spec_from_file_location("release_inputs", Path(__file__).with_name("test-ocellus-release-inputs.py"))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


class ReleaseGate(unittest.TestCase):
    def exercise(self, behavior, want_diag=True):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            site = root / "pages"
            files = ["ocellus/index.html", "ocellus/main.js", "ocellus/osrs-assets/manifest.json"]
            for part in files:
                f = site / part
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_text(part)
            out = root / "reports"
            mirror = root / "models"
            calls = []

            def fake_node(cmd, env, stdout, stderr):
                self.assertTrue(cmd[2].endswith("/ColosseumTrainer/ocellus/"))
                self.assertEqual(urlopen(cmd[2], timeout=2).read(), b"ocellus/index.html")
                actual_mirror = env.get("OCELLUS_INPUT_MODEL_MIRROR")
                self.assertIn(actual_mirror, (None, str(mirror)))
                key = ("diagnostic-mirror" if actual_mirror else "cold", cmd[3])
                calls.append(key)
                code, stages = behavior.get(key, (0, gate.STAGES))
                for stage in stages:
                    print("OCELLUS_CHECK " + json.dumps({"profile": cmd[3], "stage": stage}), file=stdout)
                return subprocess.CompletedProcess(cmd, code)

            cli = ["gate", str(site), str(out)] + (["--diagnostic-mirror", str(mirror)] if want_diag else [])
            with patch.object(sys, "argv", cli), patch.dict(os.environ, {"OCELLUS_INPUT_MODEL_MIRROR": "MUST-NOT-INHERIT"}), patch.object(gate.subprocess, "run", side_effect=fake_node), contextlib.redirect_stdout(io.StringIO()):
                code = gate.main()
            return code, calls, json.loads((out / "summary.json").read_text())

    def test_cold_pass_never_calls_diagnostic(self):
        code, calls, result = self.exercise({})
        self.assertEqual((code, result["passed"]), (0, True))
        self.assertEqual(calls, [("cold", "desktop"), ("cold", "portrait")])

    def test_diagnostic_pass_cannot_clear_cold_failure(self):
        code, calls, result = self.exercise({("cold", "desktop"): (1, gate.STAGES[:1])})
        self.assertEqual((code, result["passed"]), (1, False))
        self.assertEqual(calls, [("cold", "desktop"), ("diagnostic-mirror", "desktop"), ("cold", "portrait")])
        self.assertEqual([r["passed"] for r in result["results"]], [False, True, True])

    def test_exit_zero_without_both_drills_fails(self):
        code, calls, result = self.exercise({("cold", "portrait"): (0, gate.STAGES[:2])}, want_diag=False)
        self.assertEqual((code, result["passed"]), (1, False))
        self.assertEqual(result["results"][1]["stagesObserved"], list(gate.STAGES[:2]))
        self.assertEqual(len(calls), 2)


if __name__ == "__main__":
    unittest.main()
