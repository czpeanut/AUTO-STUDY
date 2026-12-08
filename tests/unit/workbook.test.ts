import { describe, expect, it } from 'vitest'
import { decodePage, encodePage, MAX_CORE, planSections, validLayout, type Layout } from '@/lib/workbook'
import { cleanGuide, cleanLesson, cleanWorked, letterIndex } from '@/lib/lesson'
import type { SkillResult } from '@/lib/placement'

const sk = (skill: string, status: SkillResult['status'], weight = 0.5): SkillResult =>
  ({ skill, book: '8-1', unit: skill.split('_')[1].split(':')[0], unitTitle: 'u', name: skill, weight, status })
const describe_ = (s: string) => ({ unitTitle: 'u', name: `題型${s}`, desc: '' })

describe('planSections', () => {
  it('前置缺口在前、去重；重點依答錯 → 沒測到；不足 6 個才補已答對的', () => {
    const r = planSections({
      skills: [sk('8-1_1-2:T01', 'ok'), sk('8-1_1-1:T01', 'weak', 0.2), sk('8-1_1-3:T01', 'untested')],
      gaps: [{ skill: '7-1_2-3:T01', book: '7-1', unit: '2-3', unitTitle: '', name: '', foundIn: '8-1_1-1:T01', confirmed: true }],
      openGaps: [{ skill: '7-1_2-3:T01', foundIn: null }, { skill: '7-1_1-4:T02', foundIn: null }],
      describe: describe_,
    })
    expect(r.map(x => [x.kind, x.skill])).toEqual([
      ['prereq', '7-1_2-3:T01'], ['prereq', '7-1_1-4:T02'],
      ['core', '8-1_1-1:T01'], ['core', '8-1_1-2:T01'], ['core', '8-1_1-3:T01'],
    ])
    expect(r[0].reason).toContain('題型8-1_1-1:T01')
    expect(r.find(x => x.skill === '8-1_1-2:T01')?.reason).toBe('鞏固')
  })
  it('重點有上限，夠多時不補已答對的', () => {
    const skills = Array.from({ length: 20 }, (_, i) => sk(`8-1_1-${i + 1}:T01`, i < 15 ? 'weak' : 'ok'))
    const r = planSections({ skills, gaps: [], describe: describe_ })
    expect(r).toHaveLength(MAX_CORE)
    expect(r.every(x => x.reason !== '鞏固')).toBe(true)
  })
})

describe('頁碼條碼', () => {
  it('1–31 可來回解碼，反碼錯就拒絕', () => {
    for (let n = 1; n <= 31; n++) expect(decodePage(encodePage(n))).toBe(n)
    const bad = encodePage(5); bad[7] = !bad[7]
    expect(decodePage(bad)).toBeNull()
  })
})

describe('validLayout', () => {
  const region = (no: number) => ({ no, box: { x: 18, y: 30, w: 174, h: 40 }, steps: [{ x: 21, y: 34, w: 168, h: 11 }], bubbles: [{ x: 60, y: 65 }, { x: 70, y: 65 }] })
  it('每個關鍵題都有作答區才算完整', () => {
    const l: Layout = { total: 1, pages: [{ page: 1, regions: [region(1), region(2)] }] }
    expect(validLayout(l, [1, 2])).toBe(true)
    expect(validLayout(l, [1, 2, 3])).toBe(false)
    expect(validLayout({ total: 1, pages: [{ page: 1, regions: [region(1), region(1)] }] }, [1])).toBe(false)
  })
})

describe('AI 內容檢查', () => {
  it('例題詳解：答案要等於題庫答案', () => {
    const raw = { answer: 'B', steps: [{ text: '$2x=4$', why: '移項' }, { text: '$x=2$', why: '兩邊除以 2' }] }
    expect(cleanWorked(raw, 1, 4)).toHaveLength(2)
    expect(cleanWorked(raw, 2, 4)).toBeNull()
    expect(cleanWorked({ ...raw, steps: [{ text: '只有一步' }] }, 1, 4)).toBeNull()
  })
  it('分段步驟：前置只能從候選挑，不可寫出答案', () => {
    const cand = new Map([['P1', '7-1_2-3:T01']])
    const g = cleanGuide([{ label: '寫出公式', prereq: 'P1' }, { label: '代入計算', prereq: 'P9' }], cand, '$12$')
    expect(g).toEqual([{ label: '寫出公式', prereq: '7-1_2-3:T01' }, { label: '代入計算', prereq: null }])
    expect(cleanGuide([{ label: '答案是12' }, { label: '算' }], cand, '12')).toBeNull()
  })
  it('觀念講解要有重點', () => {
    expect(cleanLesson({ card: { title: '移項', points: ['等號兩邊同加減'] }, pitfalls: ['忘記變號'] }, 'x')?.pitfalls).toEqual(['忘記變號'])
    expect(cleanLesson({ card: { title: 'x', points: [] } }, 'x')).toBeNull()
  })
  it('選項字母', () => {
    expect([letterIndex('(C)', 4), letterIndex('E', 4), letterIndex('b', 4)]).toEqual([2, -1, 1])
  })
})

import { autoMath, clipMath } from '@/lib/mathify'
describe('數學式修補', () => {
  it('漏了 $ 的純 LaTeX 選項自動包起來，中文或已有 $ 的不動', () => {
    expect(autoMath('2x^{2}+4x-16')).toBe('$2x^{2}+4x-16$')
    expect(autoMath('\\sqrt{12}')).toBe('$\\sqrt{12}$')
    expect(autoMath('16 的平方根是 4')).toBe('16 的平方根是 4')
    expect(autoMath('$x=2$')).toBe('$x=2$')
    expect(autoMath('12')).toBe('12')
  })
  it('截斷時不留落單的 $', () => {
    expect(clipMath('誤以為 $\\sqrt{a}$ 代表正負，其實 $\\sqrt{a} \\ge 0$', 30)).toBe('誤以為 $\\sqrt{a}$ 代表正負，其實')
    expect(clipMath('$a$ 與 $b$', 40)).toBe('$a$ 與 $b$')
  })
})

import { protectLatexInJson, wrapLatexRuns } from '@/lib/mathify'
import { safeJsonParse } from '@/lib/json'
describe('AI JSON 裡的 LaTeX', () => {
  it('\\neq、\\times、\\frac 不會被當成控制字元', () => {
    const raw = '{"t":"$\\sqrt{2}+\\sqrt{3}\\neq\\sqrt{5}$，$a\\times b$，$\\frac{1}{2}$"}'
    const d = safeJsonParse<{ t: string }>(protectLatexInJson(raw))!
    expect(d.t).toBe('$\\sqrt{2}+\\sqrt{3}\\neq\\sqrt{5}$，$a\\times b$，$\\frac{1}{2}$')
  })
  it('已正確跳脫的不重複處理', () => {
    expect(safeJsonParse<{ t: string }>(protectLatexInJson('{"t":"$\\\\sqrt{2}$"}'))!.t).toBe('$\\sqrt{2}$')
  })
  it('沒加 $ 的 LaTeX 片段自動補上', () => {
    expect(wrapLatexRuns('根式加法不能直接相加，\\sqrt{2}+\\sqrt{3} \\neq \\sqrt{5}；所以錯')).toBe('根式加法不能直接相加，$\\sqrt{2}+\\sqrt{3} \\neq \\sqrt{5}$；所以錯')
    expect(wrapLatexRuns('$x$ 不動')).toBe('$x$ 不動')
  })
})

import { fitFormula, fixWorked } from '@/lib/lesson'
describe('公式長度與舊快取修補', () => {
  it('過長公式只留前面完整的幾段', () => {
    const f = '\\sqrt{a}\\times\\sqrt{b}=\\sqrt{ab},\\ \\frac{\\sqrt{a}}{\\sqrt{b}}=\\sqrt{\\frac{a}{b}}\\ (a\\ge0,b>0)'
    expect(fitFormula(f)).toBe('\\sqrt{a}\\times\\sqrt{b}=\\sqrt{ab}')
    expect(fitFormula('x+1=2')).toBe('x+1=2')
  })
  it('舊詳解沒加 $ 的 LaTeX 會補上', () => {
    expect(fixWorked([{ text: '選項 (A)：\\sqrt2 + \\sqrt3 \\neq \\sqrt5，錯', why: '' }])![0].text).toBe('選項 (A)：$\\sqrt2 + \\sqrt3 \\neq \\sqrt5$，錯')
  })
})

describe('多跳脫的 LaTeX', () => {
  it('\\\\sqrt 還原成 \\sqrt', () => {
    expect(fixWorked([{ text: '$\\\\sqrt{2}+\\\\sqrt{3} \\\\neq \\\\sqrt{5}$', why: '' }])![0].text).toBe('$\\sqrt{2}+\\sqrt{3} \\neq \\sqrt{5}$')
  })
})

describe('步驟流程的式子塞進 60 字', () => {
  it('拿掉 \\left \\right 就放得下；已截斷的去掉最後一段', async () => {
    const { fitExpr } = await import('@/lib/mathify')
    expect(fitExpr('4\\div\\left(-\\frac{2}{3}\\right)=4\\times\\left(-\\frac{3}{2}\\right)')).toBe("4\\div(-\\frac23)=4\\times(-\\frac32)")
    expect(fitExpr('4\\div\\left(-\\frac{2}{3}\\right)=4\\times\\left(-\\frac{3}{2}\\rig')).toBe("4\\div(-\\frac23)")
    expect(fitExpr('x=\\pi')).toBe('x=\\pi')
    expect(fitExpr('\\frac{1}{2')).toBe('')
  })
})

describe('比較表格子塞進 24 字', () => {
  it('縮短分數、只留等號前、拿掉被截斷的式子', async () => {
    const { fitMathText } = await import('@/lib/mathify')
    expect(fitMathText('$(-\\frac{1}{2})^2 = \\frac{1}{4}$', 24)).toBe('$(-\\frac12)^2=\\frac14$')
    expect(fitMathText('$(-\\frac{1}{2})^2 = \\fra', 24)).toBe('')
    expect(fitMathText('實例 ($r=-\\frac{1}', 16)).toBe('實例')
    expect(fitMathText('正數 ($>0$)', 24)).toBe('正數 ($>0$)')
  })
})

describe('收尾 $ 不被當成貨幣', () => {
  it('式子後面接數字時補 {}；貨幣與一般式子不動', async () => {
    const { guardMathDollars } = await import('@/lib/mathify')
    expect(guardMathDollars('2的因數有 1, 2 $\\rightarrow$ 2為質數')).toBe('2的因數有 1, 2 $\\rightarrow{}$ 2為質數')
    expect(guardMathDollars('$x$ 2個')).toBe('$x{}$ 2個')
    expect(guardMathDollars('$x+1$ 與 $y$')).toBe('$x+1$ 與 $y$')
    expect(guardMathDollars('US$10 的書')).toBe('US$10 的書')
    expect(guardMathDollars('$$x$$ 2')).toBe('$$x$$ 2')
  })
})
