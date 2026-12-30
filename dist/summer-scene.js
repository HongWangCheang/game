/** Native Blender stills and a short wake animation for the resting seal.
 * Only this summer mount is writable. Timer, camera monitoring and pet state
 * remain external inputs; this module never writes their state or storage.
 */
const forest = document.getElementById('forest');
const mount = document.getElementById('world-summer');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
// All layers use the same fixed 3:2 Blender camera. Relative to the selected
// lagoon composition, the seal has already been enlarged 8% in the render.
const SOURCE = Object.freeze({width:1536,height:1024,subjectWidth:.67,subjectHeight:.45,contactX:710/1536,contactY:.75});
const WAKE = Object.freeze({
  width: 768,
  height: 512,
  columns: 6,
  rows: 4,
  openMs: 850,
  closeMs: 560
});
const LAST_WAKE_FRAME = WAKE.columns * WAKE.rows - 1;
// Eight-second shallow-water simulation. The resting and waking pup stays on its own layer.
const ASSETS = Object.freeze({
  beach:'./assets/summer-beach-lagoon.webp?v=tide-2',
  sleep:'./assets/summer-seal-sleep-lagoon.webp',
  awake:'./assets/summer-seal-awake-lagoon.webp',
  wake:'./assets/summer-seal-wake-lagoon.webp',
  surf:'./assets/summer-lagoon-surf.mp4?v=tide-2',
  moonSurf:'./assets/summer-lagoon-moon.mp4'
});
const isSummer = () => forest?.dataset.season === 'summer';
const clamp = (value,low,high) => Math.max(low,Math.min(high,value));
let canvas,context,beach,sleep,awake,wakeAtlas,loading,awakeLoading,wakeLoading;
let awakeAttempted=false,wakeAttempted=false;
let width=0,height=0,ratio=1,frameId=0,previous=0,nextPaint=0,elapsed=0;
let running=forest?.dataset.state==='running',wakeProgress=0,lastWakeFrame=-1;
let surfVideo,surfPlayAttempt;
let surfHasFrame=false,surfFailed=false;
let night=false,surfTime=0,weather='sunny';
const targetWakeProgress = () => running&&awake?1:0;
const canAnimateWake = () => Boolean(awake&&wakeAtlas&&!reducedMotion.matches);
const wakeFrame = () => Math.round(wakeProgress*LAST_WAKE_FRAME);

// Close, hold and reopen using the original eyelid, head and flipper poses.
// Times in ms, relative to the cue rather than the timer's animation loop.
const blinkTimes = {
  cheer: [155,385,430,907],
  rest: [310,900,1460,2380],
  tap: [0,135,180,455]
};
let blink=null;
function ease(t) {
  const u=clamp(t,0,1);
  return u*u*(3-2*u);
}
function playBlink(now) {
  const [start,closed,open,end]=blink.times;
  const ms=now-(blink.startTime??=now);
  blink.closing=ms<open;
  wakeProgress=blink.closing
    ? blink.from*(1-ease((ms-start)/(closed-start)))
    : ease((ms-open)/(end-open));
  if (ms>=end) blink=null;
}

function settleWake() {
  wakeProgress=targetWakeProgress();
}
let dragging=false,startX=0,startY=0,targetX=0,targetY=0,dragX=0,dragY=0;

function projection() {
  const scale=Math.max(width/SOURCE.width,height/SOURCE.height);
  const w=SOURCE.width*scale,h=SOURCE.height*scale;
  return {x:(width-w)/2,y:(height-h)/2,width:w,height:h};
}

function image(path,w,h) {
  return new Promise((resolve,reject)=>{
    const asset=new Image();asset.decoding='async';
    asset.onload=()=>asset.naturalWidth===w&&asset.naturalHeight===h
      ?resolve(asset):reject(new Error(`Wrong native camera dimensions: ${path}`));
    asset.onerror=()=>reject(new Error(`Could not load summer layer: ${path}`));
    asset.src=new URL(path,import.meta.url).href;
  });
}

function shouldPlaySurf() {
  return running && isSummer() && !document.hidden && !reducedMotion.matches
    && mount.clientWidth>0 && mount.clientHeight>0;
}

function pauseSurf() {
  if (!surfVideo) return;
  const pending=surfPlayAttempt;
  surfPlayAttempt=undefined;
  if (pending || !surfVideo.paused) surfVideo.pause();
  if (surfHasFrame && !surfFailed) mount.dataset.surfStatus='paused';
}

function fallbackSurf() {
  surfFailed=true;
  surfHasFrame=false;
  pauseSurf();
  mount.dataset.surfStatus='fallback';
  draw();
}

function createSurfVideo() {
  const video=document.createElement('video');
  video.defaultMuted=true;
  video.muted=true;
  video.loop=true;
  video.playsInline=true;
  video.preload='auto';
  video.disablePictureInPicture=true;
  video.setAttribute('aria-hidden','true');
  video.addEventListener('loadedmetadata',()=>{
    if (video!==surfVideo) return;
    if (video.videoWidth!==SOURCE.width || video.videoHeight!==SOURCE.height) return fallbackSurf();
    if (surfTime>0 && video.duration>0) video.currentTime=surfTime%video.duration;
  });
  video.addEventListener('playing',()=>{
    if (video!==surfVideo) return;
    if (surfFailed || !shouldPlaySurf()) {
      if (!video.paused) video.pause();
      return;
    }
    if (video.paused) return;
    surfHasFrame=true;
    mount.dataset.surfStatus='playing';
    draw();
  });
  video.addEventListener('error',()=>{ if (video===surfVideo) fallbackSurf(); });
  mount.dataset.surfStatus='loading';
  // Composite the 60 fps tide natively under the transparent pup, independent of canvas paints.
  mount.prepend(video);
  surfVideo=video;
  const surf=weather==='sunny'?ASSETS.surf:'./assets/weather/summer-'+weather+'-surf.mp4';
  video.src=new URL(night?ASSETS.moonSurf:surf,import.meta.url).href;
}

function syncSurf() {
  // All weather passes use the same eight-second tide. Keep its phase, but
  // release the old decoder, including any play request still in flight.
  const {light,weather:choice}=document.documentElement.dataset;
  const nextNight=light==='night';
  const nextWeather=!nextNight && (choice==='cloudy'||choice==='rainy')?choice:'sunny';
  if (isSummer() && (nextNight!==night || nextWeather!==weather)) {
    night=nextNight;
    weather=nextWeather;
    if (surfVideo) {
      if (surfHasFrame) surfTime=surfVideo.currentTime;
      pauseSurf();
      const old=surfVideo;
      surfVideo=null;
      old.remove();
      old.removeAttribute('src');
      old.load();
    }
    surfHasFrame=surfFailed=false;
    delete mount.dataset.surfStatus;
  }
  if (!shouldPlaySurf()) {
    pauseSurf();
    return;
  }
  if (!surfVideo) createSurfVideo();
  const video=surfVideo;
  if (surfFailed || surfPlayAttempt || !video.paused) return;
  const attempt=video.play();
  surfPlayAttempt=attempt;
  attempt.then(()=>{
    if (surfPlayAttempt===attempt) surfPlayAttempt=undefined;
    if (!shouldPlaySurf() || surfFailed) pauseSurf();
  },()=>{
    // pause() rejects an in-flight play promise. A newer request owns playback.
    if (surfPlayAttempt!==attempt) return;
    surfPlayAttempt=undefined;
    mount.dataset.surfStatus='fallback';
  });
}

function surfReady() {
  return surfHasFrame && !reducedMotion.matches && surfVideo.readyState>=2;
}

function draw() {
  if (!context||!beach||!sleep||!width||!height||!isSummer()||document.hidden) return;
  const rect=projection();
  const fit=Math.min(1,width*.92/(rect.width*SOURCE.subjectWidth),height*.82/(rect.height*SOURCE.subjectHeight));
  const maximum=rect.width*.003*fit,dx=clamp(dragX,-maximum,maximum),dy=clamp(dragY,-maximum*.5,maximum*.5);
  const breath=reducedMotion.matches?0:Math.sin(elapsed*1.1)*.002;
  const pivotX=rect.x+rect.width*SOURCE.contactX,pivotY=rect.y+rect.height*SOURCE.contactY;
  // Keep the approved off-centre pose until the near flipper reaches the margin.
  const contactX=Math.max(pivotX,width*.04+rect.width*SOURCE.subjectWidth*fit*.5);
  const contactY=height*.5+(SOURCE.contactY-.5)*rect.height*fit;
  context.setTransform(ratio,0,0,ratio,0,0);context.clearRect(0,0,width,height);
  // Night and weather stills sit beneath the same transparent pup.
  if (!night && weather==='sunny' && !surfReady()) context.drawImage(beach,rect.x,rect.y,rect.width,rect.height);
  context.save();context.translate(contactX+dx,contactY+dy*.35);context.scale(fit*(1+breath*.30),fit*(1+breath));
  const frameIndex=wakeFrame();
  const sealX=rect.x-pivotX,sealY=rect.y-pivotY;
  if (frameIndex===0 || frameIndex===LAST_WAKE_FRAME) {
    const still = frameIndex===0 ? sleep : awake;
    context.drawImage(still,sealX,sealY,rect.width,rect.height);
  } else {
    const column = frameIndex % WAKE.columns;
    const row = Math.floor(frameIndex / WAKE.columns);
    context.drawImage(wakeAtlas,column*WAKE.width,row*WAKE.height,WAKE.width,WAKE.height,
      sealX,sealY,rect.width,rect.height);
  }
  context.restore();
  lastWakeFrame=frameIndex;
  mount.dataset.wakeFrame=String(frameIndex);
  if (frameIndex===0) mount.dataset.pose='sleeping';
  else if (frameIndex===LAST_WAKE_FRAME) mount.dataset.pose='awake';
  else mount.dataset.pose=running&&!blink?.closing?'opening':'closing';
  mount.dataset.motionTime=elapsed.toFixed(2);mount.dataset.subjectScale=fit.toFixed(3);
}

function stop() {
  blink=null;
  cancelAnimationFrame(frameId);frameId=0;previous=nextPaint=0;
  dragging=false;targetX=targetY=0;
  pauseSurf();
}
function syncActivity() {
  running=forest.dataset.state==='running';
  mount.dataset.activity=running?'learning':'resting';
}
function frame(now) {
  frameId=0;
  if (!isSummer()||document.hidden||!width||!height||!beach||!sleep) return;
  // A frame can observe the new preference before the media-query change event.
  // Stop the separate video decoder as well as the animation loop in that frame.
  if (reducedMotion.matches) return syncMotion();
  const ms=previous?now-previous:0;
  const dt=Math.min(ms/1000,.05);
  previous=now;elapsed+=dt;
  const target=targetWakeProgress();
  if (blink) playBlink(now);
  else if (canAnimateWake()&&wakeProgress!==target) {
    const duration=target===1?WAKE.openMs:WAKE.closeMs;
    const step=ms/duration;
    wakeProgress=target===1?Math.min(target,wakeProgress+step):Math.max(target,wakeProgress-step);
  }
  const easing=1-Math.exp(-dt*6);dragX+=(targetX-dragX)*easing;dragY+=(targetY-dragY)*easing;
  // Only the breathing and wake layers need canvas updates.
  const interval=1000/30;
  if (now+.5>=nextPaint) {
    draw();
    nextPaint=Math.max(nextPaint+interval,now+interval/2);
  } else if (lastWakeFrame!==wakeFrame()) {
    draw();
  }
  frameId=requestAnimationFrame(frame);
}
function syncMotion() {
  stop();syncActivity();settleWake();
  dragX=dragY=0;
  syncSurf();resume();
}
function resume() {
  if (!beach||!sleep||!isSummer()||document.hidden||!width||!height) return;
  if (reducedMotion.matches) { draw();return; }
  if (!frameId) { previous=0;frameId=requestAnimationFrame(frame); }
}
function resize() {
  if (!canvas||!context) return;
  const w=mount.clientWidth,h=mount.clientHeight,r=Math.min(window.devicePixelRatio||1,2);
  if (width!==w||height!==h||ratio!==r) {
    width=w;height=h;ratio=r;canvas.width=Math.max(1,Math.round(w*r));canvas.height=Math.max(1,Math.round(h*r));
    context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';dragX=dragY=targetX=targetY=0;
    syncSurf();
  }
  draw();resume();
}

function ensureAwake(retry=false) {
  if (awake||awakeLoading||awakeAttempted&&!retry) return;
  awakeAttempted=true;
  mount.dataset.poseAssetStatus='loading';
  awakeLoading=image(ASSETS.awake,SOURCE.width,SOURCE.height).then(character=>{
    awake=character;
    mount.dataset.poseAssetStatus='ready';
    settleWake();
    draw();resume();
  }).catch(error=>{
    mount.dataset.poseAssetStatus='failed';
    console.warn('Summer awake layer unavailable.',error);
  }).finally(()=>{awakeLoading=null;});
}

function ensureWakeAtlas(retry=false) {
  if (wakeAtlas||wakeLoading||wakeAttempted&&!retry) return;
  wakeAttempted=true;
  mount.dataset.wakeAnimationStatus='loading';
  wakeLoading=image(ASSETS.wake,WAKE.width*WAKE.columns,WAKE.height*WAKE.rows).then(atlas=>{
    wakeAtlas=atlas;
    mount.dataset.wakeAnimationStatus='ready';
  }).catch(error=>{
    mount.dataset.wakeAnimationStatus='failed';
    console.warn('Summer wake animation unavailable.',error);
  }).finally(()=>{wakeLoading=null;});
}

function createCanvas() {
  if (canvas) return;
  const candidate=document.createElement('canvas'),ctx=candidate.getContext('2d',{alpha:true});
  if (!ctx) throw new Error('Canvas 2D unavailable');
  canvas=candidate;context=ctx;canvas.setAttribute('aria-hidden','true');mount.appendChild(canvas);
  new ResizeObserver(resize).observe(mount);window.addEventListener('resize',resize);
  canvas.addEventListener('pointerdown',event=>{
    if (!isSummer()||!beach||!sleep) return;
    dragging=true;startX=event.clientX;startY=event.clientY;canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event=>{
    if (!dragging) return;
    const maximum=projection().width*.003;
    targetX=clamp((event.clientX-startX)*.035,-maximum,maximum);targetY=clamp((event.clientY-startY)*.025,-maximum*.5,maximum*.5);
    if (reducedMotion.matches) { dragX=targetX;dragY=targetY;draw(); } else resume();
  });
  const release=()=>{dragging=false;targetX=targetY=0;if(reducedMotion.matches){dragX=dragY=0;draw();}};
  canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',release);
  resize();
}

function syncSeason() {
  if (!isSummer()) { stop();return; }
  syncActivity();settleWake();syncSurf();
  if (beach&&sleep) {
    resize();ensureAwake(true);ensureWakeAtlas(true);resume();return;
  }
  if (loading) return;
  mount.dataset.ready='false';mount.dataset.presentation='blender-lagoon';
  loading=Promise.all([image(ASSETS.beach,SOURCE.width,SOURCE.height),image(ASSETS.sleep,SOURCE.width,SOURCE.height)]).then(([background,character])=>{
    beach=background;sleep=character;createCanvas();resize();mount.dataset.ready='true';
    ensureAwake();ensureWakeAtlas();resume();
  }).catch(error=>{
    stop();beach=sleep=null;loading=null;mount.dataset.ready='false';
    console.warn('Summer layers unavailable; displaying the native scene poster.',error);
  });
}

if (forest&&mount) {
  const syncBackdrop=()=>{ if (isSummer()) { syncSurf();draw(); } };
  document.addEventListener('scene:light',syncBackdrop);
  document.addEventListener('scene:weather',syncBackdrop);
  document.addEventListener('companion:cue',({detail})=>{
    if (!isSummer()||detail?.season!=='summer') return;
    if (detail.kind==='clear') { blink=null;return; }
    if (!running||document.hidden||!canAnimateWake()||!Object.hasOwn(blinkTimes,detail.kind)) return;
    blink={times:blinkTimes[detail.kind],from:wakeProgress,startTime:previous||null};
    resume();
  });
  document.addEventListener('season:change',()=>syncSeason());
  document.addEventListener('visibilitychange',()=>document.hidden?stop():syncSeason());
  document.addEventListener('study:state',event=>{
    const next=event.detail.status==='running',changed=next!==running;
    running=next;
    if (!running) blink=null;
    mount.dataset.activity=next?'learning':'resting';
    syncSurf();
    if (!isSummer()||document.hidden) return;
    if (next&&beach&&sleep) {
      ensureAwake(changed);
      ensureWakeAtlas(changed);
    }
    if (!canAnimateWake()) settleWake();
    draw();resume();
  });
  reducedMotion.addEventListener('change',syncMotion);
  syncSeason();
}
