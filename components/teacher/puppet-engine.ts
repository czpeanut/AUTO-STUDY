// 沂彥動態立繪引擎（WebGL）：分層網格＋參數＋彈簧物理。變形的數學都在 lib/puppet.ts，圖層由 tools/puppet/build.py 產生。
// 對外 API 跟 yiyan-engine.js 一樣，Teacher.tsx 可以直接替換。
import {
  ARMS, armPoint, armTurn, armWeights, bodyPoint, clamp, curveY, eyeLids, hairSway, headDepth, headPoint, hemSway, jawDrop, lerp, mouthShape, REST, smooth, spring, tieSway,
  type ArmName, type ArmPose, type Eye, type HeadPart, type Params, type Pt, type Spring,
} from '@/lib/puppet'
import { Voice } from './voice'

type Rect = [number, number, number, number]
type Model = { atlas: [number, number]; layers: Record<string, { rect: Rect; at: [number, number] }>; eyes: { L: Eye; R: Eye } }
type Mesh = { n: number; x: Float32Array; y: Float32Array; uv: Float32Array; a: Float32Array; b: Float32Array; idx: number[] }

/** 畫面範圍（原圖像素），跟舊引擎同一個構圖 */
const VIEW = { x: 170, y: -90, w: 1120, h: 1340 }
const F = 8   // 每個頂點：x y u v 模式 顏色 rgb a → 見 VS

const VS = `attribute vec4 a_p;attribute vec4 a_c;attribute float a_m;varying vec2 v_uv;varying vec4 v_c;varying float v_m;
void main(){v_uv=a_p.zw;v_c=a_c;v_m=a_m;gl_Position=vec4((a_p.x-${VIEW.x}.0)/${VIEW.w}.0*2.0-1.0,1.0-(a_p.y+${-VIEW.y}.0)/${VIEW.h}.0*2.0,0.0,1.0);}`
// 模式 0 貼圖、1 單色、2 眼球（uv＝離虹膜中心幾像素，c.r＝上眼皮陰影）、3 口腔（uv＝左右位置、離上唇幾像素，c.r＝開口高度）、4 腮紅
const FS = `precision highp float;varying vec2 v_uv;varying vec4 v_c;varying float v_m;uniform sampler2D u_t;
void main(){
 vec4 o;
 if(v_m<0.5){o=texture2D(u_t,v_uv,-.7);o.rgb*=v_c.rgb;o*=v_c.a;}
 else if(v_m<1.5){o=vec4(v_c.rgb*v_c.a,v_c.a);}
 else if(v_m<2.5){
  vec3 k=mix(vec3(.99,.985,.98),vec3(.78,.76,.80),v_c.r*.75);
  float d=length(v_uv);
  vec3 iris=mix(vec3(.13,.11,.12),vec3(.44,.40,.41),smoothstep(-6.,8.,v_uv.y));
  iris=mix(iris,vec3(.55,.50,.50),.55*(1.-smoothstep(1.5,3.6,length(v_uv-vec2(3.6,4.4)))));
  iris=mix(vec3(.09,.075,.085),iris,smoothstep(3.4,4.4,d));
  iris=mix(iris,vec3(.12,.09,.10),smoothstep(7.2,8.4,d));
  iris*=1.-.35*v_c.r;
  k=mix(iris,k,smoothstep(8.7,9.5,d));
  k=mix(k,vec3(1.),1.-smoothstep(1.7,2.5,length(v_uv-vec2(-4.,-3.6))));
  o=vec4(k,1.);
 }else if(v_m<3.5){
  vec3 k=mix(vec3(.30,.09,.10),vec3(.46,.15,.15),clamp(v_uv.y/16.,0.,1.));
  float hgt=v_c.r*24.;
  float tongue=1.-smoothstep(.85,1.,length(vec2(v_uv.x/.62,(v_uv.y-hgt)/7.5)));
  k=mix(k,vec3(.83,.42,.40),tongue*smoothstep(7.,12.,hgt));
  float teeth=(1.-smoothstep(3.6,4.4,v_uv.y+v_uv.x*v_uv.x*2.))*(1.-smoothstep(.72,.86,abs(v_uv.x)));
  k=mix(k,vec3(.97,.95,.93),teeth*smoothstep(4.,10.,hgt));
  o=vec4(k,1.);
 }else{float g=1.-smoothstep(.15,1.,length(v_uv));o=vec4(v_c.rgb,1.)*g*v_c.a;}
 gl_FragColor=o;}`

type Look = { L: ArmName; R: ArmName; pitch: number; roll: number; breath: number; open?: number; joy?: number; brow: number; furrow: number; smile: number; gape?: number; blush?: number }
const EMO: Record<string, Look> = {
  smile: { L: 'armL_down', R: 'armR_belly', pitch: 0, roll: 0, breath: 3.8, brow: 0, furrow: 0, smile: 0.8 },
  explain: { L: 'armL_down', R: 'armR_palm', pitch: 0, roll: 0.02, breath: 3.4, brow: 0.15, furrow: 0, smile: 0.4 },
  happy: { L: 'armL_thumb', R: 'armR_down', pitch: -0.05, roll: -0.03, breath: 2.8, joy: 1, brow: 0.5, furrow: 0, smile: 1, gape: 0.42 },
  surprised: { L: 'armL_out', R: 'armR_front', pitch: -0.07, roll: 0, breath: 2.4, open: 1.12, brow: 1, furrow: 0, smile: -0.2, gape: 0.4 },
  think: { L: 'armL_chin', R: 'armR_down', pitch: 0.05, roll: 0.055, breath: 4.2, open: 0.96, brow: -0.1, furrow: 0.8, smile: -0.35 },
  shy: { L: 'armL_down', R: 'armR_tie', pitch: 0.08, roll: -0.05, breath: 3.1, open: 0.9, brow: 0.3, furrow: -0.3, smile: 0.5, blush: 1 },
  sad: { L: 'armL_down', R: 'armR_down', pitch: 0.11, roll: 0.035, breath: 5, open: 0.76, brow: 0.2, furrow: -1, smile: -1.7 },
}
/** 長時間講解時輪流換的手勢 */
const TALK: [ArmName, ArmName][] = [['armL_down', 'armR_palm'], ['armL_out', 'armR_front'], ['armL_down', 'armR_front'], ['armL_down', 'armR_belly']]
const SWAP = 0.42
const LASH = [0.17, 0.07, 0.07] as const, LINE = [0.36, 0.13, 0.12] as const

type ArmState = { cur: ArmName; prev: ArmName | null; t: number; s: Spring; e: Spring; w: Spring }
const sp = (x = 0): Spring => ({ x, v: 0 })

export async function createPuppet(canvas: HTMLCanvasElement, base = '/teacher/live') {
  const model = (await (await fetch(`${base}/model.json`)).json()) as Model
  const img = new Image()
  img.src = `${base}/atlas.webp`
  await img.decode()
  const gl0 = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true })
  if (!gl0) throw new Error('WebGL 無法使用')
  const gl: WebGLRenderingContext = gl0

  // ── GL ──
  const prog = gl.createProgram()!
  for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const s = gl.createShader(t)!
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    gl.attachShader(prog, s)
  }
  gl.linkProgram(prog); gl.useProgram(prog)
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const vb = gl.createBuffer(), ib = gl.createBuffer(), STRIDE = F + 1
  const vert = new Float32Array(24000 * STRIDE), ind = new Uint16Array(140000)
  let nv = 0, ni = 0
  gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, vert.byteLength, gl.DYNAMIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ind.byteLength, gl.DYNAMIC_DRAW)
  for (const [name, size, off] of [['a_p', 4, 0], ['a_c', 4, 4], ['a_m', 1, 8]] as const) {
    const l = gl.getAttribLocation(prog, name)
    gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, off * 4)
  }
  const put = (p: Pt, u: number, v: number, mode: number, r = 1, g = 1, b = 1, a = 1) => { vert.set([p[0], p[1], u, v, r, g, b, a, mode], nv * STRIDE); return nv++ }

  // ── 網格 ──
  const meshes: Record<string, Mesh> = {}
  for (const [name, { rect, at }] of Object.entries(model.layers)) {
    const step = /^(brow|lip)/.test(name) ? 8 : /^(face|hair|ear)/.test(name) ? 11 : /^arm/.test(name) ? 10 : 24
    const nx = Math.max(2, Math.ceil(rect[2] / step)), ny = Math.max(2, Math.ceil(rect[3] / step)), n = (nx + 1) * (ny + 1)
    const m: Mesh = { n, x: new Float32Array(n), y: new Float32Array(n), uv: new Float32Array(n * 2), a: new Float32Array(n), b: new Float32Array(n), idx: [] }
    let k = 0
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, k++) {
      const x = (m.x[k] = rect[0] + (rect[2] * i) / nx), y = (m.y[k] = rect[1] + (rect[3] * j) / ny)
      m.uv[k * 2] = (at[0] + (rect[2] * i) / nx) / model.atlas[0]; m.uv[k * 2 + 1] = (at[1] + (rect[3] * j) / ny) / model.atlas[1]
      if (name in ARMS) [m.a[k], m.b[k]] = armWeights(x, y, ARMS[name as ArmName])
      if (i < nx && j < ny) { const c = k + nx + 1; m.idx.push(k, k + 1, c, k + 1, c + 1, c) }
    }
    meshes[name] = m
  }

  // ── 狀態 ──
  const P: Params = { ...REST, hair: [0, 0, 0] }
  const S = {
    t: 0, emo: 'smile', since: 0,
    yaw: sp(), pitch: sp(), roll: sp(), bodyYaw: sp(), bodyRoll: sp(), hop: sp(),
    hair: [sp(), sp(), sp()], tie: sp(), hem: sp(),
    brow: sp(), furrow: sp(), gx: sp(), gy: sp(), smile: sp(0.8), open: sp(1), joy: 0, joyUntil: 0, blush: 0, nod: 0,
    blinkAt: 1.6, blink: -1, twice: false,
    look: { x: 0, y: 0, next: 1.2 }, glance: { on: false, next: 3 },
    mouth: { o: sp(), w: sp() }, talking: false, text: '', t0: 0, dur: 1, lastLv: 0, beat: 0,
    talkNext: 0, talkIdx: 0, phase: 0, ph: Math.random() * 10,
  }
  const arm = (cur: ArmName): ArmState => ({ cur, prev: null, t: 1, s: sp(), e: sp(), w: sp() })
  const arms = { L: arm('armL_down'), R: arm('armR_belly') }
  const voice = new Voice()
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

  function setArm(a: ArmState, to: ArmName) {
    if (a.cur === to) return
    a.prev = a.cur; a.cur = to; a.t = 0
  }
  function setEmotion(name: string) {
    const key = EMO[name] ? name : 'smile', e = EMO[key]
    const same = S.emo === key
    S.emo = key; S.since = S.t
    // 連續講解時手勢由 TALK 接手，不要每一句都彈回同一個姿勢
    if (!(same && key === 'explain')) { setArm(arms.L, e.L); setArm(arms.R, e.R); S.talkNext = S.t + 4.5 + Math.random() * 2 }
    if (same) return
    if (key === 'happy') { S.hop.v += 190; S.joyUntil = S.t + 1.6 }
    if (key === 'surprised') { S.hop.v += 130; S.pitch.v -= 1.4 }
    if (key === 'shy' || key === 'sad') S.pitch.v += 0.8
    if (key === 'explain') S.glance = { on: true, next: S.t + 1.1 }
    // 換表情時順便眨一下，看起來比較自然
    if (S.blink < 0 && key !== 'surprised') S.blinkAt = Math.min(S.blinkAt, S.t + 0.05)
  }

  function step(dt: number) {
    const t = (S.t += dt), e = EMO[S.emo], calm = reduce ? 0.25 : 1, n = (f: number, k: number) => Math.sin(t * f + k + S.ph)
    // 嘴與說話節奏
    let lv = 0, wide = 0
    if (S.talking) {
      const r = voice.read()
      if (r) { lv = r.level; wide = r.wide } else {
        const cs = Array.from(S.text), f = clamp((t - S.t0) / Math.max(0.4, S.dur), 0, 0.999) * cs.length, i = Math.floor(f), ch = cs[i] ?? '，', c = ch.codePointAt(0) ?? 0
        if (!/[，、：；。！？!?…\s]/.test(ch)) { lv = Math.sin(Math.PI * (f - i)) * (0.5 + ((c * 7 + i * 11) % 5) * 0.1); wide = ((c * 13) % 7) / 3 - 1 }
      }
    }
    if (lv - S.lastLv > 0.24 && t - S.beat > 0.42) {     // 重音：點頭、手跟著落下
      S.beat = t; S.nod = 1
      S.pitch.v += 0.34 * calm; S.brow.v += 1.6
      for (const a of [arms.L, arms.R]) { a.e.v += (Math.random() - 0.35) * 0.9 * calm; a.w.v += (Math.random() - 0.4) * 1.5 * calm }
    }
    S.lastLv = lerp(S.lastLv, lv, 1 - Math.exp(-dt * 18))
    const gape = !S.talking && e.gape && t - S.since < 1.7 ? e.gape : 0   // 沒說話時，剛換表情的一兩秒張著嘴
    spring(S.mouth.o, Math.max(lv, gape), S.talking ? 900 : 260, S.talking ? 46 : 30, dt); spring(S.mouth.w, S.talking ? wide : S.emo === 'happy' ? 1 : S.emo === 'surprised' ? -0.8 : 0, 260, 26, dt)
    spring(S.smile, e.smile * (S.talking ? 0.6 : 1), 90, 17, dt)

    // 視線：平常看學生，講解時不時看一眼黑板
    if (t > S.glance.next) {
      const on: boolean = !S.glance.on && (S.emo === 'explain' || S.emo === 'think') && S.talking
      S.glance = { on, next: t + (on ? 0.9 + Math.random() * 0.8 : 2.8 + Math.random() * 3) }
      if (S.blink < 0 && Math.random() < 0.5) S.blinkAt = t
    }
    const board = S.glance.on ? BOARD : 0
    if (t > S.look.next) S.look = { x: (Math.random() - 0.5) * 1.5, y: (Math.random() - 0.5) * 0.9, next: t + 0.7 + Math.random() * 2.2 }
    const thinkUp = S.emo === 'think' ? 1 : 0, down = S.emo === 'shy' || S.emo === 'sad' ? 1 : 0
    spring(S.gx, clamp(S.look.x + board * 5.4 - thinkUp * 3 - down * 2.4, -6, 6), 420, 38, dt)
    spring(S.gy, clamp(S.look.y - thinkUp * 2.6 + down * 2.4, -3.4, 3.2), 420, 38, dt)

    // 頭與身體：慢慢飄的雜訊＋表情＋視線，身體慢半拍跟上
    const yaw = (n(0.43, 0) * 0.055 + n(0.91, 1) * 0.022) * calm + board * 0.2 - thinkUp * 0.1 - down * 0.07
    const pitch = e.pitch + (n(0.37, 2) * 0.022 + (S.talking ? n(2.1, 3) * 0.014 : 0)) * calm
    const roll = e.roll + (n(0.31, 4) * 0.018 + n(0.77, 5) * 0.007) * calm + board * 0.02
    const pvY = S.yaw.x, pvR = S.roll.x, pvB = S.bodyRoll.x + S.bodyYaw.x * 0.05, pvH = S.hop.x
    spring(S.yaw, yaw, 38, 9.5, dt); spring(S.pitch, pitch, 60, 11, dt); spring(S.roll, roll, 34, 9, dt)
    spring(S.bodyYaw, S.yaw.x * 2.2 + n(0.29, 6) * 0.16 * calm, 16, 6.4, dt)
    spring(S.bodyRoll, -S.roll.x * 0.12 + n(0.24, 7) * 0.006 * calm, 18, 6.6, dt)
    spring(S.hop, 0, 120, 13, dt)
    S.phase += dt / e.breath
    P.breath = (0.5 - 0.5 * Math.cos(S.phase * Math.PI * 2)) * (reduce ? 0.5 : 1)

    // 擺盪：被頭、身體的速度往反方向帶，再慢慢停下來
    const vel = 1 / Math.max(dt, 1e-3), vh = ((S.yaw.x - pvY) * 95 + (S.roll.x - pvR) * 230) * vel, vb = (S.bodyRoll.x + S.bodyYaw.x * 0.05 - pvB) * 520 * vel, vv = (S.hop.x - pvH) * vel
    const wind = (n(0.9, 1) + n(1.7, 2) * 0.5) * 0.9 * calm
    S.hair.forEach((h, i) => { h.v -= vh * dt * [7.5, 9, 7.5][i]; h.v += vv * dt * [1.2, 0.5, -1.2][i]; spring(h, wind * [1.1, 0.8, 1][i] + S.roll.x * 26, [95, 74, 88][i], [6.2, 5.4, 5.8][i], dt); h.x = clamp(h.x, -11, 11) })
    S.tie.v -= vb * dt * 8; spring(S.tie, wind * 0.6 - S.bodyRoll.x * 60, 52, 4.6, dt)
    S.hem.v -= vb * dt * 9; spring(S.hem, wind * 0.9, 40, 5, dt)
    P.yaw = clamp(S.yaw.x, -0.32, 0.32); P.pitch = clamp(S.pitch.x, -0.2, 0.22); P.roll = S.roll.x
    P.bodyYaw = clamp(S.bodyYaw.x, -0.9, 0.9); P.bodyRoll = S.bodyRoll.x; P.hop = Math.max(-5, S.hop.x)
    P.hair = [S.hair[0].x, S.hair[1].x, S.hair[2].x]; P.tie = clamp(S.tie.x, -8, 8); P.hem = clamp(S.hem.x, -9, 9)
    P.jaw = clamp(S.mouth.o.x, 0, 1)

    // 表情
    spring(S.brow, e.brow + S.nod * 0.25, 130, 16, dt); spring(S.furrow, e.furrow, 90, 17, dt)
    S.nod *= Math.exp(-dt * 6)
    spring(S.open, e.open ?? 1, 160, 22, dt)
    S.joy = lerp(S.joy, t < S.joyUntil ? 1 : 0, 1 - Math.exp(-dt * 14))
    S.blush = lerp(S.blush, e.blush ?? 0, 1 - Math.exp(-dt * 4))
    if (S.blink < 0 && t >= S.blinkAt && t > S.joyUntil) S.blink = 0
    if (S.blink >= 0) {
      S.blink += dt
      if (S.blink > 0.26) { S.blink = -1; S.twice = !S.twice && Math.random() < 0.18; S.blinkAt = t + (S.twice ? 0.12 : 2 + Math.random() * 3.6) }
    }

    // 手勢
    if (S.talking && S.emo === 'explain' && t > S.talkNext) {
      S.talkIdx = (S.talkIdx + 1 + Math.floor(Math.random() * (TALK.length - 1))) % TALK.length
      setArm(arms.L, TALK[S.talkIdx][0]); setArm(arms.R, TALK[S.talkIdx][1])
      S.talkNext = t + 5 + Math.random() * 4
    }
    for (const [side, a] of Object.entries(arms) as ['L' | 'R', ArmState][]) {
      const k = side === 'L' ? 1 : -1
      a.t = Math.min(1, a.t + dt / SWAP)
      if (a.t >= 1) a.prev = null
      const idle = a.cur.endsWith('_down') ? 0.35 : 1
      spring(a.s, (n(0.52, k) * 0.012 + P.breath * 0.008 * k) * calm, 40, 8, dt)
      spring(a.e, (n(0.83, k * 2) * 0.03 + (S.talking ? n(1.9, k) * 0.03 : 0)) * idle * calm, 46, 7, dt)
      spring(a.w, (n(1.1, k * 3) * 0.05 + (S.talking ? n(2.6, k * 2) * 0.05 : 0)) * idle * calm, 60, 7, dt)
    }
  }

  // ── 畫 ──
  function layer(name: string, at: (x: number, y: number, k: number, m: Mesh) => Pt, alpha = 1) {
    const m = meshes[name], b = nv
    for (let k = 0; k < m.n; k++) put(at(m.x[k], m.y[k], k, m), m.uv[k * 2], m.uv[k * 2 + 1], 0, 1, 1, 1, alpha)
    for (const i of m.idx) ind[ni++] = b + i
  }
  const body = (p: Pt) => bodyPoint(p[0], p[1], P)
  const head = (part: HeadPart, x: number, y: number, ox = 0, oy = 0) => body(headPoint(x + ox, y + oy, headDepth(part, x, y), P))
  /** 兩條曲線之間的帶狀面 */
  function band(n: number, f: (t: number) => { a: Pt; b: Pt }, mode: number, c: (t: number, end: 0 | 1, p: Pt) => [number, number, number, number, number, number]) {
    const s = nv
    for (let i = 0; i <= n; i++) {
      const t = i / n, q = f(t)
      for (const [end, p] of [[0, q.a], [1, q.b]] as const) { const v = c(t, end, p); put(head('feature', p[0], p[1]), v[0], v[1], mode, v[2], v[3], v[4], v[5]) }
      if (i) { const k = s + i * 2; ind.set([k - 2, k - 1, k, k - 1, k + 1, k], ni); ni += 6 }
    }
  }
  /** 有粗細變化的線 */
  const stroke = (n: number, f: (t: number) => Pt, w: (t: number) => number, col: readonly [number, number, number], alpha = 1) =>
    band(n, t => { const [x, y] = f(t), h = w(t) / 2; return { a: [x, y - h], b: [x, y + h] } }, 1, () => [0, 0, col[0], col[1], col[2], alpha])

  function drawArm(a: ArmState) {
    const one = (name: ArmName, turn: number, alpha: number) => {
      const g = ARMS[name], q: ArmPose = { s: a.s.x + turn * 0.08, e: a.e.x + turn, w: a.w.x + turn * 0.25 }
      layer(name, (x, y, k, m) => body(armPoint(x, y, g, q, [m.a[k], m.b[k]])), alpha)
    }
    if (!a.prev) { one(a.cur, 0, 1); return }
    // 舊手勢加速甩到半路、新手勢從同一個角度接手再減速，交疊只有兩三格
    const d = clamp(armTurn(a.prev, a.cur), -1.8, 1.8), u = a.t, out = clamp(u / 0.5, 0, 1) ** 2, inn = (1 - clamp((u - 0.44) / 0.56, 0, 1)) ** 3
    if (u < 0.54) one(a.prev, d * 0.5 * out, 1)
    if (u > 0.44) one(a.cur, -d * 0.5 * inn, smooth(0.44, 0.53, u))
  }

  function drawEye(eye: Eye, side: number) {
    const x0 = eye.top[0][0], x1 = eye.top[eye.top.length - 1][0]
    const bl = S.blink < 0 ? 1 : S.blink < 0.075 ? 1 - smooth(0, 0.075, S.blink) : smooth(0.11, 0.26, S.blink)
    const open = Math.min(clamp(S.open.x, 0, 1.2), 1.2) * bl * (1 - S.joy), lids = (x: number) => eyeLids(eye, x, open, S.joy), X = (t: number) => lerp(x0, x1, t)
    const e0 = eye.edge[0][0], e1 = eye.edge[eye.edge.length - 1][0], E = (t: number) => lerp(e0, e1, t)
    if (open > 0.03) band(18, t => { const x = E(t), l = lids(x); return { a: [x, l.edge - 0.6], b: [x, l.low] } }, 2,
      (_t, end, p) => [p[0] - eye.iris[0] - S.gx.x, p[1] - eye.iris[1] - S.gy.x, end ? 0 : 1, 0, 0, 1])
    // 下眼線、雙眼皮、睫毛
    stroke(16, t => [E(t), lids(E(t)).low + 0.4], t => 1.1 * Math.sin(Math.PI * clamp(t, 0.04, 0.96)) + 0.3, LINE, 0.5)
    stroke(16, t => { const x = X(t); return [x, lerp(curveY(eye.top, x) - 3.6 * Math.sin(Math.PI * t) - 0.4, lids(x).top - 3.4 * Math.sin(Math.PI * t) - 0.4, 0.35)] }, t => 1.3 * Math.sin(Math.PI * t) + 0.1, LINE, 0.55 * (1 - S.joy))
    band(24, t => { const x = X(t), l = lids(x); return { a: [x, l.top], b: [x, Math.max(l.edge, l.top + 1.5 * Math.sin(Math.PI * clamp(t, 0.06, 0.94)))] } }, 1, () => [0, 0, LASH[0], LASH[1], LASH[2], 1])
    // 眼尾往外的小睫毛
    const wing = side < 0 ? x0 : x1, wy = lids(wing).top
    stroke(4, t => [wing + side * t * 3.2 - side * 1.6, wy - t * 1 + 0.4], t => 2 * (1 - t), LASH)
  }

  function drawMouth() {
    const m = { open: clamp(S.mouth.o.x * 0.95, 0, 1), wide: clamp(S.mouth.w.x, -1, 1), smile: S.smile.x }, at = (t: number) => mouthShape(m, t * 2 - 1)
    const hgt = at(0.5).low - at(0.5).top
    if (hgt > 0.7) band(28, t => { const q = at(t); return { a: [q.x, q.top], b: [q.x, q.low] } }, 3, (t, end, p) => [t * 2 - 1, end ? p[1] - at(t).top : 0, hgt / 24, 0, 0, 1])
    if (hgt > 0.7) stroke(28, t => [at(t).x, at(t).low], t => 0.7 + 1 * Math.sin(Math.PI * t), LINE, 0.8 * smooth(0.7, 3, hgt))
    stroke(30, t => [at(t).x, at(t).top], t => (1.5 + 1.1 * Math.abs(t * 2 - 1) ** 6) * Math.min(1, 0.2 + 12 * Math.min(t, 1 - t)), LINE)
  }

  function draw() {
    nv = ni = 0
    layer('hairBack', (x, y) => head('back', x, y))
    layer('neck', (x, y) => { const w = 1 - smooth(352, 424, y); return body(headPoint(x, y, headDepth('ear', x, y), P, w * 0.85)) })
    layer('pants', (x, y) => body([x, y]))
    layer('jacket', (x, y) => body([x + hemSway(x, y, P.hem), y]))
    layer('tie', (x, y) => body([x + tieSway(y, P.tie), y]))
    drawArm(arms.R); drawArm(arms.L)
    layer('earL', (x, y) => head('ear', x, y)); layer('earR', (x, y) => head('ear', x, y))
    layer('face', (x, y) => head('face', x, y, 0, jawDrop(y, P.jaw)))
    if (S.blush > 0.01) for (const [cx, k] of [[672, -1], [783, 1]]) {
      const s = nv
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(head('feature', cx + u * 25, 297 + v * 13 + k * u * 1.5), u, v, 4, 0.93, 0.36, 0.36, 0.42 * S.blush)
      ind.set([s, s + 1, s + 2, s, s + 2, s + 3], ni); ni += 6
    }
    layer('lipLow', (x, y) => head('feature', x, y, 0, clamp(S.mouth.o.x, 0, 1) * 15))
    drawMouth()
    drawEye(model.eyes.L, -1); drawEye(model.eyes.R, 1)
    for (const [name, k] of [['browL', -1], ['browR', 1]] as const) {
      const lid = (1 - clamp(S.open.x, 0, 1)) * 2
      layer(name, (x, y) => {
        const inner = clamp(1 - Math.abs(x - 728) / 74, 0, 1) * 1.9 - 0.65     // 眉頭為正、眉尾為負
        return head('feature', x, y, -k * Math.max(0, S.furrow.x) * 2.2, -S.brow.x * 4.2 + S.furrow.x * 4.4 * inner + lid)
      })
    }
    layer('hairFront', (x, y) => { const [dx, dy] = hairSway(x, y, P.hair); return head('hair', x, y, dx, dy) })

    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vert.subarray(0, nv * STRIDE))
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, ind.subarray(0, ni))
    gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_SHORT, 0)
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), r = canvas.getBoundingClientRect()
    const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr))
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    gl.viewport(0, 0, canvas.width, canvas.height)
  }

  let raf = 0, last = performance.now(), manual = false
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (!manual && dt > 0) { step(dt); draw() }
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  raf = requestAnimationFrame(loop)

  return {
    setEmotion,
    decode: (b64: string, mime: string, rate: number) => voice.decode(b64, mime, rate),
    async say(text: string, buffer: AudioBuffer | null, onStart?: (sec: number) => void) {
      S.text = text; S.t0 = S.t; S.dur = Math.max(1, Array.from(text).length * 0.2); S.talking = true
      try {
        if (buffer) await voice.play(buffer, d => { S.t0 = S.t; S.dur = d; onStart?.(d) })
        else { onStart?.(S.dur); await new Promise(r => setTimeout(r, S.dur * 1000)) }
      } finally { S.talking = false }
    },
    unlock: () => voice.ensure(),
    mouth: () => ({ vis: S.mouth.o.x < 0.06 ? 'closed' : 'open', level: S.mouth.o.x, speaking: S.talking, bands: null }),
    stop: () => { voice.stop(); S.talking = false },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); voice.close() },
    /** 測試用：停掉自動播放，自己一步一步推進並畫一格 */
    debug: { state: S, params: P, arms, tick(dt: number, n = 1) { manual = true; for (let i = 0; i < n; i++) step(dt); draw() }, draw() { manual = true; draw() } },
  }
}
/** 黑板在沂彥的右手邊還是左手邊（畫面右＝1） */
const BOARD = 1
