"""Fixed inventory: an absent, blocked, skipped, extra or failing test closes the gate."""
import json,re,subprocess,sys,hashlib,platform,os,shutil,tempfile
from pathlib import Path
from prepare import prepare, ROOT
QA=ROOT/'qa'
def tap(label,argv,w):
    try:
        p=subprocess.run(['node','--test-reporter=tap',*argv],cwd=w,capture_output=True,text=True,timeout=160)
    except (OSError,subprocess.TimeoutExpired):
        return [],'BLOCKED'
    rows=[]
    for failure,title,skip in re.findall(r'^(not )?ok \d+ - (.*?)( # (?:SKIP|TODO).*)?$',p.stdout,re.M|re.I):
        status='BLOCKED' if skip and 'BLOCKED' in skip else 'NOT RUN' if skip else ('FAIL' if failure else 'PASS')
        rows.append((title,status))
    if p.returncode:
        if label!="FAIL":print(label,p.stderr[:400],re.findall(r'^not ok .+',p.stdout,re.M)[:6],file=sys.stderr)
        (w/(label+'.log')).write_text(p.stdout+p.stderr)
    return rows,'FAIL' if p.returncode else 'PASS'
def suites(w):
    return {'L':['--test',*[str(p.relative_to(w)) for p in sorted((w/'suite').glob('*.test.js'))]],
        'P':['--test','subpath.mjs'],'C':['checks/qa/catalog.mjs'],
        'I':['checks/qa/icons.mjs','local.html'],'D':['checks/qa/privacy.mjs','local.html'],
        'E':['on/qa/privacy.mjs','demo-on.html']}
def stage(w):
    prepare(w)
    shutil.copytree(w/'dist',w/'checks')
    for f in ROOT.glob('DEMO*'):shutil.copy(f,w/'checks')
    shutil.copytree(w/'on/qa',w/'checks/qa')
def grade(expected,observed):
    cases=[];extras=[]
    for group,names in expected.items():
        results,status=observed.get(group,([], 'BLOCKED'))
        seen=dict(results)
        if len(results)!=len(seen) or set(seen)-set(names) or status!='PASS':extras.append(group)
        for i,name in enumerate(names,1):
            cases.append({'id':group+str(i).zfill(3),'name':name,'status':seen.get(name,'BLOCKED' if status=='BLOCKED' else 'NOT RUN')})
    good=sum(row['status']=='PASS' for row in cases)
    return dict(ok=bool(cases) and good==len(cases) and not extras and set(expected)==set(observed),
        passed=good,total=len(cases),suite_errors=extras,cases=cases)
def check_controls():
    expected={'X':['A','B']}
    for mode in ['PASS','FAIL','MISSING','BLOCKED','NOT RUN']:
        got=[('A','PASS')]+([] if mode=='MISSING' else [('B',mode)])
        result=grade(expected,{'X':(got,'PASS')})
        if result['total']!=2 or result['ok']!=(mode=='PASS'):raise RuntimeError('gate: '+mode)
def run(w,report):
    expected=json.loads((QA/'required.json').read_text())
    if hashlib.sha256((QA/'required.json').read_bytes()).hexdigest()!='d2a78da358b45d8335d1629c2f9610bb48bbd158e882aff137aca567a782815e':
        raise RuntimeError('Test inventory changed: review IDs and counts before packaging')
    observed={}
    try:
        stage(w)
        for label,argv in suites(w).items():observed[label]=tap(label,argv,w)
        observed['B']=tap('B',['--test','--test-concurrency=1',str(QA/'browser.cjs')],w)
    except Exception as e:
        print('BLOCKED:',e,file=sys.stderr)
    result=grade(expected,observed)
    version=json.loads((ROOT/'version.json').read_text())
    result.update(version=version['version'],environment=platform.system()+' / '+platform.machine(),
                  node=subprocess.getoutput('node --version'),python=platform.python_version(),
                  manifest=hashlib.sha256((ROOT/'version.json').read_bytes()).hexdigest())
    if not (w/'dist/version.json').is_file() or version!=json.loads((w/'dist/version.json').read_text()):
        result.update(ok=False,manifestError=True)
    report.write_text(json.dumps(result,ensure_ascii=False,indent=1)+'\n')
    print('Gate',result['passed'],'/',result['total'],result['ok'],result['suite_errors'])
    return result['ok']
if __name__=='__main__':
    check_controls()
    with tempfile.TemporaryDirectory() as tmp:
        sys.exit(0 if run(Path(tmp),Path(sys.argv[1])) else 1)
