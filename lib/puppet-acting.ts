// 沂彥的演技（純資料＋純函式）：每種情緒是一串「小動作」，第一個一定先演，之後輪流，不會停在一個定格。
// 數字是目標值，實際動作由 puppet-engine 的彈簧帶過去。單位：角度＝弧度，手的位移＝原圖像素，其餘約 −1–1。
import type { ArmName } from './puppet'

export type Face = {
  gx: number; gy: number                 // 視線（右、下為正）
  browL: number; browR: number           // 眉毛高低（可以一高一低）
  furrow: number                         // 正＝皺眉、負＝八字眉
  open: number; squint: number; joy: number   // 眼睛張開、下眼皮上推、笑瞇
  smile: number; side: number; purse: number; gape: number; wide: number   // 嘴角、歪向哪邊、抿小、張開、寬窄
  blush: number
}
export type Body = { yaw: number; pitch: number; roll: number; turn: number; lean: number; shift: number; shrug: number }
export type Hands = { lx: number; ly: number; lw: number; rx: number; ry: number; rw: number }
export type Act = Face & Body & Hands
export type Move = 'nod' | 'shake' | 'rub' | 'tap' | 'pump' | 'chop' | 'open' | 'sigh'
export type Beat = { t: [number, number]; L?: ArmName; R?: ArmName; move?: Move; a: Partial<Act> }
export type Role = { breath: number; base: Partial<Act>; beats: Beat[] }

export const NEUTRAL: Act = {
  gx: 0, gy: 0, browL: 0, browR: 0, furrow: 0, open: 1, squint: 0, joy: 0, smile: 0.6, side: 0, purse: 0, gape: 0, wide: 0, blush: 0,
  yaw: 0, pitch: 0, roll: 0, turn: 0, lean: 0, shift: 0, shrug: 0, lx: 0, ly: 0, lw: 0, rx: 0, ry: 0, rw: 0,
}

/** 手摸到下巴需要的位移（armL_chin 原畫的手停在領帶前） */
const CHIN = { lx: 6, ly: -88 }

/** 講解：每 2–4 秒換一種手勢；黑板在畫面右邊 */
const EXPLAIN: Beat[] = [
  { t: [2.2, 3], L: 'armL_down', R: 'armR_palm', move: 'open', a: { yaw: 0.19, turn: 0.35, roll: 0.03, gx: 6, browL: 0.5, browR: 0.6, rx: 6, ry: -14 } },
  { t: [2.4, 3.4], L: 'armL_out', R: 'armR_front', move: 'chop', a: { yaw: -0.04, pitch: 0.03, lean: 0.8, roll: -0.05, browL: 0.35, browR: 0.35, smile: 0.7 } },
  { t: [2, 3], L: 'armL_down', R: 'armR_front', move: 'chop', a: { yaw: 0.07, lean: 0.5, roll: 0.06, furrow: 0.25, squint: 0.25, ry: -44, rx: -6 } },
  { t: [1.8, 2.6], L: 'armL_down', R: 'armR_palm', a: { yaw: -0.09, roll: -0.08, turn: -0.2, browL: 0.7, browR: 0.9, smile: 0.9, ry: 14, rx: -20 } },
  { t: [1.8, 2.4], L: 'armL_out', R: 'armR_palm', move: 'open', a: { shrug: 0.8, roll: 0.09, browL: 0.9, browR: 0.9, open: 1.1, smile: 0.7, ly: -36 } },
  { t: [2, 2.8], L: 'armL_out', R: 'armR_belly', move: 'nod', a: { yaw: -0.12, shift: -0.7, turn: -0.4, lean: 0.4, browL: 0.3, browR: 0.5, smile: 0.9, ly: -20 } },
]
export const TALK = EXPLAIN

export const ROLES: Record<string, Role> = {
  smile: {
    breath: 3.6, base: { smile: 0.95 },
    beats: [
      { t: [2.4, 3.6], L: 'armL_down', R: 'armR_belly', a: { roll: -0.03 } },
      { t: [2, 3], L: 'armL_down', R: 'armR_belly', move: 'nod', a: { roll: 0.09, yaw: -0.07, browL: 0.7, browR: 0.8, smile: 1.25, squint: 0.35, shift: 0.5 } },
      { t: [1.8, 2.8], L: 'armL_down', R: 'armR_belly', a: { yaw: 0.2, gx: 6, turn: 0.4, browR: 0.4, shift: -0.6 } },
      { t: [2.6, 3.4], L: 'armL_down', R: 'armR_tie', move: 'rub', a: { pitch: -0.05, yaw: 0.06, gy: 2, squint: 0.2, smile: 0.7, shrug: 0.2 } },
      { t: [2.4, 3.2], L: 'armL_down', R: 'armR_down', a: { shift: 0.9, roll: 0.05, yaw: -0.12, lean: 0.3, smile: 1.1 } },
    ],
  },
  explain: { breath: 3.2, base: { smile: 0.5 }, beats: EXPLAIN },
  happy: {
    breath: 2.6, base: { smile: 1.3, squint: 0.35, browL: 0.6, browR: 0.6 },
    beats: [
      { t: [1.7, 2], L: 'armL_thumb', R: 'armR_down', move: 'pump', a: { joy: 1, gape: 0.5, wide: 1, pitch: -0.07, roll: -0.09, browL: 1, browR: 1, lean: 0.5 } },
      { t: [2, 2.8], L: 'armL_thumb', R: 'armR_belly', move: 'nod', a: { yaw: -0.1, roll: 0.1, gape: 0.36, wide: 1, shift: 0.5, browR: 0.9 } },
      { t: [1.8, 2.6], L: 'armL_out', R: 'armR_front', move: 'open', a: { joy: 1, gape: 0.4, wide: 1, shrug: 0.5, roll: -0.06, yaw: 0.08 } },
      { t: [2.4, 3.2], L: 'armL_thumb', R: 'armR_down', a: { yaw: 0.05, roll: -0.08, lean: 0.4, smile: 1.4 } },
    ],
  },
  surprised: {
    breath: 2.2, base: { open: 1.22, browL: 1.4, browR: 1.4, smile: 0 },
    beats: [
      { t: [1.5, 1.8], L: 'armL_out', R: 'armR_front', move: 'open', a: { gape: 0.62, wide: -0.9, pitch: -0.12, lean: -1, shrug: 1, ly: -46, ry: -40 } },
      { t: [1.6, 2.2], L: 'armL_out', R: 'armR_palm', a: { gape: 0.3, wide: -0.6, yaw: 0.2, gx: 7, lean: 0.7, turn: 0.4, open: 1.15 } },
      { t: [2.4, 3.4], L: 'armL_down', R: 'armR_front', move: 'nod', a: { open: 1.08, browL: 0.8, browR: 1, smile: 0.9, gape: 0.3, wide: 0.6, roll: 0.08, lean: 0.4 } },
    ],
  },
  think: {
    breath: 4, base: { smile: -0.2, furrow: 0.5 },
    beats: [
      // 摸下巴、往上看
      { t: [2.8, 3.8], L: 'armL_chin', R: 'armR_belly', move: 'rub', a: { ...CHIN, yaw: -0.17, pitch: -0.07, roll: 0.12, gx: -6, gy: -5, browL: 0.5, browR: 1.2, furrow: 0.3, side: 0.8, purse: 0.6, turn: -0.3 } },
      // 低頭、瞇眼，盯著題目想
      { t: [2.6, 3.6], L: 'armL_chin', R: 'armR_belly', move: 'tap', a: { ...CHIN, yaw: 0.1, pitch: 0.13, roll: 0.03, gx: 2, gy: 4.5, furrow: 1.3, browL: -0.6, browR: -0.5, squint: 0.55, purse: 0.8, smile: -0.8, lean: 0.4 } },
      // 換邊看黑板
      { t: [2.4, 3.4], L: 'armL_chin', R: 'armR_belly', move: 'rub', a: { ...CHIN, yaw: 0.2, pitch: -0.05, roll: -0.1, gx: 7, gy: -3.5, browL: 1.1, browR: 0.2, side: -0.8, purse: 0.6, turn: 0.4, shift: -0.5 } },
      // 閉眼想一下
      { t: [1.5, 2.1], L: 'armL_chin', R: 'armR_belly', move: 'tap', a: { ...CHIN, pitch: 0.09, roll: 0.13, yaw: -0.05, open: 0.02, furrow: 1.1, browR: -0.3, browL: -0.3, purse: 0.9, smile: -0.5 } },
      // 有點眉目：抬頭看學生、點頭
      { t: [1.7, 2.3], L: 'armL_out', R: 'armR_belly', move: 'nod', a: { yaw: -0.03, open: 1.14, browL: 1, browR: 1, furrow: -0.1, smile: 0.9, gape: 0.28, wide: 0.5, lean: 0.5, ly: -40 } },
    ],
  },
  shy: {
    breath: 3, base: { blush: 1, furrow: -0.6, smile: 1 },
    beats: [
      { t: [2.2, 3], L: 'armL_down', R: 'armR_tie', move: 'rub', a: { yaw: -0.2, pitch: 0.12, roll: -0.1, gx: -6, gy: 4, open: 0.86, side: -0.5, purse: 0.3, shrug: 0.5, turn: -0.4 } },
      { t: [1.4, 2], L: 'armL_down', R: 'armR_tie', a: { yaw: -0.13, pitch: 0.09, roll: -0.08, gx: 6, gy: -1, browL: 0.8, browR: 0.8, shrug: 0.4 } },
      { t: [1.8, 2.4], L: 'armL_down', R: 'armR_tie', move: 'rub', a: { joy: 1, yaw: 0.1, pitch: 0.06, roll: 0.12, gape: 0.36, wide: 0.8, smile: 1.3, shrug: 0.7 } },
    ],
  },
  sad: {
    breath: 4.4, base: { furrow: -1.3, browL: 0.5, browR: 0.5, smile: -1.6 },
    beats: [
      { t: [2.2, 2.8], L: 'armL_down', R: 'armR_down', move: 'sigh', a: { pitch: 0.16, yaw: -0.08, roll: 0.08, gx: -2, gy: 5, open: 0.8, shrug: -0.9, lean: -0.3 } },
      { t: [2, 2.6], L: 'armL_down', R: 'armR_belly', move: 'shake', a: { pitch: 0.1, open: 0.7, gy: 3, shrug: -0.6, purse: 0.4 } },
      // 抬頭鼓勵：沒關係，再來一次
      { t: [2.6, 3.4], L: 'armL_out', R: 'armR_belly', move: 'nod', a: { pitch: 0.02, roll: -0.09, yaw: 0.05, smile: 0.7, furrow: -0.9, lean: 0.6, shrug: 0, ly: -14 } },
    ],
  },
}

/** 小動作的即時位移：t＝這個小動作開始後幾秒 */
export function moveOffset(move: Move | undefined, t: number, out: Partial<Act> = {}): Partial<Act> {
  const TAU = Math.PI * 2, w = (hz: number) => Math.sin(TAU * hz * t), during = (a: number, b: number) => (t > a && t < b ? Math.sin((Math.PI * (t - a)) / (b - a)) : 0)
  switch (move) {
    case 'nod': return { ...out, pitch: 0.12 * during(0.25, 0.65) + 0.08 * during(0.72, 1.08) }
    case 'shake': return { ...out, yaw: 0.17 * w(0.8) * Math.max(0, 1 - t / 2.2) }
    case 'rub': return { ...out, lx: 5 * w(0.75), ly: 4 * w(1.5), lw: 0.05 * w(0.75), rx: 4 * w(0.8), ry: 5 * w(1.3), rw: 0.05 * w(0.8) }
    case 'tap': return { ...out, lw: -0.13 * Math.max(0, w(1.6)), ly: 5 * Math.max(0, w(1.6)) }
    case 'pump': return { ...out, ly: -34 * during(0.15, 0.5) - 26 * during(0.6, 0.95), lw: -0.12 * during(0.15, 0.5) - 0.1 * during(0.6, 0.95) }
    case 'chop': return { ...out, ry: 20 * w(0.9), rw: 0.12 * w(0.9), ly: -14 * w(0.9), lw: 0.08 * w(0.9) }
    case 'open': return { ...out, rx: 14 * during(0, 1.1), ry: -20 * during(0, 1.1), rw: 0.16 * during(0, 1.1), lx: -22 * during(0, 1.1), ly: -14 * during(0, 1.1) }
    case 'sigh': return { ...out, shrug: 1.5 * during(0, 0.8) - 0.5 * during(0.8, 2), pitch: -0.07 * during(0, 0.8) }
    default: return out
  }
}

/** 下一個小動作：第一次固定演第 0 個，之後隨機但不重複 */
export function nextBeat(beats: Beat[], prev: number, rnd: number): number {
  if (prev < 0 || beats.length < 2) return 0
  return (prev + 1 + Math.min(beats.length - 2, Math.floor(rnd * (beats.length - 1)))) % beats.length
}
