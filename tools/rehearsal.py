"""Branch-only rehearsal. No deployment, no approval authority."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import zipfile

BRANCH = "aidlc-010/b2a-rehearsal"
ASSETS = set("app.css app.js catalog-model.js index.html languages.js manifest.webmanifest offline.js reel-player.js".split())
ASSETS.update(f"filmstreifen-{n}.png" for n in (16,32,48,64))
ASSETS.update(f"icon-{n}.png" for n in (180,192,512))
FILES = {"web/"+n for n in ASSETS | {"sw.js","version.json"}} | {"local.html","results.json","coverage.json","controls.json"}

def require(ok):
    if not ok:
        raise ValueError("handoff blocked")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def validate(files):
    require(set(files)==FILES)
    q=json.loads(files["results.json"])
    inventory=json.loads(Path("qa/required.json").read_bytes())
    cases=[dict(id=f"{k}{i:03d}",name=name,status="PASS")
           for k,names in inventory.items() for i,name in enumerate(names,1)]
    require(q["ok"] is True and q["passed"]==q["total"]==len(cases)==271 and
            q["cases"]==cases and q["suite_errors"]==[] and not q.get("manifestError"))
    stats=json.loads(files["coverage.json"])
    require(0 < stats["total"] and .8*stats["total"] <= stats["hit"] <= stats["total"])
    controls=json.loads(files["controls.json"])
    require({k:v["ok"] for k,v in controls.items()} ==
            dict(PASS=True,FAIL=False,MISSING=False,BLOCKED=False,SKIP=False))
    version=json.loads(files["web/version.json"])
    require(q["version"]==version["version"] and q["manifest"]==digest(files["web/version.json"]))
    require(version["files"]=={n:digest(files["web/"+n]) for n in ASSETS})
    for n in ("web/app.js","local.html"):
        require(b"const DEMO_ENABLED = false;" in files[n])

def receipt(files,head):
    require(os.environ["GITHUB_REF"]=="refs/heads/"+BRANCH and head==os.environ["GITHUB_SHA"])
    require(os.environ["GITHUB_EVENT_NAME"]=="push" and os.environ["GITHUB_RUN_ATTEMPT"]=="1")
    validate(files)
    return json.dumps(dict(target="rehearsal",sha=head,run=os.environ["GITHUB_RUN_ID"],
                           attempt=1,hashes={n:digest(data) for n,data in files.items()}),
                      sort_keys=True).encode()

def verify(files,head,raw,pin):
    require(digest(raw)==pin and raw==receipt(files,head))

def negative(files,head,raw,pin):
    def blocked(*args):
        try:
            verify(*args)
        except ValueError:
            return
        raise RuntimeError("negative control accepted")
    blocked(files,"stale",raw,pin)
    blocked(files,head,raw+b" ",pin)
    blocked(dict(files,**{"local.html":files["local.html"]+b"x"}),head,raw,pin)
    blocked({n:b for n,b in files.items() if n!="web/sw.js"},head,raw,pin)
    for result in ("FAIL","BLOCKED","SKIP","MISSING"):
        q=json.loads(files["results.json"])
        q["cases"][0]["status"]=result
        bad=dict(files,**{"results.json":json.dumps(q).encode()})
        try:
            validate(bad)
        except ValueError:
            continue
        raise RuntimeError(result+" accepted")
    print("PASS stale, receipt, altered HTML, missing worker, FAIL/BLOCKED/SKIP/MISSING")

def reserve(db,key):
    with sqlite3.connect(db) as con:
        con.execute("CREATE TABLE IF NOT EXISTS reservations (id TEXT PRIMARY KEY)")
        con.execute("INSERT INTO reservations VALUES (?)",(key,))

def claim(root, pin):
    # The receipt is reserved before any prospective side effect. Never release on error.
    # A new runner must first restore the reservation from the previous job.
    if os.environ.get("RESTORED")=="1":
        require((root/"reserved").read_text()==pin)
    with (root/"reserved").open("x") as f:
        f.write(pin)
        f.flush()
        os.fsync(f.fileno())

def crash_test(pin):
    # Exercise persistent reservations across process death on ONE Linux runner.
    with tempfile.TemporaryDirectory() as tmp:
        db=Path(tmp)/"ledger"
        children=[]
        for _ in range(4):
            pid=os.fork()
            if pid==0:
                try:
                    reserve(db,pin)
                except sqlite3.IntegrityError:
                    os._exit(2)
                os._exit(73)
            children.append(pid)
        require(sorted(os.waitstatus_to_exitcode(os.waitpid(p,0)[1]) for p in children)==[2,2,2,73])
        try:
            reserve(db,pin)
        except sqlite3.IntegrityError:
            print("PASS 1 reservation, 3 rejected, retry after crash rejected (single runner)")
            return
        raise RuntimeError("replay accepted")

if __name__=="__main__":
    mode,folder,head,arg=sys.argv[1:]
    root=Path(folder)
    if mode=="pack":
        source=Path(arg)
        with zipfile.ZipFile(source/"candidate.zip") as z:
            require(len(z.namelist())==len(set(z.namelist())))
            files={n:z.read(n) for n in FILES-{"coverage.json","controls.json"}}
        for n in ("coverage.json","controls.json"):
            files[n]=(source/n).read_bytes()
        raw=receipt(files,head)
        root.mkdir()
        for n,data in files.items():
            (root/n).parent.mkdir(exist_ok=True)
            (root/n).write_bytes(data)
        (root/"receipt.json").write_bytes(raw)
        print("pin="+digest(raw))
    elif mode in ("verify","recover"):
        files={str(f.relative_to(root)):f.read_bytes() for f in root.rglob("*") if f.is_file()}
        raw=files.pop("receipt.json")
        verify(files,head,raw,arg)
        ledger=root.parent/"ledger"
        if mode=="recover":
            require(os.environ.get("RESTORED")=="1")
            try:
                claim(ledger,arg)
            except FileExistsError:
                print("PASS restored reservation rejected duplicate on recovery runner")
                sys.exit(0)
            raise RuntimeError("replay accepted")
        negative(files,head,raw,arg)
        crash_test(arg)
        ledger.mkdir(exist_ok=True)
        claim(ledger,arg)
        print("PASS rehearsal only",head,arg)
    else:
        raise ValueError(mode)
