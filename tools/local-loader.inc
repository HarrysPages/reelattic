// The single-file edition keeps its public samples in inert templates.
// Decode one sample per turn, only when the user explicitly starts the tour.
window.loadDemoMovies=async signal=>{
  const movies=[];
  for(const {asset,folder,name,duration,date,length} of localClips){
    await new Promise(resolve=>setTimeout(resolve,0));
    if(signal.aborted)throw Error('Cancelled');
    const template=document.getElementById('sample-'+asset);
    const raw=atob(template.content.textContent.trim());
    if(raw.length!==length)throw Error('Incomplete embedded clip');
    const bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    const file=new File([bytes],name+'.mp4',{type:'video/mp4',lastModified:Date.parse(date)});
    movies.push({demo:true,id:asset,key:'demo:'+asset,file,url:null,sourceId:'demo:'+folder,
      sourceName:folder,root:folder,folder,folderName:folder,fromFolder:true,name,
      fileName:file.name,size:file.size,lastModified:file.lastModified,duration,
      poster:'',position:0,previewRequested:false});
  }
  return movies;
};
