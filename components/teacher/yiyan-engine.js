// 虛擬老師「沂彥」2.5D 動畫引擎：移植自使用者提供的 suit_dialogue（src/index.template.html），程式盡量保持原樣。
// 原本是單頁 HTML（全域變數＋內嵌素材），這裡包成工廠函式：素材從 /teacher/ 讀，背景、對話框、AI 串接都拿掉，
// 只留角色（WebGL 網格變形、7 種情緒、眨眼、嘴型）與語音頻段分析。對外 API 見檔尾 return。
/* eslint-disable */
// @ts-nocheck

const POSES = ['smile', 'explain', 'cheer', 'surprised', 'think', 'shy']
const EYES = ['closed', 'half', 'joy']
const BROWS = ['neutral', 'raised', 'furrowed']
const MOUTHS = ['closed', 'open', 'round', 'small', 'smile_open', 'sad', 'PP']

export async function createYiyan(canvas, base = '/teacher') {
  const RIG = await (await fetch(`${base}/rig.json`)).json()
  const u = n => `${base}/${n}.webp`
  const ASSETS = {
    rig: RIG,
    poses: Object.fromEntries(POSES.map(p => [p, { tex: u(p) }])),
    shared: {
      eyes: Object.fromEntries(EYES.map(e => [e, u(`eyes_${e}`)])),
      brows: Object.fromEntries(BROWS.map(b => [b, u(`brow_${b}`)])),
      mouth: { ...Object.fromEntries(MOUTHS.map(m => [m, u(`mouth_${m}`)])), FF: u('mouth_PP') },
      blush: u('blush'),
    },
  }
  let dead = false, raf = 0

const clamp = (v,a,b)=>v<a?a:v>b?b:v;
const lerp = (a,b,t)=>a+(b-a)*t;
function sstep(a,b,v){ let t=clamp((v-a)/(b-a),0,1); return t*t*(3-2*t); }
function gauss(x,y,cx,cy,sx,sy){ const u=(x-cx)/sx,w=(y-cy)/sy; return Math.exp(-0.5*(u*u+w*w)); }

const VIEW={x0:85,y0:-45,w:560,h:670};

const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:true});
const Engine={ready:false,poses:{},shared:{eyes:{},brows:{},mouth:{},meshes:{}},cur:'smile',prev:null,fade:1,t:0};

const VS=`attribute vec2 a_pos;attribute vec2 a_uv;varying vec2 v_uv;
void main(){v_uv=a_uv;gl_Position=vec4((a_pos.x-(${VIEW.x0}.0))/${VIEW.w}.0*2.0-1.0,1.0-(a_pos.y-(${VIEW.y0}.0))/${VIEW.h}.0*2.0,0.0,1.0);}`;
const FS=`precision mediump float;varying vec2 v_uv;uniform sampler2D u_tex;uniform float u_alpha;uniform vec3 u_gain;
void main(){vec4 c=texture2D(u_tex,v_uv);gl_FragColor=vec4(c.rgb*u_gain,c.a)*u_alpha;}`;
let prog,loc={};
function initGL(){
  const mk=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  prog=gl.createProgram();gl.attachShader(prog,mk(gl.VERTEX_SHADER,VS));gl.attachShader(prog,mk(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  loc={pos:gl.getAttribLocation(prog,'a_pos'),uv:gl.getAttribLocation(prog,'a_uv'),tex:gl.getUniformLocation(prog,'u_tex'),alpha:gl.getUniformLocation(prog,'u_alpha'),gain:gl.getUniformLocation(prog,'u_gain')};
  gl.enableVertexAttribArray(loc.pos);gl.enableVertexAttribArray(loc.uv);
  gl.enable(gl.BLEND);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
}
function makeTexture(src){
  const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);return tex;
}
function loadImage(url){ return new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error('圖片載入失敗'));im.src=url;}); }

const NW=8; // wH, depth, rx, ry, lift, chest, shoulder, bangs
function weightsAt(x,y){
  const H=RIG.head;
  const wH=sstep(H.shoulderY,H.chinY-6,y);
  const d=Math.min(1,Math.hypot((x-H.face[0])/H.faceR[0],(y-H.face[1])/H.faceR[1]));
  const depth=Math.cos(d*Math.PI/2);
  const lift=sstep(680,250,y);
  const chest=gauss(x,y,366,310,115,85);
  const shoulder=gauss(x,y,265,245,80,55)+gauss(x,y,467,245,80,55);
  const bangs=gauss(x,y,366,105,65,30);
  return [wH,depth,x-H.pivot[0],y-H.pivot[1],lift,chest,shoulder,bangs];
}
function makeMesh(x0,y0,w,h,nx,ny){
  const n=(nx+1)*(ny+1), base=new Float32Array(n*2), uv=new Float32Array(n*2), W=new Float32Array(n*NW);
  let k=0;
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const u=i/nx,v=j/ny,x=x0+u*w,y=y0+v*h;
    base[k*2]=x;base[k*2+1]=y; uv[k*2]=u; uv[k*2+1]=v;
    W.set(weightsAt(x,y),k*NW);k++;
  }
  const idx=new Uint16Array(nx*ny*6);let q=0;
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;idx[q++]=a;idx[q++]=b;idx[q++]=c;idx[q++]=b;idx[q++]=d;idx[q++]=c;}
  const m={n,base,W,out:new Float32Array(n*2),count:idx.length,vb:gl.createBuffer(),ub:gl.createBuffer(),ib:gl.createBuffer()};
  gl.bindBuffer(gl.ARRAY_BUFFER,m.ub);gl.bufferData(gl.ARRAY_BUFFER,uv,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,m.vb);gl.bufferData(gl.ARRAY_BUFFER,m.out,gl.DYNAMIC_DRAW);
  return m;
}

const P={yaw:0,pitch:0,roll:0,breath:0,sway:0,h1:0,scale:1,dy:0,sx:1,sy:1,gazeX:0,gazeY:0,browY:0,jaw:0};
function applyDeform(m,t,ox=0,oy=0,mScaleY=1,mCenterY=0){
  const b=m.base,W=m.W,o=m.out,cr=Math.cos(P.roll),sr=Math.sin(P.roll),py=RIG.H;
  for(let k=0;k<m.n;k++){
    const rawY=b[k*2+1], syF=(mScaleY!==1&&mCenterY)?lerp(mScaleY,1,sstep(4,10,Math.abs(rawY-mCenterY))):1;
    const x=b[k*2], y=mCenterY?mCenterY+(rawY-mCenterY)*syF:rawY, w=k*NW;
    const wH=W[w],depth=W[w+1],rx=W[w+2],ry=W[w+3],lift=W[w+4],chest=W[w+5],sh=W[w+6],bangs=W[w+7];
    const up=clamp((940-y)/940,0,1);
    let dx=P.sway*10*up*up + ox, dy=oy;
    dy+=-P.breath*2.1*lift - P.breath*1.2*sh;
    dx+=(x-366)/120*P.breath*1.1*chest;
    // 頭部：旋轉 + 偽 3D 轉頭視差
    dx+=wH*((rx*cr-ry*sr)-rx + P.yaw*(2.4+7.8*depth));
    dy+=wH*((rx*sr+ry*cr)-ry + P.pitch*(1.8+5.6*depth));
    // 說話下巴微動（張嘴時下巴與下唇區自然下沉 0~1.8px）
    dy+=P.jaw*1.8*gauss(x,y,365,178,28,15);
    // 瀏海微幅晃動
    dx+=bangs*(P.h1*0.25+Math.sin(t*1.6)*0.4);
    // 微仰視電影透視修正（肩膀與胸口略為開闊、頭頂略收斂）
    const lowAngle=sstep(130,620,y)*0.022;
    dx+=(x-366)*lowAngle;
    // 全身縮放與彈跳
    let fx=x+dx, fy=y+dy;
    fx=366+(fx-366)*P.scale*P.sx; fy=py+(fy-py)*P.scale*P.sy+P.dy;
    o[k*2]=fx;o[k*2+1]=fy;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,m.vb);gl.bufferSubData(gl.ARRAY_BUFFER,0,o);
}
function drawMesh(m,tex,alpha,gain){
  gl.bindBuffer(gl.ARRAY_BUFFER,m.vb);gl.vertexAttribPointer(loc.pos,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,m.ub);gl.vertexAttribPointer(loc.uv,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.ib);
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1f(loc.alpha,alpha);
  const g=gain||1;gl.uniform3f(loc.gain,g,g,g);
  gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0);
}

async function initEngine(){
  initGL();
  for(const name of Object.keys(ASSETS.poses)){
    const a=ASSETS.poses[name];
    Engine.poses[name]={name,tex:makeTexture(await loadImage(a.tex)),mesh:makeMesh(0,0,RIG.W,RIG.H,40,54)};
  }
  const sh=ASSETS.shared;
  for(const k in sh.eyes) Engine.shared.eyes[k]=makeTexture(await loadImage(sh.eyes[k]));
  for(const k in sh.brows) Engine.shared.brows[k]=makeTexture(await loadImage(sh.brows[k]));
  for(const k in sh.mouth) Engine.shared.mouth[k]=makeTexture(await loadImage(sh.mouth[k]));
  Engine.shared.blush=makeTexture(await loadImage(sh.blush));
  const mkRectMesh=(r,nx,ny)=>makeMesh(r[0],r[1],r[2],r[3],nx,ny);
  Engine.shared.meshes={
    brows:mkRectMesh(RIG.browsRect,8,2),
    eyes:mkRectMesh(RIG.eyesRect,10,3),
    irisL:mkRectMesh(RIG.irisLRect,4,4),
    irisR:mkRectMesh(RIG.irisRRect,4,4),
    blush:mkRectMesh(RIG.blushRect,8,2),
    mouth:mkRectMesh(RIG.mouthRect,6,4)
  };
  resize();Engine.ready=true;
}
function resize(){
  const dpr=Math.min(window.devicePixelRatio||1,2), r=canvas.getBoundingClientRect();
  const w=Math.max(2,Math.round(r.width*dpr)),h=Math.max(2,Math.round(r.height*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  gl.viewport(0,0,canvas.width,canvas.height);
}

/* ---------- 狀態：情緒、眨眼、眼珠微動、重音挑眉、Viseme 口型 ---------- */
const EMO={
  smile:{pose:'smile',pitch:-0.18,roll:0,breath:3.8},
  happy:{pose:'cheer',pitch:-0.32,roll:0,breath:2.7,hop:1,joy:true},
  surprised:{pose:'surprised',pitch:-0.42,roll:0,breath:2.4,jolt:true,brows:'raised'},
  explain:{pose:'explain',pitch:-0.10,roll:0.024,breath:3.4,lean:true},
  think:{pose:'think',pitch:0.12,roll:-0.026,breath:4.2,brows:'furrowed'},
  shy:{pose:'shy',pitch:0.22,roll:-0.036,breath:3.1,blush:true},
  sad:{pose:'smile',pitch:0.38,roll:0.025,breath:5.0,eyes:'half',mouth:'sad',brows:'furrowed'}
};
const S={emo:'smile',blush:0,eyeHold:null,mouthHold:null,browHold:null,
  yaw:{x:0,v:0},pitch:{x:0,v:0},roll:{x:0,v:0},h1:{x:0,v:0},dy:{x:0,v:0},sq:{x:0,v:0},zoom:{x:1,v:0},
  gazeX:{x:0,v:0},gazeY:{x:0,v:0},sac:{x:0,y:0,next:1.5},browBoost:0,prevLv:0,
  ptr:{x:0,y:0,t:-1e9},breathPhase:0,blink:{next:2,seq:null,t0:0},joyUntil:0,
  mouth:{level:0,vis:'none',prevVis:'none',blend:1,hold:0,speaking:false,text:'',t0:0,dur:1.5,jaw:0},hops:[]};
function spring(s,target,k,c,dt){ const a=-k*(s.x-target)-c*s.v; s.v+=a*dt; s.x+=s.v*dt; }
function setEmotion(name,opts){
  const e=EMO[name]||EMO.smile; if(!EMO[name]) name='smile';
  const changed=S.emo!==name; S.emo=name;
  if(e.pose!==Engine.cur){ Engine.prev=Engine.cur; Engine.cur=e.pose; Engine.fade=0; }
  S.eyeHold=e.eyes||null; S.mouthHold=e.mouth||null; S.browHold=e.brows||null;
  if(changed||(opts&&opts.force)){
    const now=Engine.t;
    if(e.hop){ S.hops=[now]; }
    if(e.jolt){ S.dy.v-=75; S.sq.v+=0.7; S.zoom.v+=0.4; }
    if(e.lean){ S.zoom.v+=0.22; S.dy.v-=20; }
    if(e.joy){ S.joyUntil=now+0.9; }
    if(name==='shy'||name==='sad'){ S.dy.v+=16; }
    S.h1.v+=(Math.random()<.5?-1:1)*18;
  }
}
const BLINK_SEQ=[['half',0.042],['closed',0.072],['half',0.052]];
function triggerBlink(t){ if(!S.blink.seq){ S.blink.seq=BLINK_SEQ; S.blink.t0=t; } }
function eyeState(t){
  if(S.eyeHold&&!S.blink.seq) return S.eyeHold;
  if(t<S.joyUntil) return 'joy';
  const b=S.blink;
  if(!b.seq&&t>=b.next){ b.seq=BLINK_SEQ; b.t0=t; b.double=Math.random()<0.16; }
  if(b.seq){
    let e=t-b.t0;
    for(const [k,d] of b.seq){ if(e<d) return k; e-=d; }
    b.seq=null;
    b.next=b.double?(b.double=false,t+0.12):(t+2.2+Math.random()*3.6);
  }
  return S.eyeHold||'open';
}
const JAW_OPEN={none:0,closed:0,PP:0,FF:0.15,sad:0,small:0.35,round:0.50,open:0.95,smile_open:0.90};
const PAUSE_RE=/[，、：；。！？!?…\s]/;
function synthVisemeAt(m){
  const chars=Array.from(m.text||'');
  if(!chars.length) return {lv:0.35,isRound:false};
  const elapsed=Math.max(0,Engine.t-m.t0);
  const progress=clamp(elapsed/Math.max(0.4,m.dur),0,0.999);
  const fIdx=progress*chars.length;
  const idx=Math.floor(fIdx);
  const ch=chars[idx];
  if(PAUSE_RE.test(ch)) return {lv:0,isRound:false};
  // 連續平滑的音節波峰曲線（0 → 峰值 → 0），消除突兀跳動
  const sub=fIdx-idx;
  const env=Math.sin(Math.PI*sub); // 0..1..0
  const code=ch.codePointAt(0)||0;
  // 依字元決定本音節最大張口程度（介於 0.42 ~ 0.88 之間，避免忽大忽小）
  const amp=0.45+((code*7+idx*11)%5)*0.10;
  const isRound=((code+idx)%7===0);
  return {lv:env*amp, isRound};
}
function mouthState(dt){
  const m=S.mouth; let lv=0, bands=null, isRound=false;
  if(m.speaking){
    if(Voice.analyser){
      bands=Voice.bands(); lv=bands.total;
      isRound=(bands.low>bands.mid*1.18&&lv>0.25&&lv<0.60);
    }else{
      const sv=synthVisemeAt(m); lv=sv.lv; isRound=sv.isRound;
    }
  }
  if(lv-S.prevLv>0.26 || lv>0.72) S.browBoost=Math.min(1,S.browBoost+0.32);
  S.prevLv=lv;
  S.browBoost=lerp(S.browBoost,0,1-Math.exp(-dt*5.5));
  // 平滑阻尼追蹤音量/包絡，確保張合有漸進感
  m.level=lerp(m.level,lv,1-Math.exp(-dt*(lv>m.level?22:16)));
  S.talkPitch=m.level;

  let targetVis='closed';
  if(!m.speaking&&m.level<0.03){
    targetVis=S.mouthHold||'none';
  }else if(m.level<0.12){
    targetVis='closed';
  }else if(m.level<0.48){
    targetVis=isRound?'round':'small';
  }else{
    targetVis='open';
  }

  if(targetVis!==m.vis&&Engine.t-m.hold>=0.04){
    m.prevVis=m.vis; m.vis=targetVis; m.hold=Engine.t;
  }
  const targetJaw=JAW_OPEN[m.vis]||0;
  m.jaw=lerp(m.jaw,targetJaw,1-Math.exp(-dt*20));
  P.jaw=m.jaw;
  return m.vis;
}


let lastT=performance.now();
function frame(now){
  if(dead) return; raf=requestAnimationFrame(frame);
  const dt=Math.min(0.05,(now-lastT)/1000); lastT=now;
  if(!Engine.ready) return;
  const t=Engine.t+=dt, e=EMO[S.emo];
  S.breathPhase+=dt/e.breath; P.breath=0.5-0.5*Math.cos(S.breathPhase*Math.PI*2);
  // 自然沉穩的呼吸與微幅節奏（取消追隨游標的臉部變形）
  let ty=Math.sin(t*0.35)*0.16+Math.sin(t*0.79+1)*0.07;
  let tp=e.pitch+Math.sin(t*0.27+2)*0.08+(S.talkPitch||0)*0.24*Math.sin(t*6.8);
  const tr=e.roll+ty*0.015+Math.sin(t*0.42)*0.005;
  const pv=S.yaw.x;
  spring(S.yaw,ty,46,11,dt); spring(S.pitch,tp,46,11,dt); spring(S.roll,tr,40,10,dt);
  const headVel=(S.yaw.x-pv)/Math.max(dt,1e-3);
  P.sway=Math.sin(t*0.58)*0.10+S.yaw.x*0.06;
  S.h1.v+=-headVel*6*dt*60*0.016; spring(S.h1,0,58,6.5,dt);

  while(S.hops.length&&t>=S.hops[0]){ S.hops.shift(); S.dy.v-=90; S.sq.v+=0.55; }
  spring(S.dy,0,150,13,dt); spring(S.sq,0,170,14,dt); spring(S.zoom,e.lean?1.022:1,60,12,dt);
  P.yaw=S.yaw.x;P.pitch=S.pitch.x;P.roll=S.roll.x;P.h1=clamp(S.h1.x,-7,7);
  P.dy=Math.min(S.dy.x,4);P.scale=S.zoom.x;P.sy=1+S.sq.x*0.01;P.sx=1-S.sq.x*0.007;
  P.browY=0;
  S.blush=lerp(S.blush,e.blush?1:0,1-Math.exp(-dt*5));
  Engine.fade=Math.min(1,Engine.fade+dt/0.22);

  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const cur=Engine.poses[Engine.cur], sh=Engine.shared, M=sh.meshes;
  if(Engine.prev&&Engine.fade<1){ const pp=Engine.poses[Engine.prev]; applyDeform(pp.mesh,t); drawMesh(pp.mesh,pp.tex,1); }
  applyDeform(cur.mesh,t); drawMesh(cur.mesh,cur.tex,Engine.prev?Engine.fade:1);

  if(Engine.fade>=1){
    const es=eyeState(t), ms=mouthState(dt);
    // 眉毛層（僅在特定情緒或極輕微重音時疊加，避免誇張跳動）
    if(S.browHold&&sh.brows[S.browHold]){ applyDeform(M.brows,t); drawMesh(M.brows,sh.brows[S.browHold],1); }
    else if(S.browBoost>0.42){ applyDeform(M.brows,t); drawMesh(M.brows,sh.brows.raised,clamp((S.browBoost-0.42)*0.75,0,0.42)); }

    // 眼睛層（保留原圖自然銳利眼神，僅於眨眼/笑眼/半閉眼時切換貼片，徹底避免眼珠穿幫）
    if(es!=='open'&&sh.eyes[es]){
      applyDeform(M.eyes,t); drawMesh(M.eyes,sh.eyes[es],1);
    }

    // 嘴巴層（依說話音量連續漸進縮放內唇，保持外圈皮膚鎖定與嘴角寬度一致）
    if(ms!=='none'&&sh.mouth[ms]){
      const lv=S.mouth.level, mcy=RIG.mouthRect[1]+RIG.mouthRect[3]*0.5;
      let msy=1;
      if(ms==='small'||ms==='round') msy=lerp(0.84,1.18,clamp((lv-0.12)/0.36,0,1));
      else if(ms==='open') msy=lerp(0.85,1.06,clamp((lv-0.48)/0.45,0,1));
      applyDeform(M.mouth,t,0,0,msy,mcy);
      drawMesh(M.mouth,sh.mouth[ms],1);
    }
    // 腮紅層
    if(S.blush>0.01){ applyDeform(M.blush,t); drawMesh(M.blush,sh.blush,S.blush); }
  }else{ mouthState(dt); }
}


const Voice={ctx:null,analyser:null,src:null,bins:null,
  ensure(){ if(!this.ctx){ const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return null; this.ctx=new AC(); }
    if(this.ctx.state==='suspended') this.ctx.resume().catch(()=>{}); return this.ctx; },
  pcmToBuffer(b64,rate){ const bin=atob(b64),len=bin.length>>1,buf=this.ensure().createBuffer(1,len,rate),ch=buf.getChannelData(0);
    for(let i=0;i<len;i++){ let v=bin.charCodeAt(i*2)|(bin.charCodeAt(i*2+1)<<8); if(v>=32768)v-=65536; ch[i]=v/32768; } return buf; },
  play(buffer,onStart){ return new Promise(res=>{ const ctx=this.ensure(); if(!ctx){ res(); return; }
    const an=ctx.createAnalyser(); an.fftSize=512; an.smoothingTimeConstant=0.45; this.peak=0; this.floor=null;
    const src=ctx.createBufferSource(); src.buffer=buffer; src.connect(an); an.connect(ctx.destination);
    this.analyser=an; this.src=src; this.bins=new Uint8Array(an.frequencyBinCount);
    src.onended=()=>{ if(this.src===src){ this.src=null; this.analyser=null; } res(); };
    src.start(); onStart&&onStart(buffer.duration); }); },
  bands(){
    if(!this.analyser) return {total:0,low:0,mid:0,high:0};
    this.analyser.getByteFrequencyData(this.bins);
    const sr=this.ctx.sampleRate||24000, binHz=sr/512;
    let low=0,nl=0,mid=0,nm=0,high=0,nh=0;
    for(let i=1;i<this.bins.length;i++){
      const hz=i*binHz, v=this.bins[i]/255;
      if(hz>=180&&hz<700){ low+=v; nl++; }
      else if(hz>=700&&hz<2200){ mid+=v; nm++; }
      else if(hz>=2200&&hz<5200){ high+=v; nh++; }
    }
    low=nl?low/nl:0; mid=nm?mid/nm:0; high=nh?high/nh:0;
    // 【AUTO-STUDY 修改】原本固定增益 ×2.1，Gemini TTS 音量大、壓縮重，會一直頂到 1 → 嘴巴整段張開。
    // 改成自動增益：追蹤最近的高點（慢慢衰減）與低點（慢慢上升），用相對位置決定開合，每個音節都有開有合。
    const raw=low*0.35+mid*0.5+high*0.15;
    this.peak=Math.max(raw,(this.peak||0.05)*0.993);
    this.floor=Math.min(raw,(this.floor==null?raw:this.floor)+0.006);
    const span=Math.max(0.06,this.peak-this.floor);
    // 次方曲線拉開對比：只有音節的峰值才大張嘴，其餘是小張嘴或閉嘴
    const total=raw<0.015?0:Math.pow(clamp((raw-this.floor)/span,0,1),1.7);
    return {total,low,mid,high};
  },
  stop(){ try{ this.src&&this.src.stop(); }catch(e){} this.src=null; this.analyser=null; if(window.speechSynthesis) speechSynthesis.cancel(); }
};

  raf = requestAnimationFrame(frame)
  await initEngine()
  setEmotion('smile')
  const ro = new ResizeObserver(() => { if (Engine.ready) resize() })
  ro.observe(canvas)

  return {
    /** 情緒：smile／happy／surprised／explain／think／shy／sad */
    setEmotion: name => setEmotion(name, { force: true }),
    /** 解碼 TTS 音訊：audio/wav 等交給瀏覽器解；audio/L16（裸 PCM、16-bit LE）照原程式轉 */
    async decode(b64, mime, rate) {
      if (/wav|mpeg|mp3|ogg/i.test(mime || '')) {
        const bin = atob(b64), bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        return Voice.ensure().decodeAudioData(bytes.buffer)
      }
      return Voice.pcmToBuffer(b64, rate || 24000)
    },
    /** 唸一句：有音訊就依音量動嘴，沒有就依字數模擬；onStart(秒數) 在開始播放時呼叫 */
    async say(text, buffer, onStart) {
      S.mouth.text = text; S.mouth.t0 = Engine.t; S.mouth.dur = Math.max(1.0, Array.from(text).length * 0.2)
      S.mouth.speaking = true
      try {
        if (buffer) await Voice.play(buffer, d => { S.mouth.t0 = Engine.t; S.mouth.dur = d; onStart && onStart(d) })
        else { onStart && onStart(S.mouth.dur); await new Promise(r => setTimeout(r, S.mouth.dur * 1000)) }
      } finally { S.mouth.speaking = false }
    },
    /** 使用者點擊後先呼叫，解鎖瀏覽器音訊 */
    unlock: () => Voice.ensure(),
    /** 除錯：目前嘴型與音量（測試用） */
    mouth: () => ({ vis: S.mouth.vis, level: S.mouth.level, speaking: S.mouth.speaking, bands: Voice.analyser ? Voice.bands() : null }),
    stop: () => { Voice.stop(); S.mouth.speaking = false },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); Voice.stop(); try { Voice.ctx && Voice.ctx.close() } catch (e) {} },
  }
}
