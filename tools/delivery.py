"""Validate tested bytes and prepare the Pages artifact without deployment rights."""
import re
import tarfile
import hashlib
import json
import os
from pathlib import Path
import sys
import zipfile

BRANCH = "aidlc-010/b2b-delivery"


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
        require(re.findall(rb"const\s+DEMO_ENABLED\s*=\s*([^;]+);", files[n]) == [b"false"])

def receipt(files,head):
    event=os.environ["GITHUB_EVENT_NAME"]
    branch={"push":BRANCH,"workflow_dispatch":"main"}[event]
    require(os.environ["GITHUB_REF"]=="refs/heads/"+branch and head==os.environ["GITHUB_SHA"])
    require(os.environ["GITHUB_RUN_ATTEMPT"]=="1")
    validate(files)
    return json.dumps(dict(target=branch,sha=head,run=os.environ["GITHUB_RUN_ID"],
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

if __name__=="__main__":
    mode,folder,head,arg=sys.argv[1:]
    root=Path(folder)
    if mode=="pack":
        source=Path(arg)
        with zipfile.ZipFile(source/"candidate.zip") as z:
            require(len(z.namelist())==len(set(z.namelist())))
            expected=FILES-{"coverage.json","controls.json"}
            require(set(z.namelist())==expected|{f"web/demo-{i:02}.mp4" for i in range(1,10)})
            files={n:z.read(n) for n in expected}
        for n in ("coverage.json","controls.json"):
            files[n]=(source/n).read_bytes()
        raw=receipt(files,head)
        root.mkdir()
        for n,data in files.items():
            (root/n).parent.mkdir(exist_ok=True)
            (root/n).write_bytes(data)
        (root/"receipt.json").write_bytes(raw)
        print("pin="+digest(raw))
    elif mode=="verify":
        files={str(f.relative_to(root)):f.read_bytes() for f in root.rglob("*") if f.is_file()}
        raw=files.pop("receipt.json")
        verify(files,head,raw,arg)
        negative(files,head,raw,arg)
        version=json.loads(files["web/version.json"])["version"]
        require(re.fullmatch(r"[0-9]+[.][0-9]+[.][0-9]+",version))
        archive=root.parent/"artifact.tar"
        def normalize(m):
            require(m.isfile())
            m.uid=m.gid=m.mtime=0
            m.mode=0o644
            m.uname=m.gname=""
            return m
        with tarfile.open(archive,"x",format=tarfile.USTAR_FORMAT) as t:
            for n in sorted(FILES):
                if n.startswith("web/"):
                    t.add(root/n,arcname=n[4:],recursive=False,filter=normalize)
        with tarfile.open(archive) as t:
            require({m.name:t.extractfile(m).read() for m in t if m.isfile()}==
                    {k[4:]:v for k,v in files.items() if k.startswith("web/")})
        print("version="+version)
        print("tar="+digest(archive.read_bytes()))
        print("Verified",head,arg)
    else:
        raise ValueError(mode)
