/** Native Blender stills and a short wake animation for the resting seal.
 * Only this summer mount is writable. Timer, camera monitoring and pet state
 * remain external inputs; this module never writes their state or storage.
 */
const forest = document.getElementById('forest');
const mount = document.getElementById('world-summer');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
// Both stills share the same camera and resting pose.
const SOURCE = Object.freeze({width:1600,height:1200,subjectWidth:.89,subjectHeight:.74,contactX:.50,contactY:.87,centreY:.55});
const WAKE = Object.freeze({
  width: 800,
  height: 600,
  columns: 6,
  rows: 4,
  openMs: 850,
  closeMs: 560
});
const LAST_WAKE_FRAME = WAKE.columns * WAKE.rows - 1;
// The shore film covers this band of the original beach image.
// Footage by Jyoti Pur, Pexels video 5038048, used under the Pexels License.
const SURF = Object.freeze({width:960,height:432,top:248,sourceHeight:720});
const ASSETS = Object.freeze({
  beach:'./assets/summer-beach.jpeg?v=tropical-20261110',
  sleep:'./assets/summer-seal.png?v=seal-soft-wake',
  awake:'./assets/summer-seal-awake.png?v=seal-soft-wake',
  wake:'./assets/summer-seal-wake.png?v=seal-soft-wake',
  surf:'./assets/summer-filmed-shore.mp4?v=natural-shore'
});
const isSummer = () => forest?.dataset.season === 'summer';
const clamp = (value,low,high) => Math.max(low,Math.min(high,value));
let canvas,context,beach,sleep,awake,wakeAtlas,loading,awakeLoading,wakeLoading;
let awakeAttempted=false,wakeAttempted=false;
let width=0,height=0,ratio=1,frameId=0,previous=0,lastPaint=0,elapsed=0;
let running=forest?.dataset.state==='running',wakeProgress=0,lastWakeFrame=-1;
let surfVideo,surfPlayAttempt;
let surfHasFrame=false,surfFailed=false;
const targetWakeProgress = () => running&&awake?1:0;
const canAnimateWake = () => Boolean(awake&&wakeAtlas&&!reducedMotion.matches);
const wakeFrame = () => Math.round(wakeProgress*LAST_WAKE_FRAME);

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
  video.addEventListener('loadedmetadata',()=>{
    if (video.videoWidth!==SURF.width || video.videoHeight!==SURF.height) fallbackSurf();
  });
  video.addEventListener('playing',()=>{
    if (surfFailed || !shouldPlaySurf()) {
      if (!video.paused) video.pause();
      return;
    }
    if (video.paused) return;
    surfHasFrame=true;
    mount.dataset.surfStatus='playing';
    draw();
  });
  video.addEventListener('error',fallbackSurf);
  mount.dataset.surfStatus='loading';
  surfVideo=video;
  video.src=new URL(ASSETS.surf,import.meta.url).href;
}

function syncSurf() {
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

function drawSea(x,y,w,h) {
  if (!surfHasFrame || reducedMotion.matches || surfVideo.readyState<2) return;
  context.drawImage(surfVideo,x,y+h*SURF.top/SOURCE.height,w,h*SURF.sourceHeight/SOURCE.height);
}

function draw() {
  if (!context||!beach||!sleep||!width||!height||!isSummer()||document.hidden) return;
  const rect=projection();
  const fit=Math.min(1,width*.92/(rect.width*SOURCE.subjectWidth),height*.82/(rect.height*SOURCE.subjectHeight));
  const maximum=rect.width*.003*fit,dx=clamp(dragX,-maximum,maximum),dy=clamp(dragY,-maximum*.5,maximum*.5);
  const breath=reducedMotion.matches?0:Math.sin(elapsed*1.1)*.002;
  const pivotX=rect.x+rect.width*SOURCE.contactX,pivotY=rect.y+rect.height*SOURCE.contactY;
  const contactX=width*.5,contactY=height*SOURCE.centreY+(SOURCE.contactY-SOURCE.centreY)*rect.height*fit;
  context.setTransform(ratio,0,0,ratio,0,0);context.clearRect(0,0,width,height);
  const beachX=clamp(rect.x+dx*.18,width-rect.width,0);
  const beachY=clamp(rect.y+dy*.18,height-rect.height,0);
  context.drawImage(beach,beachX,beachY,rect.width,rect.height);
  drawSea(beachX,beachY,rect.width,rect.height);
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
  else mount.dataset.pose=running?'opening':'closing';
  mount.dataset.motionTime=elapsed.toFixed(2);mount.dataset.subjectScale=fit.toFixed(3);
}

function stop() {
  cancelAnimationFrame(frameId);frameId=0;previous=lastPaint=0;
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
  const ms=previous?now-previous:0;
  const dt=Math.min(ms/1000,.05);
  previous=now;elapsed+=dt;
  const target=targetWakeProgress();
  if (canAnimateWake()&&wakeProgress!==target) {
    const duration=target===1?WAKE.openMs:WAKE.closeMs;
    const step=ms/duration;
    wakeProgress=target===1?Math.min(target,wakeProgress+step):Math.max(target,wakeProgress-step);
  }
  const easing=1-Math.exp(-dt*6);dragX+=(targetX-dragX)*easing;dragY+=(targetY-dragY)*easing;
  if (!lastPaint||now-lastPaint>=1000/30||lastWakeFrame!==wakeFrame()) { draw();lastPaint=now; }
  if (!reducedMotion.matches) frameId=requestAnimationFrame(frame);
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
  const candidate=document.createElement('canvas'),ctx=candidate.getContext('2d',{alpha:false});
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
  mount.dataset.ready='false';mount.dataset.presentation='blender-native-seal-wake';
  loading=Promise.all([image(ASSETS.beach,SOURCE.width,SOURCE.height),image(ASSETS.sleep,SOURCE.width,SOURCE.height)]).then(([background,character])=>{
    beach=background;sleep=character;createCanvas();resize();mount.dataset.ready='true';
    ensureAwake();ensureWakeAtlas();resume();
  }).catch(error=>{
    stop();beach=sleep=null;loading=null;mount.dataset.ready='false';
    console.warn('Summer layers unavailable; displaying the native scene poster.',error);
  });
}

if (forest&&mount) {
  document.addEventListener('season:change',()=>syncSeason());
  document.addEventListener('visibilitychange',()=>document.hidden?stop():syncSeason());
  document.addEventListener('study:state',event=>{
    const next=event.detail.status==='running',changed=next!==running;
    running=next;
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
  reducedMotion.addEventListener('change',()=>{stop();syncActivity();settleWake();syncSurf();dragX=dragY=0;draw();resume();});
  syncSeason();
}
