export const videoExtensions = new Set(['mp4','mov','m4v','webm','mkv','avi','mpv']);
export function isVideo(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  return (file.type || '').startsWith('video/') || videoExtensions.has(ext);
}
export function pathParts(relativePath, fallbackRoot) {
  const components = (relativePath || '').split('/').filter(Boolean);
  if (components.length > 1) {
    const folderPath = components.slice(0, -1).join('/');
    return { root: components[0], folder: folderPath, folderName: components[components.length - 2] };
  }
  return { root: fallbackRoot, folder: fallbackRoot, folderName: fallbackRoot };
}
export function collectFolders(items) {
  const out = new Map();
  for (const item of items) {
    if(out.has(item.folder))continue;
    const parts = item.folder.split('/').filter(Boolean);
    for (let i=1;i<=parts.length;i++) {
      const path=parts.slice(0,i).join('/');
      if (!out.has(path)) out.set(path,{ path, name:parts[i-1], root:parts[0] });
    }
  }
  const sorter=new Intl.Collator(typeof locale==='undefined'?undefined:locale,{numeric:true,sensitivity:'base'});
  return Array.from(out.values()).sort((a,b)=>sorter.compare(a.path,b.path));
}
export function searchText(item) {
  return (item.name+' '+item.folder).toLocaleLowerCase('de');
}
export function matchItems(items, root, folder, query) {
  const term=query.trim().toLocaleLowerCase('de');
  return items.filter(item=>{
    const rootOK=!root || item.root===root;
    const folderOK=!folder || (term ? item.folder===folder || item.folder.startsWith(folder+'/') : item.folder===folder);
    return rootOK && folderOK && (!term || (item.searchText ?? searchText(item)).includes(term));
  });
}
export function formatTime(value) {
  if (!Number.isFinite(value) || value < 0) return '–:––';
  const total=Math.floor(value);const hours=Math.floor(total/3600), mins=Math.floor(total/60)%60, secs=total%60;
  return hours ? `${hours}:${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}` : `${mins}:${String(secs).padStart(2,'0')}`;
}
export function makePreviewSegments(duration) {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const length=Math.min(3,duration/5);
  return Array.from({length:5},(_,i)=>({start:Math.max(0,(duration-length)*i/4),duration:length}));
}
// Persist only metadata and thumbnail images, not File objects, video blobs or object URLs.
export function catalogKey(root,folder,fileName,sourceId){
  // Keep old IndexedDB keys intact. New entries use a stable local source ID.
  if(sourceId)return JSON.stringify([sourceId,folder.slice(root.length),fileName]);
  return [root,folder,fileName].join('\u0000');
}
// A missing date in an older catalogue stays unknown until real activity occurs.
function localHistory(item){
  return {
    favorite:item.favorite===true,
    unavailable:item.unavailable===true,
    archived:item.archived===true,
    addedAt:Number.isFinite(item.addedAt) && item.addedAt>0 ? item.addedAt : null,
    watchedAt:Number.isFinite(item.watchedAt) && item.watchedAt>0 ? item.watchedAt : null
  };
}
export function catalogRecord(item) {
  return {...localHistory(item),key:item.key,sourceId:item.sourceId,sourceName:item.sourceName,root:item.root,folder:item.folder,folderName:item.folderName,name:item.name,
    position:Number.isFinite(item.position)?item.position:0,fromFolder:item.fromFolder,width:item.width||null,height:item.height||null,fileName:item.fileName,size:item.size,lastModified:item.lastModified,
    duration:Number.isFinite(item.duration)?item.duration:null,verified:item.verified===true,poster:item.poster||''};
}
function validCatalogRecord(record){
  return !!record && typeof record.key==='string' && typeof record.root==='string' &&
    typeof record.folder==='string' && typeof record.name==='string';
}
function restoredMedia(record){
  return {
    position:Number.isFinite(record.position)?record.position:0,fromFolder:record.fromFolder,width:record.width||null,height:record.height||null,size:record.size,lastModified:record.lastModified,duration:Number.isFinite(record.duration)?record.duration:NaN,
    verified:record.verified===true,poster:typeof record.poster==='string' && record.poster.startsWith('data:image/')?record.poster:'',previewRequested:false};
}
export function restoreRecord(record,id) {
  if(!validCatalogRecord(record))return null;
  return {...localHistory(record),id,file:null,url:null,key:record.key,root:record.root,folder:record.folder,
    sourceId:record.sourceId||'legacy:'+record.root,sourceName:record.sourceName||record.root,
    folderName:record.folderName || record.folder.split('/').pop(),name:record.name,fileName:record.fileName || record.name,
    ...restoredMedia(record)};
}
// This groups candidates for the choice dialog. It is not proof of identity.
export function stamp(file){
  return JSON.stringify([file.fileName??file.name,file.size,file.lastModified]);
}

const sortFields={date:'lastModified',old:'lastModified',recent:'watchedAt',added:'addedAt',
  short:'duration',long:'duration'};
export function compareCatalogVideos(a,b,mode,collator){
  const field=sortFields[mode];
  if(field){
    const left=a[field],right=b[field];
    const validLeft=Number.isFinite(left) && left>0,validRight=Number.isFinite(right) && right>0;
    if(validLeft!==validRight)return validLeft?-1:1;
    if(validLeft && left!==right)return mode==='old'||mode==='short'?left-right:right-left;
  }
  const direction=mode==='reverse'?-1:1;
  return direction*collator.compare(a.fileName||a.name,b.fileName||b.name) ||
    collator.compare(a.folder,b.folder);
}
