#!/usr/bin/env python3
"""Gate a combined Pages bundle on unmodified ordinary-route player input.

Usage: python3 scripts/test-ocellus-release-inputs.py dist artifacts/inputs
Optional --diagnostic-mirror DIR: on a cold failure only, rerun that profile
with the two SHA-256-checked GLBs. A diagnostic pass never clears a failure.
"""
import argparse
import functools
import http.server
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

PROFILES = ("desktop", "portrait")
STAGES = ("trainer-ready", "outer-lifeforce", "deflect-range")
SCRIPT = Path(__file__).with_name("verify-ocellus-player-inputs.mjs")


class QuietFiles(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def run_profile(url, profile, out, mirror=None):
    env = os.environ.copy()
    env.pop("OCELLUS_INPUT_MODEL_MIRROR", None)  # never inherit interception
    lane = "cold"
    if mirror is not None:
        lane = "diagnostic-mirror"
        env["OCELLUS_INPUT_MODEL_MIRROR"] = str(mirror)
    cmd = ["node", str(SCRIPT), url, profile]
    log = out / f"{lane}-{profile}.log"
    print(f"Running {lane}: {profile}", flush=True)
    with log.open("w", encoding="utf-8") as f:
        proc = subprocess.run(cmd, env=env, stdout=f, stderr=subprocess.STDOUT)
    observed = []
    for line in log.read_text(encoding="utf-8", errors="replace").splitlines():
        if line.startswith("OCELLUS_CHECK "):
            event = json.loads(line[len("OCELLUS_CHECK "):])
            if event.get("profile") == profile:
                observed.append(event.get("stage"))
    passed = proc.returncode == 0 and tuple(observed) == STAGES
    row = {"lane": lane, "profile": profile, "exit": proc.returncode,
           "passed": passed, "stagesObserved": observed, "log": log.name}
    print(json.dumps(row), flush=True)
    return row


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("bundle", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--diagnostic-mirror", type=Path)
    args = ap.parse_args()
    site, out = args.bundle.resolve(strict=True), args.out.resolve()
    if out == site or site in out.parents:
        ap.error("keep test evidence outside the publishable site")
    for part in ("ocellus/index.html", "ocellus/main.js", "ocellus/osrs-assets/manifest.json"):
        if not (site / part).is_file() or not (site / part).stat().st_size:
            ap.error("missing packaged file: " + part)
    out.mkdir(parents=True, exist_ok=True)
    results = []
    with tempfile.TemporaryDirectory(prefix="ocellus-pages-input-") as staging:
        # Preserve the real Pages repository prefix, with Sol at that root.
        (Path(staging) / "ColosseumTrainer").symlink_to(site, target_is_directory=True)
        handler = functools.partial(QuietFiles, directory=staging)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                url = f"http://127.0.0.1:{server.server_port}/ColosseumTrainer/ocellus/"
                for profile in PROFILES:
                    cold = run_profile(url, profile, out)
                    results.append(cold)
                    if not cold["passed"] and args.diagnostic_mirror is not None:
                        results.append(run_profile(url, profile, out, args.diagnostic_mirror))
            finally:
                server.shutdown()
                thread.join()
    passed = all(r["passed"] for r in results if r["lane"] == "cold")
    (out / "summary.json").write_text(json.dumps({
        "passed": passed, "path": "/ColosseumTrainer/ocellus/", "results": results
    }, indent=2) + "\n", encoding="utf-8")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
