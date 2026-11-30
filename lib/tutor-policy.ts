// 換教法的規則（純函式）：學生說「不懂」時，下一次用哪種講法。
// 依這位學生過去各教法的「聽懂率」（as_teaching_prefs，拉普拉斯平滑：(wins+1)/(tries+2)）排序；
// 同分時：有前置缺口先補前置，其次圖解，最後換個說法。同一堂課用過的先不用，全用過才重來。

import type { Strategy } from './board'

export type Pref = { strategy: Strategy; tries: number; wins: number }

export function pickStrategy(input: { used: Strategy[]; prefs: Pref[]; hasPrereq: boolean; asked?: boolean }): Strategy {
  const base: Strategy[] = input.hasPrereq ? ['prereq', 'visual', 'rephrase'] : ['visual', 'rephrase']
  const fresh = base.filter(s => !input.used.includes(s))
  const pool = fresh.length ? fresh : base.filter(s => s !== input.used[input.used.length - 1])
  const score = (s: Strategy) => { const p = input.prefs.find(x => x.strategy === s); return ((p?.wins ?? 0) + 1) / ((p?.tries ?? 0) + 2) }
  // 學生打字問了具體問題：先用換個說法直接回答（除非圖解明顯比較有效）
  const order = input.asked ? ['rephrase', ...pool.filter(s => s !== 'rephrase')].filter(s => pool.includes(s as Strategy)) as Strategy[] : pool
  return order.slice().sort((a, b) => score(b) - score(a) || order.indexOf(a) - order.indexOf(b))[0] ?? 'rephrase'
}
