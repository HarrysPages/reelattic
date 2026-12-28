const fs=require('node:fs'),vm=require('node:vm'),hits=new Set();
globalThis.__cov=id=>hits.add(id);
for(const key of ['runInNewContext','runInContext','createContext']){
 const run=vm[key];
 vm[key]=function(...args){
  const c=args[key==='createContext'?0:1];
  if(c&&Object.isExtensible(c))c.__cov=globalThis.__cov;
  return run.apply(this,args);
 };
}
require('node:module').syncBuiltinESMExports();
process.on('exit',()=>fs.writeFileSync('hits-'+process.pid+'.json',JSON.stringify([...hits])));
