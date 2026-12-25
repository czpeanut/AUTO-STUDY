import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AnimatedModel, spiral } from '@/components/teacher/AnimatedModels'
import { boardSpecFor, cleanScript, type BoardOp } from '@/lib/board'
import { dropDangling, fillCues, reviewScript } from '@/lib/board-check'
import { contourSegments, modelDef, modelParts, MODELS, modelSpec, terrain, TERRAIN_SPOTS, type ModelKind } from '@/lib/board-models'

type ModelOp = Extract<BoardOp, { op: 'model' }>
const kinds = Object.keys(MODELS) as ModelKind[]
const ids = (html: string, attr: string) => [...html.matchAll(new RegExp(`${attr}="([^"]+)"`, 'g'))].map(m => m[1]).sort()

describe('構造與地形模型', () => {
  it.each(kinds.flatMap(k => (Object.keys(modelDef(k).modes ?? { '': '' })).map(m => [k, m] as const)))('%s %s：目錄裡的部位都有畫、都有標籤', (kind, mode) => {
    const html = renderToStaticMarkup(createElement(AnimatedModel, { op: { op: 'model', id: 'm', kind, ...(mode ? { mode } : {}) }, ms: 100 }))
    const want = modelParts(kind, mode).map(p => p.id).sort()
    expect(ids(html, 'data-part')).toEqual(want)
    expect(ids(html, 'data-label')).toEqual(want)
    expect(html).not.toContain('NaN')
  })

  it('AI 給的模型：不存在的種類丟掉，模式與部位只留對的', () => {
    const s = (op: object) => cleanScript({ beats: [{ say: '甲', board: [op] }, { say: '乙' }] }, 'standard')!.beats[0].board[0] as ModelOp | undefined
    expect(s({ op: 'model', kind: 'brain3d' })).toBeUndefined()
    expect(s({ op: 'model', kind: 'toString' })).toBeUndefined()
    expect(s({ op: 'model', id: 'c', kind: 'cell', mode: 'animal', focus: ['chloro', 'nucleus'] })).toEqual({ op: 'model', id: 'c', kind: 'cell', mode: 'animal', focus: ['nucleus'] })
    expect(s({ op: 'model', kind: 'heart', mode: 'x' })?.mode).toBe('all')
  })

  it('圈部位的標註留著，圈這個模式沒有的部位拿掉', () => {
    const s = dropDangling(cleanScript({ beats: [{ say: '[[@c-nucleus]]細胞核 [[@c-wall]]細胞壁', board: [{ op: 'model', id: 'c', kind: 'cell', mode: 'animal' }, { op: 'mark', target: 'c-nucleus', style: 'circle' }, { op: 'mark', target: 'c-wall', style: 'circle' }] }, { say: '乙' }] }, 'standard')!)
    expect(s.beats[0].board).toHaveLength(2)
    expect(s.beats[0].say).toContain('[[@c-nucleus]]')
    expect(s.beats[0].say).not.toContain('c-wall')
    expect(reviewScript(s, 'concept').form.join()).not.toContain('會動的圖')
  })

  it('旁白講到部位但沒標註：補光筆；標記後面缺字：補上黑板的字', () => {
    const s = dropDangling(cleanScript({ beats: [{ say: '先看[[@h]]心臟，[[@h-la]]左心房', board: [{ op: 'model', id: 'h', kind: 'heart' }] }, { say: '這叫做[[@c1]]；而[[@c1]]它很重要，這是[[@p1]]。', board: [{ op: 'card', id: 'c1', kind: 'definition', head: '操縱變因', lines: ['主動改變的條件'] }, { op: 'flow', id: 'p1', nodes: [{ label: '甲' }, { label: '乙' }] }] }] }, 'standard')!)
    expect(s.beats[0].board.slice(1)).toEqual([{ op: 'point', target: 'h-la' }])
    const f = fillCues(s)
    expect(f.beats[1].say).toBe('這叫做[[@c1]]操縱變因；而[[@c1]]它很重要，這是[[@p1]]。')
    expect(reviewScript(f, 'concept').form.join()).toContain('第 2 段旁白有缺字')
  })

  it('各科只看到自己的模型', () => {
    expect(boardSpecFor('生物')).toContain('· heart')
    expect(boardSpecFor('生物')).not.toContain('· front')
    expect(boardSpecFor('地理')).toContain('· contour')
    expect(boardSpecFor('數學')).not.toContain('"op":"model"')
    for (const s of ['數學', '生物', '地理', undefined]) expect(boardSpecFor(s)).not.toContain('<<')
    expect(modelSpec().split('\n')).toHaveLength(kinds.length)
  })

  it('等高線：稜線向低處凸、山谷向高處凸，鞍部在兩座山峰之間，陡坡比別處陡', () => {
    const e = 0.02
    const at = (id: string) => TERRAIN_SPOTS[id]
    const grad = ([x, y]: [number, number]) => [(terrain(x + e, y) - terrain(x - e, y)) / (2 * e), (terrain(x, y + e) - terrain(x, y - e)) / (2 * e)]
    /** 垂直於坡向的彎曲：負＝稜線、正＝山谷 */
    const across = (p: [number, number]) => { const [gx, gy] = grad(p), n = Math.hypot(gx, gy), d = 0.15, tx = -gy / n * d, ty = gx / n * d; return terrain(p[0] + tx, p[1] + ty) + terrain(p[0] - tx, p[1] - ty) - 2 * terrain(...p) }
    expect(across(at('ridge'))).toBeLessThan(-3)
    expect(across(at('valley'))).toBeGreaterThan(3)
    expect(Math.hypot(...grad(at('peak')))).toBeLessThan(40)
    const [sx, sy] = at('saddle')
    expect(terrain(sx - 0.4, sy)).toBeGreaterThan(terrain(sx, sy))
    expect(terrain(sx + 0.4, sy)).toBeGreaterThan(terrain(sx, sy))
    expect(terrain(sx, sy + 0.4)).toBeLessThan(terrain(sx, sy))
    expect(terrain(sx, sy - 0.6)).toBeLessThan(terrain(sx, sy))
    expect(Math.hypot(...grad(at('steep')))).toBeGreaterThan(250)
    for (const l of [100, 300, 500]) for (const [a, b] of contourSegments(l)) expect(Math.abs(terrain(a, b) - l)).toBeLessThan(6)
  })

  it('北半球：低氣壓逆時針吹入、高氣壓順時針吹出（畫面 y 向下）', () => {
    const look = (d: string) => { const p = d.split(' ').map(s => s.slice(1).split(',').map(Number)); const r = (q: number[]) => Math.hypot(q[0], q[1]); return { cross: p[0][0] * p[3][1] - p[0][1] * p[3][0], dr: r(p[24]) - r(p[0]) } }
    const low = look(spiral(0, 0, 0, false, false)), high = look(spiral(0, 0, 0, true, true))
    expect(low.cross).toBeLessThan(0); expect(low.dr).toBeLessThan(0)
    expect(high.cross).toBeGreaterThan(0); expect(high.dr).toBeGreaterThan(0)
  })
})
