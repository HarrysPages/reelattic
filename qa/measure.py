from pathlib import Path
import sys,subprocess,json,tempfile,os,shutil,collections
from prepare import prepare,ROOT
QA=ROOT/'qa'
def measure(w,root,out,browser):
    def run(*cmd):
        subprocess.run(cmd,cwd=w,check=True)
    prepare(w,root)
    run('node','--expose-internals',QA/'inspect.cjs','dist','stats.json','probe')
    run(sys.executable,root/'tools/build.py','local.html','dist')
    shutil.copytree(w/'dist',w/'checks')
    (w/'checks/qa').mkdir()
    shutil.copy(QA/'catalog.mjs',w/'checks/qa')
    tests=['suite/'+f+'.test.js' for f in ['findings','catalog','persistence','startup']]+['checks/qa/catalog.mjs']
    if browser:tests.append(str(QA/'browser.cjs'))
    run('node','--require',QA/'probe.cjs','--test','--test-reporter=tap',*tests)
    stats=json.loads((w/'stats.json').read_text())
    hits=set().union(*(json.loads(p.read_text()) for p in w.glob('hits-*.json')))
    core=[f for f in stats['functions'] if f['area']]
    for f in core:f['hit']=f['id'] in hits
    counts=collections.Counter(f['area'] for f in core)
    got=collections.Counter(f['area'] for f in core if f['hit'])
    print(sum(got.values()),len(core),got,counts)
    stats.update(total=len(core),hit=sum(got.values()),suites=[Path(t).name for t in tests])
    out.write_text(json.dumps(stats,indent=1)+'\n')
    if browser and sum(got.values())<.8*len(core):sys.exit(1)
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        measure(Path(tmp),Path(sys.argv[1]).resolve(),Path(sys.argv[2]),'--browser' in sys.argv)
