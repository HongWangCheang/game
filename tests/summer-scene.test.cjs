const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const projectScript = path.join(__dirname,'../dist/summer-scene.js');
const script = fs.readFileSync(fs.existsSync(projectScript) ? projectScript : path.join(__dirname,'summer-scene.js'),'utf8')
  .replaceAll('import.meta.url',JSON.stringify('http://localhost/summer-scene.js'));
const flush = () => new Promise(resolve=>setImmediate(resolve));

function fixture({status='idle',season='summer',reduced=false,night=false}={}) {
  const listeners=new Map(),mediaListeners=[],windowListeners=new Map(),raf=new Map(),requests=[],draws=[],warnings=[],videos=[];
  let now=1000,nextRaf=1,nextCanvas=1,rotations=0;
  const forest={dataset:{state:status,season}};
  const mount={dataset:{},clientWidth:720,clientHeight:480,children:[],prepend(node){this.children.unshift(node);},appendChild(node){this.children.push(node);}};
  const dimensions={beach:[1536,1024],sleep:[1536,1024],awake:[1536,1024],wake:[4608,2048]};
  const identify=url=>url.includes('summer-beach')?'beach':url.includes('seal-awake')?'awake':url.includes('seal-wake')?'wake':/seal-(?:roll|lids)/.test(url)?'legacy':'sleep';
  class MockImage {
    set src(url){this.kind=identify(url);this.url=url;this.done=false;requests.push(this);}
    get src(){return this.url;}
  }
  function makeVideo() {
    const events=new Map(), attempts=[];
    const video={
      kind:'surf',setAttribute(){},readyState:0,paused:true,playing:false,currentTime:0,pauseCount:0,attempts,
      duration:8,
      remove(){mount.children.splice(mount.children.indexOf(this),1);},
      removeAttribute(name){delete this[name];},
      addEventListener(name,handler){events.set(name,handler);},
      emit(name){events.get(name)?.();},
      play(){
        this.paused=false;
        return new Promise((resolve,reject)=>attempts.push({resolve,reject}));
      },
      pause(){
        this.paused=true;
        this.playing=false;
        this.pauseCount++;
        attempts.at(-1)?.reject(new Error('play interrupted by pause'));
      },
      load({fail=false,size=[1536,1024]}={}){
        if(!this.src){this.readyState=0;return;}
        if(fail){this.emit('error');return;}
        [this.videoWidth,this.videoHeight]=size;
        this.readyState=2;
        this.emit('loadedmetadata');
      },
      start(){
        assert.ok(this.readyState>=2);
        this.paused=false;
        this.playing=true;
        this.emit('playing');
        attempts.at(-1).resolve();
      },
      rejectPlay(){
        this.paused=true;
        attempts.at(-1).reject(new Error('autoplay blocked'));
      }
    };
    videos.push(video);
    return video;
  }
  function makeCanvas() {
    const canvas={id:nextCanvas++,width:1,height:1,events:new Map(),setAttribute(){},setPointerCapture(){},addEventListener(name,fn){this.events.set(name,fn);}};
    const ctx={globalAlpha:1,globalCompositeOperation:'source-over',stack:[],
      clearRect(){},setTransform(){},translate(x,y){this.origin=[x,y];},scale(x,y){this.currentScale=[x,y];},rotate(){rotations++;},
      save(){this.stack.push([this.globalAlpha,this.globalCompositeOperation]);},
      restore(){[this.globalAlpha,this.globalCompositeOperation]=this.stack.pop();},
      drawImage(image,...args){draws.push({canvas:canvas.id,asset:image.kind||`canvas-${image.id}`,args,origin:this.origin,scale:this.currentScale,alpha:this.globalAlpha,operation:this.globalCompositeOperation,time:image.currentTime});}
    };
    canvas.getContext=(_,options)=>{canvas.transparent=options.alpha;return ctx;};
    return canvas;
  }
  const media={matches:reduced,addEventListener(_name,fn){mediaListeners.push(fn);}};
  const document={hidden:false,documentElement:{dataset:{light:night?'night':'day'}},
    getElementById(id){if(id==='forest')return forest;if(id==='world-summer')return mount;throw new Error(`Unexpected UI access: ${id}`);},
    createElement(type){if(type==='video')return makeVideo();assert.equal(type,'canvas');return makeCanvas();},
    addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(fn);}
  };
  const window={devicePixelRatio:1.5,matchMedia:()=>media,addEventListener(name,fn){windowListeners.set(name,fn);}};
  const sandbox={document,window,Image:MockImage,URL,Promise,Math,Number,String,Boolean,Object,Error,
    console:{warn(...args){warnings.push(args);}},
    ResizeObserver:class{constructor(fn){this.fn=fn;}observe(){}},
    requestAnimationFrame(fn){const id=nextRaf++;raf.set(id,fn);return id;},cancelAnimationFrame(id){raf.delete(id);},
    localStorage:{getItem(){throw new Error('Scene must not read storage');},setItem(){throw new Error('Scene must not write storage');}}
  };
  vm.runInNewContext(script,sandbox,{filename:'summer-scene.js'});
  const emit=(name,detail)=>{for(const listener of listeners.get(name)||[])listener({detail});};
  const load=(kind,{fail=false,size}={})=>{
    const pending=requests.filter(image=>image.kind===kind&&!image.done);
    assert.ok(pending.length,`No pending ${kind} request`);
    for(const image of pending){image.done=true;if(fail)image.onerror(new Error('fixture load failure'));else{[image.naturalWidth,image.naturalHeight]=size||dimensions[kind];image.onload();}}
  };
  const step=(ms=25)=>{
    now+=ms;
    for(const video of videos){
      if(video.playing&&!video.paused) video.currentTime=(video.currentTime+ms/1000)%8;
    }
    const pending=[...raf.values()];
    raf.clear();
    for(const cb of pending)cb(now);
  };
  const advance=ms=>{for(let elapsed=0;elapsed<ms;elapsed+=25)step(25);};
  return {forest,mount,draws,requests,warnings,media,raf,load,advance,step,videos,
    setNight(enabled){document.documentElement.dataset.light=enabled?'night':'day';emit('scene:light');},
    cue(kind){emit('companion:cue',{season:'summer',kind});},
    setState(value){forest.dataset.state=value;emit('study:state',{status:value});},
    setSeason(value){forest.dataset.season=value;emit('season:change',{season:value});},
    setHidden(value){document.hidden=value;emit('visibilitychange');},
    setReduced(value){media.matches=value;for(const fn of mediaListeners)fn({matches:value});},
    resize(w,h){mount.clientWidth=w;mount.clientHeight=h;windowListeners.get('resize')?.();},
    rotations:()=>rotations
  };
}

async function baseReady(f) {
  f.load('beach');
  f.load('sleep');
  await flush();
  assert.equal(f.mount.dataset.ready,'true');
}

async function allReady(f) {
  await baseReady(f);
  f.load('awake');
  f.load('wake');
  await flush();
  assert.equal(f.mount.dataset.poseAssetStatus,'ready');
  assert.equal(f.mount.dataset.wakeAnimationStatus,'ready');
}

const tests=[];
const test=(name,run)=>tests.push([name,run]);

test('start and pause play full transparent wake frames at the same position',async()=>{
  const f=fixture();
  await allReady(f);
  f.advance(400);
  f.resize(720,480);
  const resting=f.draws.at(-1);
  assert.equal(resting.asset,'sleep');
  f.setState('running');
  assert.equal(f.mount.dataset.wakeFrame,'0');
  f.advance(375);
  assert.equal(f.mount.dataset.pose,'opening');
  const [background,sprite]=f.draws.filter(call=>call.canvas===1&&!call.asset.startsWith('canvas-')).slice(-2);
  assert.equal(background.asset,'beach');
  assert.equal(sprite.asset,'wake');
  const frameIndex=Number(f.mount.dataset.wakeFrame);
  assert.ok(frameIndex>=6&&frameIndex<23);
  assert.deepEqual(sprite.args.slice(0,4),[(frameIndex%6)*768,Math.floor(frameIndex/6)*512,768,512]);
  assert.deepEqual(sprite.args.slice(4),resting.args);
  assert.equal(sprite.alpha,1);
  assert.equal(sprite.operation,'source-over');
  f.advance(500);
  assert.equal(f.mount.dataset.pose,'awake');
  assert.equal(f.mount.dataset.wakeFrame,'23');
  assert.equal(f.draws.at(-1).asset,'awake');
  assert.deepEqual(f.draws.at(-1).args,resting.args);
  f.setState('paused');
  f.advance(175);
  assert.equal(f.mount.dataset.pose,'closing');
  f.advance(425);
  assert.equal(f.mount.dataset.pose,'sleeping');
  assert.equal(f.draws.at(-1).asset,'sleep');
  assert.deepEqual(f.requests.map(request=>request.kind),['beach','sleep','awake','wake']);
  assert.ok(f.draws.every(call=>call.asset!=='legacy'));
  assert.equal(f.rotations(),0);
});

test('rapid pause and resume reverse the wake animation from the current frame',async()=>{
  const f=fixture();
  await allReady(f);
  f.setState('running');
  f.advance(175);
  const initial=Number(f.mount.dataset.wakeFrame);
  assert.ok(initial>1&&initial<23);
  f.setState('paused');
  assert.equal(Number(f.mount.dataset.wakeFrame),initial);
  f.advance(25);
  const retreat=Number(f.mount.dataset.wakeFrame);
  assert.ok(retreat<initial&&retreat>0);
  f.setState('running');
  assert.equal(Number(f.mount.dataset.wakeFrame),retreat);
  f.advance(875);
  assert.equal(f.mount.dataset.pose,'awake');
});

test('the shore film plays only during visible summer study and freezes on pause',async()=>{
  const f=fixture();
  await allReady(f);
  f.advance(200);
  assert.equal(f.videos.length,0);
  assert.deepEqual(f.draws.slice(-2).map(call=>call.asset),['beach','sleep']);

  f.setState('running');
  const [video]=f.videos;
  assert.match(new URL(video.src).pathname,/summer-lagoon-surf\.mp4$/);
  assert.ok(video.muted&&video.defaultMuted&&video.loop&&video.playsInline);
  assert.equal(video.attempts.length,1);
  f.setState('running');
  assert.equal(video.attempts.length,1);
  f.advance(125);
  assert.ok(f.draws.every(call=>call.asset!=='surf'));
  video.load();
  video.start();
  f.advance(200);
  const [surf,canvas]=f.mount.children;
  assert.equal(surf,video);
  assert.equal(canvas.transparent,true);
  assert.equal(f.draws.at(-1).asset,'wake');
  assert.ok(video.currentTime>0);

  f.setState('paused');
  assert.equal(video.paused,true);
  const frozen=video.currentTime;
  f.advance(700);
  assert.equal(video.currentTime,frozen);
  assert.ok(f.draws.slice(-2).every(draw=>draw.asset==='sleep'));
  assert.equal(f.mount.children[0],video);
  assert.equal(f.mount.dataset.pose,'sleeping');
  f.setState('running');
  assert.equal(video.attempts.length,2);
  video.start();
  f.advance(200);
  assert.ok(video.currentTime>frozen);

  f.setHidden(true);
  assert.equal(video.paused,true);
  assert.equal(f.mount.dataset.surfStatus,'paused');
  const hiddenDrawCount=f.draws.length;
  f.advance(200);
  assert.equal(f.draws.length,hiddenDrawCount);
  f.setHidden(false);
  assert.equal(video.attempts.length,3);
  video.start();
  f.resize(0,0);
  assert.equal(video.paused,true);
  f.resize(720,480);
  assert.equal(video.attempts.length,4);
  video.start();
  f.setSeason('winter');
  assert.equal(video.paused,true);
  f.setSeason('summer');
  assert.equal(video.attempts.length,5);
  video.start();
  f.setReduced(true);
  assert.equal(video.paused,true);
  assert.equal(f.raf.size,0);
  assert.deepEqual(f.draws.slice(-2).map(call=>call.asset),['beach','awake']);
  f.setReduced(false);
  assert.equal(video.attempts.length,6);
  video.start();
  await flush();
  assert.equal(video.paused,false);
  assert.equal(f.videos.length,1);
});

test('switching light keeps the same seal, wake, camera, reminder and tide phase',async()=>{
  const f=fixture();
  await allReady(f);
  f.setState('running');
  const day=f.videos[0];
  day.load();day.start();await flush();
  f.advance(375);
  const before=f.draws.at(-1),time=day.currentTime;
  assert.equal(before.asset,'wake');
  f.setNight(true);
  assert.deepEqual(f.draws.at(-1),before);
  const moon=f.videos[1];
  assert.ok(day.paused && !day.src);
  assert.match(moon.src,/summer-lagoon-moon\.mp4$/);
  moon.load();moon.start();await flush();
  assert.equal(moon.currentTime,time);
  f.advance(600);
  assert.equal(f.mount.dataset.pose,'awake');
  f.cue('rest');
  f.advance(940);
  assert.equal(f.mount.dataset.pose,'sleeping');
  f.setNight(false);
  assert.equal(f.mount.dataset.pose,'sleeping');
  f.advance(1550);
  assert.equal(f.mount.dataset.pose,'awake');
  assert.equal(f.mount.children.length,2);
  assert.deepEqual(f.requests.map(r=>r.kind),['beach','sleep','awake','wake']);
});

test('night still, paused and reduced motion modes leave the sea decoder off',async()=>{
  const f=fixture({night:true});
  await allReady(f);
  f.advance(100);
  assert.equal(f.videos.length,0);
  assert.equal(f.draws.at(-1).asset,'sleep');
  f.setReduced(true);f.setState('running');
  assert.equal(f.draws.at(-1).asset,'awake');
  f.setNight(false);f.setNight(true);
  assert.equal(f.videos.length,0);
  assert.equal(f.raf.size,0);
  f.setReduced(false);
  assert.match(f.videos[0].src,/moon\.mp4$/);
  f.setState('paused');f.setNight(false);f.setNight(true);
  f.advance(725);
  assert.equal(f.videos.length,1);
  assert.equal(f.mount.dataset.pose,'sleeping');
});

test('obsolete video callbacks cannot replace the latest light after fast toggles',async()=>{
  const f=fixture({status:'running'});
  await allReady(f);
  f.setNight(true);f.setNight(false);f.setNight(true);
  const active=f.videos.at(-1);
  active.load();active.start();await flush();
  for(const old of f.videos.slice(0,-1)){
    old.emit('error');old.emit('playing');old.emit('loadedmetadata');
  }
  assert.equal(f.mount.dataset.surfStatus,'playing');
  assert.equal(f.mount.children.length,2);
  assert.equal(f.mount.children[0],active);
  active.emit('error');f.advance(75);
  assert.equal(f.mount.dataset.surfStatus,'fallback');
  assert.equal(f.draws.at(-1).asset,'awake');
  f.setNight(false);
  assert.match(f.videos.at(-1).src,/surf\.mp4/);
});

test('the native 8 second tide loops independently of the transparent character canvas',async()=>{
  for (const refresh of [60,120]) {
    const f=fixture({status:'running'});
    await allReady(f);
    const [video]=f.videos;
    video.load();
    video.start();
    await flush();
    f.step();
    video.currentTime=7.6;
    const start=f.draws.length;
    for(let i=0;i<refresh;i++)f.step(1000/refresh);
    const paints=f.draws.slice(start);
    assert.ok(paints.length>=29&&paints.length<=31);
    assert.ok(paints.every(call=>call.asset==='awake'));
    assert.equal(f.mount.children[0],video);
    assert.equal(f.mount.children.length,2);
    assert.ok(Math.abs(video.currentTime-.6)<.02);
    assert.ok(!video.paused&&video.loop);
    assert.equal(f.draws.at(-1).asset,'awake');
  }
});

test('pausing a pending first play leaves the original beach visible',async()=>{
  const f=fixture();
  await allReady(f);
  f.setState('running');
  const [video]=f.videos;
  f.setState('paused');
  video.load();
  // A queued playing event can arrive after the timer has paused.
  video.start();
  await flush();
  f.advance(200);
  assert.equal(video.paused,true);
  assert.ok(f.draws.every(call=>call.asset!=='surf'));

  f.setState('running');
  assert.equal(video.attempts.length,2);
  video.start();
  await flush();
  assert.equal(f.mount.children[0],video);
  assert.equal(f.mount.dataset.surfStatus,'playing');
  const afterStart=f.draws.length;
  f.advance(150);
  assert.ok(f.draws.slice(afterStart).every(call=>!['surf','beach'].includes(call.asset)));
  assert.equal(video.paused,false);
});

test('missing or incompatible shore media leaves the beach and seal available',async()=>{
  for(const options of [{fail:true},{size:[800,450]},{size:[1296,864]}]){
    const f=fixture({status:'running'});
    await allReady(f);
    const [video]=f.videos;
    video.load(options);
    await flush();
    f.advance(400);
    assert.equal(video.paused,true);
    assert.equal(f.mount.dataset.surfStatus,'fallback');
    assert.equal(f.mount.dataset.ready,'true');
    assert.deepEqual(f.draws.slice(-2).map(call=>call.asset),['beach','awake']);
  }
});

test('a blocked autoplay request can recover on a later study start',async()=>{
  const f=fixture({status:'running'});
  await allReady(f);
  const [video]=f.videos;
  video.load();
  video.rejectPlay();
  await flush();
  assert.equal(f.mount.dataset.surfStatus,'fallback');
  assert.deepEqual(f.draws.slice(-2).map(call=>call.asset),['beach','awake']);

  f.setState('paused');
  f.setState('running');
  assert.equal(video.attempts.length,2);
  video.start();
  await flush();
  assert.equal(f.mount.children[0],video);
  assert.equal(f.mount.dataset.surfStatus,'playing');
  const afterStart=f.draws.length;
  f.advance(150);
  assert.ok(f.draws.slice(afterStart).every(call=>!['surf','beach'].includes(call.asset)));
});

test('a reloaded running timer opens the eyes as soon as the still is ready',async()=>{
  const f=fixture({status:'running'});
  await allReady(f);
  assert.equal(f.mount.dataset.pose,'awake');
  assert.equal(f.draws.at(-1).asset,'awake');
  f.advance(300);
  assert.ok(f.draws.every(call=>call.asset!=='wake'));
});

test('a late awake still follows the latest timer state',async()=>{
  const f=fixture();
  await baseReady(f);
  f.setState('running');
  assert.equal(f.mount.dataset.pose,'sleeping');
  f.setState('paused');
  f.setState('running');
  f.load('awake');
  await flush();
  assert.equal(f.mount.dataset.pose,'awake');
  assert.equal(f.requests.filter(request=>request.kind==='awake').length,1);
});

test('pausing before the awake still loads leaves the eyes closed after loading',async()=>{
  const f=fixture({status:'running'});
  await baseReady(f);
  f.setState('paused');
  f.load('awake');
  await flush();
  assert.equal(f.mount.dataset.pose,'sleeping');
  assert.ok(f.draws.every(call=>call.asset!=='awake'));
});

test('a late wake atlas does not replay a transition that already settled',async()=>{
  const f=fixture();
  await baseReady(f);
  f.load('awake');
  await flush();
  f.setState('running');
  assert.equal(f.mount.dataset.pose,'awake');
  f.load('wake');
  await flush();
  f.advance(300);
  assert.ok(f.draws.every(call=>call.asset!=='wake'));
  f.setState('paused');
  f.advance(75);
  assert.equal(f.mount.dataset.pose,'closing');
});

test('hidden pages stop drawing and restore the latest wake state',async()=>{
  const f=fixture();
  await allReady(f);
  f.setState('running');
  f.setHidden(true);
  assert.equal(f.raf.size,0);
  const count=f.draws.length;
  f.setState('paused');
  f.advance(2000);
  assert.equal(f.draws.length,count);
  f.setHidden(false);
  assert.equal(f.mount.dataset.pose,'sleeping');
  assert.equal(f.draws.at(-1).asset,'sleep');
});

test('other seasons neither load summer assets nor render and returning shows the current resting pose',async()=>{
  const f=fixture({season:'spring'});
  f.setState('running');
  assert.equal(f.requests.length,0);
  f.setSeason('summer');
  await allReady(f);
  assert.equal(f.mount.dataset.pose,'awake');
  f.setSeason('winter');
  f.setState('paused');
  const count=f.draws.length;
  assert.equal(f.raf.size,0);
  f.advance(1500);
  assert.equal(f.draws.length,count);
  f.setSeason('summer');
  assert.equal(f.mount.dataset.pose,'sleeping');
});

test('reduced motion still switches stills without an animation loop',async()=>{
  const f=fixture({reduced:true});
  await allReady(f);
  assert.equal(f.raf.size,0);
  f.setState('running');
  assert.equal(f.mount.dataset.pose,'awake');
  f.setState('paused');
  assert.equal(f.mount.dataset.pose,'sleeping');
  assert.equal(f.raf.size,0);
});

test('a frame that sees reduced motion before the media event stops both the waves and the wake',async()=>{
  const f=fixture();
  await allReady(f);
  f.setState('running');
  const [video]=f.videos;
  video.load();video.start();
  f.advance(175);
  assert.equal(f.mount.dataset.pose,'opening');
  f.media.matches=true;
  f.step();
  assert.equal(video.paused,true);
  assert.equal(f.raf.size,0);
  assert.equal(f.mount.dataset.surfStatus,'paused');
  assert.equal(f.mount.dataset.pose,'awake');
  assert.deepEqual(f.draws.slice(-2).map(d=>d.asset),['beach','awake']);
  f.setReduced(false);
  assert.equal(video.attempts.length,2);
  assert.ok(f.raf.size>0);
});

test('changing reduced motion stops and resumes breathing without changing the active still',async()=>{
  const f=fixture();
  await allReady(f);
  f.setState('running');
  f.advance(75);
  assert.equal(f.mount.dataset.pose,'opening');
  f.setReduced(true);
  assert.equal(f.mount.dataset.pose,'awake');
  assert.equal(f.raf.size,0);
  f.setReduced(false);
  assert.equal(f.mount.dataset.pose,'awake');
  assert.ok(f.raf.size>0);
});

test('a failed awake still keeps the sleeping pose and retries on the next start',async()=>{
  const f=fixture();
  await baseReady(f);
  f.setState('running');
  f.load('awake',{fail:true});
  await flush();
  assert.equal(f.mount.dataset.pose,'sleeping');
  assert.equal(f.mount.dataset.poseAssetStatus,'failed');
  assert.equal(f.mount.dataset.ready,'true');
  const count=f.requests.length;
  f.setState('running');
  assert.equal(f.requests.length,count);
  f.setState('paused');
  f.setState('running');
  assert.equal(f.requests.length,count+1);
  f.load('awake');
  await flush();
  assert.equal(f.mount.dataset.pose,'awake');
});

test('a missing wake atlas still switches the endpoint stills',async()=>{
  const f=fixture();
  await baseReady(f);
  f.load('awake');
  f.load('wake',{fail:true});
  await flush();
  assert.equal(f.mount.dataset.poseAssetStatus,'ready');
  assert.equal(f.mount.dataset.wakeAnimationStatus,'failed');
  f.setState('running');
  assert.equal(f.mount.dataset.pose,'awake');
  f.setState('paused');
  assert.equal(f.mount.dataset.pose,'sleeping');
  assert.ok(f.draws.every(call=>call.asset!=='wake'));
});

test('base image failure keeps fallback and can recover on a later summer visit',async()=>{
  const f=fixture();
  f.load('beach',{fail:true});
  f.load('sleep');
  await flush();
  assert.equal(f.mount.dataset.ready,'false');
  assert.equal(f.raf.size,0);
  f.setSeason('autumn');
  f.setSeason('summer');
  await baseReady(f);
});

test('wide lagoon stays aligned and the foreground fits inside both edges at tablet widths',async()=>{
  const f=fixture({status:'running',reduced:true});
  await allReady(f);
  for (const [w,h] of [[789,514],[356,249],[364,485],[320,485]]) {
    f.resize(w,h);
    const [plate,pup]=f.draws.slice(-2);
    assert.deepEqual([plate.asset,pup.asset],['beach','awake']);
    const [x,y,width,height]=plate.args;
    assert.equal(width/height,1.5);
    const [anchorX,anchorY]=pup.origin;
    const [sx,sy]=pup.scale;
    const left=anchorX+sx*(pup.args[0]+width*198/1536);
    const right=anchorX+sx*(pup.args[0]+width*1216/1536);
    assert.ok(left>=0 && right<=w,'Both flippers must stay visible');
    assert.ok(anchorY<h && anchorY>h*.55);
    if(w/h>1.3) {
      assert.equal(sx,1);
      assert.ok(Math.abs(anchorX+pup.args[0]-x)<.001);
      assert.ok(Math.abs(anchorY+pup.args[1]-y)<.001);
    } else assert.ok(sx<1 && right-left>w*.88);
    assert.equal(sx,sy);
    assert.ok(x<=0 && y<=0 && x+width>=w && y+height>=h);
  }
});

test('narrow layouts fit the seal and paint one still over the beach',async()=>{
  const f=fixture();
  await allReady(f);
  f.resize(320,485);
  assert.ok(Number(f.mount.dataset.subjectScale)<1);
  f.setState('running');
  f.advance(900);
  const start=f.draws.length;
  f.advance(150);
  const awakeDraws=f.draws.slice(start).filter(call=>call.asset==='beach'||call.asset==='awake');
  assert.ok(awakeDraws.some(call=>call.asset==='awake'));
  assert.ok(awakeDraws.every((call,index)=>index%2===0
    ? call.asset==='beach'
    : call.asset==='awake'&&call.args.length===4&&call.operation==='source-over'&&call.alpha===1));
});

(async()=>{
  let failed=0;
  for(const [name,run] of tests){
    try{await run();console.log(`PASS ${name}`);}
    catch(error){failed++;console.error(`FAIL ${name}
${error.stack}`);}
  }
  if(failed)process.exitCode=1;
  else console.log(`${tests.length} summer scene behavior tests passed.`);
})();
