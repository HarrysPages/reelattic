// One controller per document. Media and timers belong only to the current session.
export function createReelPlayer({$,icon,tr,store,formatTime,showDialog,closeDialog,save,close,onMetadata,onStarted}){
  const dialog=$('playerDialog'),screen=$('cinema'),video=$('player'),pad=$('gesturePad');
  const range=$('seekInput'),rail=$('seekRail'),preview=$('seekPreview'),sample=$('sampleVideo');
  const speed=$('speedMenu'),play=$('playToggle'),sound=$('sound'),expand=$('expand');
  const rates=[0.5,0.75,1,1.25,1.5,1.75,2];
  const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
  let started=false,savedMode=false;
  let native=store.get('playerMode')==='native';
  let item=null,session=0,ready=false,rate=1,drag=null,press=null,tap=null;
  let hideTimer,jumpTimer,hintTimer,waitTimer,restartTimer,lastWritten=0;
  let frameTimer,frameTimeout,frameBusy=false,frameStarted=false;
  const duration=()=>ready && Number.isFinite(video.duration) && video.duration>0 ? video.duration:0;
  const time=()=>Number.isFinite(video.currentTime)?video.currentTime:0;
  function chooseMode(system){
    native=system;
    $('useNative').setAttribute('aria-pressed',String(native));
    $('useReel').setAttribute('aria-pressed',String(!native));
  }
  $('useReel').onclick=()=>{chooseMode(false);store.set('playerMode','reel');};
  $('useNative').onclick=()=>{chooseMode(true);store.set('playerMode','native');};
  chooseMode(native);

  function glyph(button,name,label){
    if(button.dataset.glyph!==name){button.replaceChildren(icon(name));button.dataset.glyph=name;}
    button.setAttribute('aria-label',tr(label));
  }
  function updateButtons(){
    const paused=video.paused || video.ended;
    play.dataset.mode=paused?'play':'pause';
    glyph(play,paused?'play':'pauseGlyph',paused?'playLabel':'pauseLabel');
    glyph(sound,video.muted?'muteGlyph':'volumeGlyph',video.muted?'soundLabel':'muteLabel');
    const full=document.fullscreenElement===screen;
    glyph(expand,full?'shrinkGlyph':'expandGlyph',full?'exitFullscreen':'fullscreen');
  }
  function rateText(value){
    return new Intl.NumberFormat(document.documentElement.lang||'en',{maximumFractionDigits:2}).format(value)+'×';
  }
  function syncRate(){
    speed.value=String(rate);$('speedText').textContent=rateText(rate);
  }
  function localize(){
    speed.replaceChildren();
    for(const n of rates){
      const option=document.createElement('option');
      option.value=String(n);option.textContent=rateText(n);speed.append(option);
    }
    syncRate();updateButtons();if(item)updatePip();
  }
  localize();
  function notice(key,permanent=false){
    if(screen.dataset.failed==='true')return;
    clearTimeout(hintTimer);
    const hint=$('playerHint');
    hint.textContent=tr(key);hint.hidden=false;
    if(!permanent)hintTimer=setTimeout(()=>hint.hidden=true,3200);
  }
  function reveal(){
    clearTimeout(hideTimer);screen.dataset.quiet='false';
    if(!item || native || video.paused || video.ended || drag || video.error)return;
    hideTimer=setTimeout(()=>{
      if(item && !video.paused && !drag && !native && !video.ended &&
          !screen.querySelector('button:focus-visible, input:focus-visible, select:focus-visible')){
        screen.dataset.quiet='true';
      }
    },2900);
  }
  function cancelWait(){
    clearTimeout(waitTimer);$('buffering').hidden=true;
  }
  function wait(){
    cancelWait();
    waitTimer=setTimeout(()=>{
      if(item && !native && !video.paused && !drag && !video.error)$('buffering').hidden=false;
    },450);
  }
  function paint(value=time()){
    const d=duration(),pos=clamp(value,0,d);
    range.disabled=!d;range.max=String(d||1);
    range.value=String(pos);
    $('elapsed').textContent=formatTime(pos);
    $('length').textContent=formatTime(d||NaN);
    range.setAttribute('aria-valuetext',formatTime(pos)+' / '+formatTime(d||NaN));
    $('seekFill').style.width=(d?pos/d*100:0)+'%';
  }

  // Persist only the numeric offset with the existing catalogue record.
  function playbackOffset(t){
    return video.ended || t<2 || t>=duration()-1 ? 0:Math.floor(t*10)/10;
  }
  function checkpoint(force=false){
    if(!item || !duration() || drag || video.error)return;
    const t=time();
    if(!force && Math.abs(t-lastWritten)<15)return;
    const offset=playbackOffset(t);
    lastWritten=t;
    if((item.position||0)!==offset){item.position=offset;save(item);}
  }
  function seek(t){
    if(!duration() || !Number.isFinite(t))return false;
    const goal=clamp(t,0,duration());
    try{video.currentTime=goal;paint(goal);return true;}
    catch{return false;}
  }
  function start(){
    if(!item || drag)return;
    const token=session;
    if(video.ended)seek(0);
    const denied=error=>{
      if(session!==token || !item || video.error || error?.name==='AbortError')return;
      if(error?.name==='NotSupportedError')return playbackFailure();
      cancelWait();notice('play');reveal();updateButtons();
    };
    try{video.play().catch(denied);}catch(error){denied(error);}
  }
  function toggle(){
    if(!item || drag)return;
    if(video.paused || video.ended)start();else video.pause();
    updateButtons();reveal();
  }
  function skip(delta){
    if(!item || !duration() || drag)return;
    if(!seek(time()+delta))return;
    $('restartMovie').hidden=true;
    const note=$('jumpNote');
    note.textContent=delta<0?'−10 s':'+10 s';
    note.dataset.side=delta<0?'left':'right';note.hidden=false;
    clearTimeout(jumpTimer);jumpTimer=setTimeout(()=>note.hidden=true,650);
    reveal();
  }

  // A second muted, paused element borrows the same blob URL only during a drag.
  // Never queue a seek for every pointer event. Keep just the latest target.
  function placePreview(){
    if(!drag)return;
    const w=rail.clientWidth,box=preview.offsetWidth;
    const x=clamp(drag.target/duration()*w-box/2,0,Math.max(0,w-box));
    preview.style.left=x+'px';
  }
  function scheduleFrame(){
    if(frameBusy || frameTimer!=null || sample.error)return;
    frameTimer=setTimeout(()=>{frameTimer=null;renderSample();},40);
  }
  function timeOnly(){
    clearTimeout(frameTimer);frameTimer=null;clearTimeout(frameTimeout);frameBusy=false;
    preview.dataset.frame='false';placePreview();
  }
  function renderSample(){
    if(!drag || !frameStarted || frameBusy || sample.readyState<1 || sample.error)return;
    const frameTarget=clamp(drag.target,0,Math.max(0,duration()-.05));
    if(sample.readyState>=2 && !sample.seeking && Math.abs(sample.currentTime-frameTarget)<.035){
      preview.dataset.frame='true';placePreview();return;
    }
    frameBusy=true;
    clearTimeout(frameTimeout);frameTimeout=setTimeout(timeOnly,1400);
    try{sample.currentTime=frameTarget;}catch{timeOnly();}
  }
  function sampleReady(){
    if(!drag || !frameStarted || sample.seeking || sample.readyState<2)return;
    clearTimeout(frameTimeout);frameBusy=false;
    const desired=clamp(drag.target,0,Math.max(0,duration()-.05));
    if(Math.abs(sample.currentTime-desired)>.12){
      scheduleFrame();
    }else{
      preview.dataset.frame='true';placePreview();
    }
  }
  function releaseSample(){
    clearTimeout(frameTimer);frameTimer=null;clearTimeout(frameTimeout);
    preview.hidden=true;preview.dataset.frame='false';
    if(frameStarted){
      frameStarted=false;sample.pause();sample.removeAttribute('src');sample.load();
    }
    frameBusy=false;
  }
  function moveDrag(e){
    if(!drag || e.pointerId!==drag.id || !duration())return;
    const rect=drag.rect;
    const fraction=clamp((e.clientX-rect.left)/Math.max(1,rect.width),0,1);
    drag.target=fraction*duration();
    paint(drag.target);
    $('sampleTime').textContent=formatTime(drag.target);
    placePreview();
    scheduleFrame();
  }
  function beginDrag(e){
    if(!item || native || drag || !duration() || e.button!==0 || e.isPrimary===false)return;
    e.preventDefault();cancelTap();press=null;
    drag={rect:rail.getBoundingClientRect(),id:e.pointerId,resume:!video.paused && !video.ended,target:time()};
    try{range.setPointerCapture?.(e.pointerId);}catch{drag=null;return;}
    $('restartMovie').hidden=true;screen.dataset.scrub='true';video.pause();reveal();
    cancelWait();preview.hidden=false;preview.dataset.frame='false';
    frameStarted=true;sample.muted=true;sample.src=item.url;
    moveDrag(e);
  }
  function endDrag(commit,resume=true){
    if(!drag)return;
    const current=drag;drag=null;
    if(range.hasPointerCapture?.(current.id))range.releasePointerCapture(current.id);
    releaseSample();screen.dataset.scrub='false';
    if(commit){seek(current.target);checkpoint(true);}else paint();
    if(current.resume && resume && document.visibilityState!=='hidden' && !video.ended)start();
    reveal();
  }
  sample.addEventListener('loadedmetadata',renderSample);
  sample.addEventListener('seeked',sampleReady);
  sample.addEventListener('loadeddata',sampleReady);
  sample.addEventListener('error',()=>{if(drag && frameStarted)timeOnly();});
  range.addEventListener('pointerdown',beginDrag);
  range.addEventListener('pointermove',moveDrag);
  range.addEventListener('pointerup',e=>{
    if(drag && drag.id===e.pointerId){moveDrag(e);endDrag(true);}
  });
  for(const name of ['pointercancel','lostpointercapture']){
    range.addEventListener(name,e=>{if(drag && drag.id===e.pointerId)endDrag(false);});
  }
  range.addEventListener('input',()=>{
    if(!drag && item){seek(Number(range.value));reveal();}
  });
  range.addEventListener('change',()=>checkpoint(true));
  window.addEventListener?.('resize',()=>{
    if(drag){drag.rect=rail.getBoundingClientRect();placePreview();}
  });

  function cancelTap(){if(tap)clearTimeout(tap.timer);tap=null;}
  function registerTap(e){
    const bounds=pad.getBoundingClientRect();
    const x=(e.clientX-bounds.left)/Math.max(1,bounds.width);
    const side=x<.42?-1:x>.58?1:0;
    // Revealing the controls must never toggle playback, even after the double-tap window.
    reveal();
    if(!side){cancelTap();return;}
    if(tap && tap.side===side && Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<90){
      cancelTap();skip(10*side);return;
    }
    cancelTap();
    tap={side,x:e.clientX,y:e.clientY,timer:setTimeout(()=>{tap=null;},265)};
  }
  pad.addEventListener('pointerdown',e=>{
    if(!item || native || drag || e.button!==0 || e.isPrimary===false){press=null;return;}
    press={id:e.pointerId,x:e.clientX,y:e.clientY};
    try{pad.setPointerCapture?.(e.pointerId);}catch{press=null;}
  });
  pad.addEventListener('pointerup',e=>{
    if(!press || press.id!==e.pointerId)return;
    const dx=e.clientX-press.x,dy=e.clientY-press.y,left=press.x<32;
    press=null;
    if((dy>90 && Math.abs(dx)<dy*.65) || (left && dx>95 && Math.abs(dy)<dx*.55)){
      cancelTap();close();return;
    }
    if(Math.hypot(dx,dy)<16)registerTap(e);
  });
  pad.addEventListener('pointercancel',()=>{press=null;cancelTap();});
  pad.addEventListener('contextmenu',e=>e.preventDefault());
  screen.addEventListener('pointermove',e=>{
    // A click may synthesize a mouse move before hit-testing, also on touch devices.
    if(e.pointerType==='mouse' && !drag && screen.dataset.quiet!=='true')reveal();
  });
  screen.addEventListener('focusin',reveal);
  // Ignore a drag that began on a control. Only the video surface owns dismissal.
  let centerPress=null,skipClick=false,buttonPress=false;
  play.addEventListener('pointerdown',e=>{
    buttonPress=e.button!==2 && e.isPrimary!==false && screen.dataset.quiet!=='true';
    centerPress={x:e.clientX,y:e.clientY};skipClick=screen.dataset.quiet==='true';
  });
  play.addEventListener('pointercancel',()=>{centerPress=null;skipClick=false;buttonPress=false;});
  play.addEventListener('pointerup',e=>{
    if(centerPress && Math.hypot(e.clientX-centerPress.x,e.clientY-centerPress.y)>15)skipClick=true;
    centerPress=null;
  });
  play.onclick=e=>{
    cancelTap();
    const ownPress=buttonPress;buttonPress=false;
    // Keyboard and accessibility activation have click detail zero.
    if(screen.dataset.quiet==='true' || (e?.detail>0 && !ownPress) || (skipClick && e?.detail!==0)){
      skipClick=false;reveal();return;
    }
    skipClick=false;toggle();
  };
  sound.onclick=()=>{video.muted=!video.muted;updateButtons();reveal();};
  speed.addEventListener('change',()=>{
    const chosen=Number(speed.value);
    try{
      if(rates.includes(chosen))video.playbackRate=chosen;
      rate=video.playbackRate||1;
    }catch{notice('badSpeed');}
    syncRate();speed.blur?.();reveal();
  });
  speed.addEventListener('blur',reveal);
  function spaceKey(e){
    e.preventDefault();
    if(e.repeat)return;
    if(screen.dataset.quiet==='true')reveal();else toggle();
  }
  function playbackKey(e){
    if(e.key==='Tab'){reveal();return;}
    if(e.key==='Escape' && drag){e.preventDefault();endDrag(false);return;}
    if(drag)return;
    if(e.key==='ArrowRight' || e.key==='ArrowLeft'){
      e.preventDefault();skip(e.key==='ArrowRight'?10:-10);
    }else if(e.key===' ' && e.target.tagName!=='BUTTON'){
      spaceKey(e);
    }
  }
  dialog.addEventListener('keydown',e=>{
    if(native || !item || e.target===speed || e.altKey || e.ctrlKey || e.metaKey)return;
    playbackKey(e);
  });
  $('restartMovie').onclick=()=>{
    if(seek(0)){checkpoint(true);$('restartMovie').hidden=true;start();reveal();}
  };
  $('closePlayer').onclick=close;
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  dialog.addEventListener('close',()=>{if(item && !dialog.open)close();});
  expand.onclick=async()=>{
    if(!item)return;
    const token=session;
    try{
      if(document.fullscreenElement===screen)await document.exitFullscreen();
      else if(screen.requestFullscreen && document.fullscreenEnabled!==false)await screen.requestFullscreen();
      else if(video.webkitEnterFullscreen)video.webkitEnterFullscreen();
      else notice('noFull');
    }catch{if(token===session)notice('noFull');}
    reveal();
  };
  document.addEventListener('fullscreenchange',()=>{if(item){updateButtons();placePreview();reveal();}});

  function resumePlayback(first){
    const saved=item.position;
    if(first && Number.isFinite(saved) && saved>=2 && saved<duration()-1 && seek(saved)){
      lastWritten=saved;$('restartMovie').hidden=false;
      restartTimer=setTimeout(()=>$('restartMovie').hidden=true,5500);
    }
  }
  video.addEventListener('loadedmetadata',()=>{
    if(!item || video.readyState<1 || !Number.isFinite(video.duration) || video.duration<=0)return;
    const first=!ready;
    ready=true;updatePip();
    item.duration=video.duration;
    if(video.videoWidth && video.videoHeight){item.width=video.videoWidth;item.height=video.videoHeight;}
    onMetadata(item);
    resumePlayback(first);
    if(!native){
      try{video.playbackRate=rate;}catch{rate=1;syncRate();}
    }
    paint();updateButtons();reveal();
  });
  video.addEventListener('timeupdate',()=>{
    if(item && ready && !drag){paint();checkpoint();}
  });
  video.addEventListener('playing',()=>{
    updatePip();
    if(!item)return;
    if(video.error)return;
    if(!started && ready && !video.paused && video.currentSrc===item.url){
      started=true;
      onStarted?.(item);
    }
    cancelWait();clearFailure();updateButtons();reveal();
  });
  video.addEventListener('pause',()=>{
    if(!item || !video.paused)return;
    cancelWait();checkpoint(true);updateButtons();reveal();
  });
  video.addEventListener('ended',()=>{
    if(!item || !video.ended)return;
    cancelWait();$('restartMovie').hidden=true;checkpoint(true);paint();updateButtons();reveal();
  });
  video.addEventListener('volumechange',updateButtons);
  video.addEventListener('waiting',wait);
  video.addEventListener('canplay',()=>{cancelWait();updatePip();});
  // A queued event from an aborted load must not taint the next clip.
  const retry=$('retryMovie');
  function clearFailure(){
    retry.hidden=true;
    delete screen.dataset.failed;
    $('playerHint').hidden=true;
  }
  function playbackFailure(){
    if(!item || !item.url || video.src!==item.url ||
       (video.currentSrc && video.currentSrc!==item.url))return;
    cancelWait();cancelTap();endDrag(false,false);reveal();
    clearTimeout(hintTimer);clearTimeout(hideTimer);
    screen.dataset.failed='true';
    $('playerHint').textContent=item.name+' · '+tr('playFail');
    $('playerHint').hidden=false;
    retry.hidden=false;
  }
  video.addEventListener('error',()=>{
    if(!video.error || video.error.code===1)return;
    playbackFailure();
  });
  retry.onclick=()=>{
    if(!item || retry.hidden || document.documentElement.dataset.locked==='true')return;
    session++;ready=false;clearFailure();resetBackground();
    video.load();wait();start();reveal();
  };
  // Only the main video participates in system Picture in Picture. Keep the
  // same source while a player moves between inline, full screen and PiP.
  const pip=$('pipToggle');
  let floating=false,pendingPip=false,backgroundTimer,systemPress=null;
  const inPip=()=>floating || document.pictureInPictureElement===video ||
    video.webkitPresentationMode==='picture-in-picture';
  const standardPip=()=>typeof video.requestPictureInPicture==='function' && document.pictureInPictureEnabled!==false;
  function webkitPip(){
    try{return typeof video.webkitSetPresentationMode==='function' &&
      video.webkitSupportsPresentationMode?.('picture-in-picture')!==false;}catch{return false;}
  }
  function updatePip(){
    pip.hidden=!item || !(standardPip() || webkitPip());
    pip.disabled=!ready || pendingPip;
    const active=!!item && inPip();
    screen.dataset.pip=String(active);
    pip.setAttribute('aria-pressed',String(active));
    const label=tr(active?'pipReturn':'pipLabel');
    pip.setAttribute('aria-label',label);pip.title=label;
  }
  function resetBackground(){
    clearTimeout(backgroundTimer);backgroundTimer=null;
  }
  function changedPip(on){
    if(!item)return;
    floating=on;reveal();
    if(on){clearTimeout(pipWatch);pendingPip=false;$('playerHint').hidden=true;}
    if(on)resetBackground();
    else if(document.visibilityState==='hidden' || document.documentElement.dataset.locked==='true')suspend();
    updatePip();
  }
  video.addEventListener('enterpictureinpicture',()=>changedPip(true));
  video.addEventListener('leavepictureinpicture',()=>changedPip(false));
  video.addEventListener('webkitpresentationmodechanged',()=>changedPip(video.webkitPresentationMode==='picture-in-picture'));
  function exitPip(){
    if(document.pictureInPictureElement===video && document.exitPictureInPicture)return document.exitPictureInPicture();
    if(video.webkitPresentationMode==='picture-in-picture')video.webkitSetPresentationMode('inline');
  }
  // Call the native video method inside the tap, before any asynchronous work.
  let preferStandard=false,pipWatch;
  function pipHint(error){
    if(document.fullscreenElement || video.webkitDisplayingFullscreen ||
        video.webkitPresentationMode==='fullscreen')return 'pipFull';
    if(video.readyState<2 || video.ended || error?.name==='InvalidStateError')return 'pipWait';
    if(error?.name==='SecurityError' || error?.name==='NotSupportedError')return 'pipUnsupported';
    return 'pipRetry';
  }
  function watchPip(token,method,manual){
    // WebKit can change presentation asynchronously or ignore a request.
    pipWatch=setTimeout(()=>{
      if(token!==session || !item)return;
      if(inPip()){changedPip(true);return;}
      preferStandard=method==='webkit' && standardPip();
      pendingPip=false;updatePip();
      if(manual)notice(pipHint());
    },1200);
  }
  function pipEntryAllowed(manual){
    if(!item || pendingPip || !ready || drag || inPip())return false;
    return manual || !(video.paused || video.ended);
  }
  function finishPipEntry(manual,reason){
    pendingPip=false;updatePip();
    if(manual && !inPip())notice(pipHint(reason));
  }
  async function enterPip(manual){
    if(!pipEntryAllowed(manual))return;
    const token=session;
    if(manual && (video.readyState<2 || video.ended)){notice('pipWait');return;}
    pendingPip=true;updatePip();
    clearTimeout(pipWatch);
    return requestPip(token,manual);
  }
  function pipSupported(method){
    return method==='webkit'?webkitPip():standardPip();
  }
  function pipRequestExpired(token){
    return token!==session || !item || inPip();
  }
  async function requestPip(token,manual){
    const order=preferStandard?['standard','webkit']:['webkit','standard'];
    let reason;
    for(const method of order){
      if(pipRequestExpired(token))break;
      try{
        if(!pipSupported(method))continue;
        if(method==='webkit')video.webkitSetPresentationMode('picture-in-picture');
        else await video.requestPictureInPicture();
        if(token!==session)return;
        if(!inPip()){
          watchPip(token,method,manual);
          return;
        }
        break;
      }catch(error){reason=error;}
    }
    if(token===session)finishPipEntry(manual,reason);
  }
  pip.onclick=async()=>{
    if(!inPip())return enterPip(true);
    try{await exitPip();updatePip();}catch{notice('pipExit');}
  };
  function bindPip(enabled){
    try{
      navigator.mediaSession?.setActionHandler('enterpictureinpicture',enabled?()=>enterPip(false):null);
    }catch{} // Some platforms implement only the native automatic transition.
  }
  function background(){
    if(!item)return false;
    if(inPip()){checkpoint(true);return true;}
    if(!ready || drag || video.paused || video.ended || !(standardPip() || webkitPip())){
      suspend();return false;
    }
    cancelTap();checkpoint(true);resetBackground();
    // Allow time for Safari's own transition. A rejected automatic request
    // must not leave the soundtrack playing invisibly in the background.
    backgroundTimer=setTimeout(()=>{
      if(item && !inPip() && document.visibilityState==='hidden')suspend();
    },1600);
    enterPip(false);
    return true;
  }
  function foreground(){
    resetBackground();
    if(item && !inPip() && document.documentElement.dataset.locked==='true'){
      if(video.webkitDisplayingFullscreen)try{video.webkitExitFullscreen();}catch{}
      suspend();
    }
  }
  // Keep the native control strip free for seeking, volume and full screen.
  video.addEventListener('pointerdown',e=>{
    systemPress=null;
    if(!native || !item || e.isPrimary===false || e.button!==0)return;
    const r=video.getBoundingClientRect();
    if(e.clientY>=r.bottom-78 || e.clientY<r.top)return;
    systemPress={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  screen.addEventListener('pointerup',e=>{
    const start=systemPress;systemPress=null;
    if(!start || !native || !item || start.id!==e.pointerId)return;
    const dy=e.clientY-start.y;
    if(dy>90 && Math.abs(e.clientX-start.x)<dy*.65){e.preventDefault();close();}
  },true);
  screen.addEventListener('pointercancel',()=>{systemPress=null;},true);
  $('skipBack').onclick=()=>{cancelTap();skip(-10);};
  $('skipAhead').onclick=()=>{cancelTap();skip(10);};
  function open(movie,folder){
    clearFailure();savedMode=native;
    if(movie.demo)native=false;
    session++;started=false;item=movie;ready=false;lastWritten=0;rate=1;
    screen.dataset.native=String(native);screen.dataset.scrub='false';
    $('playerTitle').textContent=movie.name;$('playerFolder').textContent=folder;
    for(const id of ['playerHint','restartMovie','jumpNote','buffering','seekPreview'])$(id).hidden=true;
    expand.hidden=!!movie.demo || !(screen.requestFullscreen && document.fullscreenEnabled!==false) && !video.webkitEnterFullscreen;
    video.controls=native;
    if('autoPictureInPicture' in video)video.autoPictureInPicture=!movie.demo;
    bindPip(!movie.demo);updatePip();
    video.muted=false;video.defaultPlaybackRate=1;
    if(movie.poster && movie.verified)video.poster=movie.poster;else video.removeAttribute('poster');
    movie.url=URL.createObjectURL(movie.file);
    syncRate();paint();updateButtons();showDialog(dialog);
    video.src=movie.url;
    wait();start();reveal();
  }
  function suspend(){
    if(!item)return;
    press=null;cancelTap();endDrag(false,false);checkpoint(true);video.pause();cancelWait();
  }
  function stop(){
    if(!item)return;
    session++;centerPress=null;skipClick=false;buttonPress=false;systemPress=null;resetBackground();bindPip(false);
    try{exitPip()?.catch(()=>{});}catch{}
    clearTimeout(pipWatch);floating=false;pendingPip=false;suspend();
    const movie=item;native=savedMode;item=null;ready=false;screen.dataset.pip='false';
    for(const timer of [hideTimer,jumpTimer,hintTimer,restartTimer,waitTimer])clearTimeout(timer);
    if(document.fullscreenElement===screen)document.exitFullscreen()?.catch(()=>{});
    if(video.webkitDisplayingFullscreen)try{video.webkitExitFullscreen();}catch{}
    clearFailure();video.removeAttribute('src');video.removeAttribute('poster');video.load();
    if(movie.url){URL.revokeObjectURL(movie.url);movie.url=null;}
    closeDialog(dialog);
  }
  window.addEventListener?.('pagehide',()=>{if(!inPip())suspend();});
  return {open,stop,suspend,localize,notice,background,foreground};
}
