"""Only package tested, uninstrumented bytes. No network deploy."""
from pathlib import Path
import tempfile,sys,os,json,zipfile,subprocess
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'qa'))
import gate
def controls(w):
    result={}
    for mode,body in dict(PASS='t=>{}',FAIL='t=>{throw Error("forced")}',MISSING=None,
                          BLOCKED='t=>t.skip("BLOCKED")',SKIP='t=>t.skip()').items():
        extra="test('second',"+body+");" if body else ''
        (w/'control.cjs').write_text("const test=require('node:test');test('first',()=>{});"+extra)
        rows,status=gate.tap(mode,['--test','control.cjs'],w)
        r=gate.grade({'X':['first','second']},{'X':(rows,status)})
        result[mode]=r
        if r['ok']!=(mode=='PASS') or r['total']!=2:raise RuntimeError('gate: '+mode)
    return result
def main():
    out=Path(sys.argv[1]).resolve()
    out.mkdir(exist_ok=True,parents=True)
    package=out/'candidate.zip'
    if package.exists():raise FileExistsError('Choose a fresh output directory')
    with tempfile.TemporaryDirectory() as tmp:
        w=Path(tmp)
        (out/'controls.json').write_text(json.dumps(controls(w),indent=1))
        if not gate.run(w,out/'results.json'):return 1
        with zipfile.ZipFile(w/'ok.zip','w',zipfile.ZIP_DEFLATED) as z:
            for src in sorted((w/'dist').iterdir()):z.write(src,'web/'+src.name)
            z.write(w/'local.html','local.html')
            z.write(out/'results.json','results.json')
        import shutil
        shutil.move(w/'ok.zip',package)
    return 0
if __name__=='__main__':sys.exit(main())
