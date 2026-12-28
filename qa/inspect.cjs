const fs=require('node:fs'),path=require('node:path');
const acorn=require('internal/deps/acorn/acorn/dist/acorn');
const dir=process.argv[2],functions=[],lines=new Set(),dups=new Set(),windows=new Map(),edges={};
const ranges=[
 ['storage','const store = {','const el = (tag'],
 ['import','let sourceSerial=','let folderSort='],
 ['sort','let folderSort=','function fitPinViewport'],
 ['index','function orderIndex','function remember()'],
 ['navigation','function remember()','// projection-start'],
 ['overview','// projection-start','// One lightweight'],
 ['favorites','function paintHeart','function showActions'],
 ['search','const searchField=',"$('viewButton').onclick="],
 ['restore','async function restoreCatalog','function canSwipe()']
];
function area(file,src,pos){
 if(file==='catalog-model.js')return 'model';
 if(file!=='app.js')return null;
 const offset=s=>{let i=src.indexOf(s);if(i<0&&s==='// projection-start')i=src.indexOf('function render(targetItem');if(i<0)throw Error(s);return i;};
 return ranges.find(([,a,b])=>pos>=offset(a)&&pos<offset(b))?.[0]||null;
}
for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.js')).sort()){
 const name=path.join(dir,file),src=fs.readFileSync(name,'utf8'),tokens=[],insert=[];
 const tree=acorn.parse(src,{ecmaVersion:'latest',sourceType:'module',locations:true,onToken:tokens});
 edges[file]=[];
 function visit(n,parent,fn){
  if(!n?.type)return;
  if(n.type==='ImportDeclaration')edges[file].push(path.basename(n.source.value));
  if(/^(ArrowFunctionExpression|FunctionDeclaration|FunctionExpression)$/.test(n.type)){
   const {line,column}=n.loc.start;
   const label=n.id?.name||parent.id?.name||parent.key?.name||'callback';
   const id=file+':'+line+':'+column;
   fn={id,label,area:area(file,src,n.start),cc:1};
   functions.push(fn);
   if(fn.area&&process.argv[4]){
    const call='globalThis.__cov?.("'+id+'")',b=n.body;
    if(b.type==='BlockStatement')insert.push([b.start+1,call+';']);
    else insert.push([b.start,'('+call+',('],[b.end,'))']);
   }
  }
  if(fn&&(/^(IfStatement|ForStatement|ForInStatement|ForOfStatement|WhileStatement|DoWhileStatement|CatchClause|ConditionalExpression|LogicalExpression)$/.test(n.type)||n.type==='SwitchCase'&&n.test))fn.cc++;
  for(const v of Object.values(n))if(Array.isArray(v))v.forEach(x=>visit(x,n,fn));else if(v?.type)visit(v,n,fn);
 }
 visit(tree);
 if(insert.length){
  let out=src;
  for(const [i,s] of insert.sort((a,b)=>b[0]-a[0]))out=out.slice(0,i)+s+out.slice(i);
  fs.writeFileSync(name,out);
 }
 tokens.pop();
 const values=tokens.map(t=>src.slice(t.start,t.end));
 for(let i=0;i<tokens.length;i++){
  const t=tokens[i];lines.add(file+':'+t.loc.start.line);
  if(i+50>tokens.length)continue;
  const key=JSON.stringify(values.slice(i,i+50)),prev=windows.get(key);
  if(!prev)windows.set(key,{file,i,tokens});
  else if(prev.file!==file||i-prev.i>=50){
   for(const hit of [prev,{file,i,tokens}])for(let j=hit.i;j<hit.i+50;j++)dups.add(hit.file+':'+hit.tokens[j].loc.start.line);
  }
 }
}
function dfs(file,stack=[]){
 if(stack.includes(file)||!edges[file])throw Error('check imports: '+file);
 for(const child of edges[file])dfs(child,[...stack,file]);
}
Object.keys(edges).forEach(f=>dfs(f));
fs.writeFileSync(process.argv[3],JSON.stringify({acorn:acorn.version,edges,tokenLines:lines.size,dups:[...dups],functions},null,1));
const core=functions.filter(f=>f.area);
console.log(functions.length,functions.filter(f=>f.cc>10).length,lines.size,dups.size,core.length,Object.entries(Object.groupBy(core,f=>f.area)).map(([k,a])=>k+':'+a.length).join(' '));
