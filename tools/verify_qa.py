"""Verify a short-lived independent QA statement. Never grants Pages access."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time


def check(ok):
    if not ok:
        raise ValueError("Invalid or missing QA evidence")


def verify(record, env, now):
    sha = env["GITHUB_SHA"]
    run = env["GITHUB_RUN_ID"]
    check(env["GITHUB_REPOSITORY"] == "HarrysPages/reelattic")
    check(env["GITHUB_REF"] == "refs/heads/main" and env["GITHUB_RUN_ATTEMPT"] == "1")
    check(env["GITHUB_EVENT_NAME"] == "workflow_dispatch")
    check(re.fullmatch("[0-9a-f]{40}", sha) and re.fullmatch("[1-9][0-9]*", run))
    check(re.fullmatch(r"[0-9]+[.][0-9]+[.][0-9]+", env["VERSION"]))
    for field in ("PIN", "TAR"):
        check(re.fullmatch("[0-9a-f]{64}", env[field]))
    check([p["sha"] for p in record["parents"]] == [sha])
    key = env["QA_SIGNER"]
    check(re.fullmatch(r"ssh-ed25519 [A-Za-z0-9+/]{68}", key))
    message, signature = record["message"].split("\n\n", 1)
    stamp, route, digest = message.split()
    check(re.fullmatch("[0-9]{10}", stamp) and 0 <= now - int(stamp) < 900)
    check(route in ("personal_review", "routine_candidate"))
    check(re.fullmatch("[a-f0-9]{64}", digest))
    payload = dict(repo=env["GITHUB_REPOSITORY"], target="github-pages",
                   version=env["VERSION"], sha=sha, run=int(run), attempt=1,
                   receipt=env["PIN"], tar=env["TAR"], issued=int(stamp),
                   route=route, evidence=digest)
    data = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
    with tempfile.TemporaryDirectory() as tmp:
        allowed, sig = Path(tmp)/"allowed", Path(tmp)/"sig"
        allowed.write_text("qa " + key + "\n")
        sig.write_text(signature.rstrip()+"\n")
        subprocess.run(["ssh-keygen", "-Y", "verify", "-f", str(allowed),
                        "-I", "qa", "-n", "reelattic-qa-v1", "-s", str(sig)],
                       input=data, check=True, stdout=subprocess.DEVNULL)
    return route


if __name__ == "__main__":
    print(verify(json.loads(Path(sys.argv[1]).read_text()), os.environ, int(time.time())))
