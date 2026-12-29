from pathlib import Path
import re,base64
import json,hashlib,sys
# The committed DEMO_ENABLED constant in app.js is the only release setting.
# Use the shipped app directory, or pass an isolated build tree as argument 2.
root=Path(__file__).resolve().parent
p=Path(sys.argv[2]) if len(sys.argv)>2 else root.parent
version=re.search(r'id="appVersion">([0-9.]+)<',(p/'index.html').read_text())[1]
enabled,=re.findall(r'^const DEMO_ENABLED = (true|false);$',(p/'app.js').read_text(),re.M)
files={name:hashlib.sha256((p/name).read_bytes()).hexdigest()
       for name in sorted(json.loads((p/'version.json').read_text())['files'])}
assert len(files)==15 and all('/' not in name for name in files)
(p/'version.json').write_text(json.dumps(dict(version=version,files=files),indent=2)+'\n')
out=Path(sys.argv[1]) if len(sys.argv)>1 else root.parent.parent/('ReelAttic_'+version.replace('.','_')+'.html')
if out.resolve().is_relative_to(p.resolve()):
    raise SystemExit('Save the personal HTML edition outside the repository.')
print('Demo',enabled,'·',version)
html=(p/'index.html').read_text(encoding='utf-8')
css=(p/'app.css').read_text(encoding='utf-8')
model=(p/'catalog-model.js').read_text(encoding='utf-8')
languages=(p/'languages.js').read_text(encoding='utf-8')
model+='\n'+(p/'reel-player.js').read_text(encoding='utf-8')
app=(p/'app.js').read_text(encoding='utf-8')
assert '</script' not in model.lower() and '</script' not in app.lower()
assert '</style' not in css.lower()
model=re.sub(r'^export\s+', '', model, flags=re.MULTILINE)
app=re.sub(r'^import\s+\{[^\n]+\}\s+from\s+[\'\"][^\n]+[\'\"];\s*\n', '', app, count=2, flags=re.MULTILINE)
assert not re.search(r'^\s*(?:import|export)\s',model+'\n'+app,re.MULTILINE)
html=re.sub(r'\s*<meta http-equiv="Content-Security-Policy"[^>]*>', '', html, count=1)
html,removed=re.subn(r'^  <link rel="(?:manifest|icon|apple-touch-icon)" [^>]+>\n','',html,flags=re.M)
assert removed==7, 'Check manifest and icon links in standalone HTML'
html=re.sub(r'<div class="settings-block" id="offlinePanel">.*?</div>', '<div class="settings-block"><h3>ReelAttic · '+version+' · HTML</h3></div>',html)
html=html.replace('<script src="./languages.js"></script>', '')
html=html.replace('<script defer src="./offline.js"></script>', '')
# Standalone use has no network access. Only the nine approved public demo assets are embedded.
hook='<script type="module" src="./app.js"></script>'
if enabled=='true':
    media=json.loads((p/'offline.js').read_text().split('const demoMedia = ',1)[1].split('];',1)[0]+']')
    assert len(media)==9
    templates=[]
    for i,row in enumerate(media,1):
        assert row['asset']==f'demo-{i:02}.mp4'
        data=(p/row['asset']).read_bytes()
        assert hashlib.sha256(data).hexdigest()==row.pop('hash')
        row['length']=len(data)
        templates.append('<template id="sample-'+row['asset']+'">'+base64.b64encode(data).decode('ascii')+'</template>')
    html=html.replace(hook,'\n'.join(templates)+'\n'+hook)
    localError=['Bitte öffne die vollständige HTML-Datei erneut.','Reopen the complete HTML file.','Rouvre le fichier HTML complet.','Riapri il file HTML completo.','Vuelve a abrir el archivo HTML completo.']
    app=('strings.demoOffline='+json.dumps(localError,ensure_ascii=False)+';\nconst localClips='+json.dumps(media,ensure_ascii=False)+';\n'+(root/'local-loader.inc').read_text()+'\n'+app)
html=html.replace('data-web="yes"','data-web="no"')
html=html.replace('<p id="resetCache" data-i="resetCache"></p>', '')
png=base64.b64encode((p/'icon-180.png').read_bytes()).decode('ascii')
tabs=''
for n in (64,48,16,32):
    data=base64.b64encode((p/f'filmstreifen-{n}.png').read_bytes()).decode('ascii')
    tabs+=f'<link rel="icon" href="data:image/png;base64,{data}" sizes="{n}x{n}" type="image/png">\n'
html=html.replace('</head>',f'<link rel="apple-touch-icon" href="data:image/png;base64,{png}">\n<link rel="icon" href="data:image/png;base64,{png}" sizes="180x180">\n{tabs}</head>')
html=html.replace('  <link rel="stylesheet" href="./app.css">',
'''  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
  <style>\n'''+css+'\n  </style>')
html=html.replace('<body>','<body>\n<noscript>Diese Dateivorschau führt kein JavaScript aus. Die Mediathek benötigt einen lokalen HTML-Viewer mit JavaScript-Unterstützung.</noscript>',1)
assert '<script type="module" src="./app.js"></script>' in html
html=html.replace('<script type="module" src="./app.js"></script>','<script>\n\'use strict\';\n' + languages+'\n'+model+'\n'+app+'\n</script>',1)
out.write_text(html,encoding='utf-8')
print(out, out.stat().st_size)
