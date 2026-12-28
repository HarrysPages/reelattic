"""Reproducible, throwaway copies. Never scan a user's media directories."""
from pathlib import Path
import json,shutil,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
def build(root, dest, html, demo=False):
    dest.mkdir(parents=True,exist_ok=True)
    for pat in ('*.js','*.css','*.mp4','*.png','*.webmanifest','index.html','version.json')+(('DEMO*',) if demo else ()):
        for src in root.glob(pat):shutil.copyfile(src,dest/src.name)
    if demo:
        app=dest/'app.js'
        app.write_text(app.read_text().replace('const DEMO_ENABLED = false;', 'const DEMO_ENABLED = true;'))
    subprocess.run([sys.executable,root/'tools/build.py',html,dest],check=True)
    if not demo:return
    (dest/'qa').mkdir(exist_ok=True)
    for n in ('privacy','catalog','icons'):shutil.copy(root/f'qa/{n}.mjs',dest/'qa')
def prepare(w,root=ROOT):
    w.mkdir(exist_ok=True,parents=True)
    (w/'package.json').write_text('{"type":"module","private":true}')
    build(root,w/'dist',w/'local.html')
    build(root,w/'on',w/'demo-on.html',True)
    shutil.copytree(ROOT/'qa/suite',w/'suite',dirs_exist_ok=True)
    shutil.copy(ROOT/'qa/subpath.mjs',w)
    for name,color in [('red.mov','red'),('blue.mov','blue'),('black.mp4','black'),('dark.mp4','testsrc2'),('color.mp4','testsrc2')]:
        src=('color=c='+color+':' if color!='testsrc2' else 'testsrc2=')+'s=160x90:r=3:d='+('40' if name.endswith('.mp4') else '1')
        args=['-vf',"drawbox=c=black:t=fill:enable='gte(t,20)'"] if name=='dark.mp4' else []
        subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-f','lavfi','-i',src,*args,'-an','-c:v','libx264','-threads','1','-g','3',str(w/name)],check=True)
if __name__=='__main__':prepare(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve() if len(sys.argv)>2 else ROOT)
