import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CUBES from '@/lib/data/cube-figures.json'
import { AnimatedSolid } from '@/components/teacher/AnimatedSolid'
import { boardSpecFor, cleanScript, type BoardOp } from '@/lib/board'
import { dropDangling, reviewScript } from '@/lib/board-check'
import { buildSolid, cleanSolid, dist3, frame, namedPoints, netView, niceLen, project, VIEWS, viewSolid, type Solid, type V3 } from '@/lib/solid'

const mk = (o: Record<string, unknown>) => cleanSolid(o)!
const SHAPES: [string, Solid][] = [
  ['長方體', mk({ kind: 'cuboid', size: [6, 2, 3] })],
  ['直角三角柱', mk({ kind: 'prism', base: [[0, 0], [12, 0], [0, 5]], h: 10 })],
  ['正六角柱', mk({ kind: 'prism', n: 6, side: 2, h: 5 })],
  ['梯形柱', mk({ kind: 'prism', base: [[0, 0], [10, 0], [7, 4], [3, 4]], h: 3 })],
  ['正四角錐', mk({ kind: 'pyramid', n: 4, side: 8, slant: 10 })],
  ['正四面體', mk({ kind: 'pyramid', n: 3, side: 6, edge: 6 })],
  ['圓柱', mk({ kind: 'cylinder', r: 3, h: 8 })],
  ['圓錐', mk({ kind: 'cone', r: 3, slant: 10 })],
]
const area3 = (p: V3[]) => { const n = [0, 0, 0]; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; n[0] += a[1] * b[2] - a[2] * b[1]; n[1] += a[2] * b[0] - a[0] * b[2]; n[2] += a[0] * b[1] - a[1] * b[0] }); return Math.hypot(...n) / 2 }
const surface = (s: Solid, t: number) => buildSolid(s, t).faces.reduce((a, f) => a + area3(f.pts), 0)
const visible = (s: Solid, cam = VIEWS.iso, t = 0) => { const m = buildSolid(s, t); return viewSolid(m, cam, frame(m).r) }

describe('立體圖形', () => {
  it.each(SHAPES)('%s：攤開的過程每個面大小形狀不變，最後全部在同一平面、不重疊', (_, s) => {
    const base = buildSolid(s, 0).faces
    for (const t of [0.3, 0.7, 1]) buildSolid(s, t).faces.forEach((f, i) => f.pts.forEach((p, j) => {
      // 圓錐側面用 48 片近似，弦長會有極小誤差
      const a = dist3(p, f.pts[(j + 1) % f.pts.length]), b = dist3(base[i].pts[j], base[i].pts[(j + 1) % f.pts.length])
      expect(Math.abs(a - b)).toBeLessThan(b * (s.kind === 'cone' ? 0.002 : 1e-6) + 1e-9)
    }))
    const flat = buildSolid(s, 1), cam = netView(s), d = flat.faces.flatMap(f => f.pts.map(p => project(p, cam)[2]))
    expect(Math.max(...d) - Math.min(...d)).toBeLessThan(1e-6)
    const v = flat.faces.map(f => f.pts.map(p => project(p, cam)))
    // 在外框內撒點：同一點最多只在一個面裡
    const inside = (x: number, y: number, p: V3[]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c }
    const { c, r } = frame(flat), [cx, cy] = project(c, cam)
    for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) expect(v.filter(p => inside(cx + (i / 29.5 - 1) * r + 0.00137, cy + (j / 29.5 - 1) * r + 0.00171, p)).length).toBeLessThan(2)
  })

  it.each([...SHAPES, ['積木', mk({ kind: 'cubes', rows: [[2, 1]] })] as [string, Solid], ['挖空', mk({ kind: 'cylinder', r: 5, h: 3, hole: { side: 4 } })] as [string, Solid]])('%s：畫得出來，沒有無效數字', (_, s) => {
    const html = renderToStaticMarkup(createElement(AnimatedSolid, { op: { op: 'solid', ...s }, ms: 100 }))
    expect(html).toContain('<path')
    expect(html).not.toMatch(/NaN|Infinity/)
  })

  it('表面積和公式一樣', () => {
    const get = (n: string) => surface(SHAPES.find(s => s[0] === n)![1], 0)
    expect(get('長方體')).toBeCloseTo(72)
    expect(get('直角三角柱')).toBeCloseTo(30 * 10 + 60)
    expect(get('正四角錐')).toBeCloseTo(224)            // 屏東中正 113 s2_5
    expect(get('正四面體')).toBeCloseTo(36 * Math.sqrt(3))
    expect(get('圓柱') / (66 * Math.PI)).toBeCloseTo(1, 2)
    expect(get('圓錐') / (39 * Math.PI)).toBeCloseTo(1, 2)
  })

  it('最短路徑：攤平後是一條直線，長度等於題庫答案', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ kind: 'cuboid', size: [6, 2, 3], path: 'corner' }, '√61'],      // 高雄林園 112 s2_1
      [{ kind: 'cuboid', size: [2, 6, 3], path: 'corner' }, '√61'],
      [{ kind: 'cuboid', size: [3, 4, 9], path: 'corner' }, '√130'],
      [{ kind: 'cuboid', size: [3, 3, 5], path: 'around' }, '13'],       // 彰化溪湖 111 s1_20
      [{ kind: 'cylinder', r: 3, h: 8, path: 'around' }, '約 20.5'],
      [{ kind: 'cone', r: 4, h: 8 * Math.SQRT2, path: 'around' }, '12√3'], // 高雄五甲 113 s1_6
    ]
    for (const [o, want] of cases) {
      const s = mk(o), m = buildSolid(s, 1), p = m.path!
      expect(niceLen(m.pathLen!)).toBe(want)
      const sum = p.slice(1).reduce((a, q, i) => a + dist3(p[i], q), 0), direct = dist3(p[0], p[p.length - 1])
      expect(Math.abs(sum - direct)).toBeLessThan(1e-6)
      expect(Math.abs(direct / m.pathLen! - 1)).toBeLessThan(0.002)
      // 還沒攤開時每一小段也都在表面上，總長一樣
      const q = buildSolid(s, 0).path!
      expect(Math.abs(q.slice(1).reduce((a, x, i) => a + dist3(q[i], x), 0) / sum - 1)).toBeLessThan(0.002)
    }
    expect(mk({ kind: 'cone', r: 5, h: 1, path: 'around' }).path).toBeUndefined()
  })

  it('看不見的線：長方體斜看有 3 條虛線，正面看只剩長方形', () => {
    const iso = visible(SHAPES[0][1]).lines
    expect(iso.filter(l => l.hidden)).toHaveLength(3)
    expect(iso.filter(l => !l.hidden)).toHaveLength(9)
    const s = SHAPES[0][1], n = namedPoints(s)
    expect(dist3(n.A, n.G)).toBeCloseTo(7)
    const right = project([1, 0, 0], VIEWS.right), top = project([0, 1, 0], VIEWS.top)
    expect(right[2]).toBeCloseTo(1); expect(project([0, 1, 0], VIEWS.right)[0]).toBeCloseTo(1); expect(top[1]).toBeCloseTo(1)
  })

  it('積木三視圖：從前、右、上看到的格子等於各行列最大值', () => {
    const rows = [[3, 1, 2], [1, 0, 2]], s = mk({ kind: 'cubes', rows })
    const cells = (cam: typeof VIEWS.iso) => new Set(buildSolid(s).faces.map(f => f.pts.map(p => project(p, cam))).filter(p => { const [a, b, c] = p; return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0.5 }).map(p => [0, 1].map(i => Math.round(p.reduce((a, q) => a + q[i], 0) / 2)).join())).size
    expect(cells(VIEWS.front)).toBe(3 + 1 + 2)
    expect(cells(VIEWS.right)).toBe(3 + 2)
    expect(cells(VIEWS.top)).toBe(5)
  })

  it('清理：不合理的尺寸、沒有的頂點丟掉；挖空不能攤開', () => {
    expect(cleanSolid({ kind: 'cone', r: 5, slant: 4 })).toBeNull()
    expect(cleanSolid({ kind: 'cuboid', size: [1, 2] })).toBeNull()
    expect(cleanSolid({ kind: 'cubes', rows: [[0]] })).toBeNull()
    expect(cleanSolid({ kind: 'constructor' })).toBeNull()
    const s = mk({ kind: 'cuboid', size: [6, 6, 1], hole: { r: 2 }, unfold: true, segs: [{ from: 'A', to: 'Z' }, { from: 'A', to: 'M' }], points: [{ id: 'M', on: ['B', 'C'] }] })
    expect(s.hole).toEqual({ r: 2 }); expect(s.unfold).toBeUndefined(); expect(s.segs).toEqual([{ from: 'A', to: 'M' }])
    expect(mk({ kind: 'cuboid', size: [3, 3, 1], hole: { r: 2 } }).hole).toBeUndefined()
  })

  it('板書：旁白指到線會亮、標錯長度會被抓、只有數學用得到', () => {
    const run = (label: string) => dropDangling(cleanScript({ beats: [{ say: '看[[@d1]]對角線', board: [{ op: 'solid', id: 's', kind: 'cuboid', size: [6, 2, 3], segs: [{ id: 'd1', from: 'A', to: 'G', label }] }] }, { say: '乙' }] }, 'standard')!)
    const s = run('$7$')
    expect(s.beats[0].board[1]).toEqual({ op: 'point', target: 'd1' })
    expect((s.beats[0].board[0] as Extract<BoardOp, { op: 'solid' }>).segs).toHaveLength(1)
    expect(reviewScript(s, 'solve').math).toEqual([])
    for (const l of ['$\\sqrt{49}$', '√49', 'x', '?', 'AG = 7 公分']) expect(reviewScript(run(l), 'solve').math).toEqual([])
    expect(reviewScript(run('8'), 'solve').math.join()).toContain('AG 標 8')
    expect(boardSpecFor('數學')).toContain('· labels 頂點名稱')
    expect(boardSpecFor('生物')).not.toContain('頂點名稱')
    expect(boardSpecFor('生物')).not.toContain('"op":"solid"')
  })
})

describe('積木附圖（核對過的排法）', () => {
  const total: Record<string, number> = { 清水: 10, 復興: 9, 桃園_桃園: 9, 沙鹿: 9, 桃子腳: 9, s2e3_s1_4: 9, s2e3_s2_37: 7, s2e3_s2_38: 9, 仁愛: 8, 七賢: 11 }
  it.each(Object.entries(total))('%s：總數跟題目一樣是 %i 個', (k, n) => {
    const rows = Object.entries(CUBES).filter(([id]) => id.includes(k))
    expect(rows).toHaveLength(1)
    expect(rows[0][1].rows.flat().reduce((a, b) => a + b, 0)).toBe(n)
  })
})

describe('最短路徑的起點、終點', () => {
  it('名字寫在路徑兩端，跟頂點同名時不重複寫', () => {
    const s = cleanSolid({ kind: 'cuboid', size: [3, 3, 5], labels: ['X', 'B', 'Y'], path: 'around', unfold: true, ends: ['B', 'A'] })!
    const html = renderToStaticMarkup(createElement(AnimatedSolid, { op: { op: 'solid', ...s }, ms: 100 }))
    expect(html).toContain('data-end="A"')
    expect(html).toContain('data-end="B"')
    expect(html).not.toContain('data-vertex="B"')
  })
})

it('角錐底面中心照題目命名（垂足 H），線段名稱有橫線', () => {
  const s = cleanSolid({ kind: 'pyramid', n: 3, side: 6, edge: 6, labels: ['B', 'C', 'D', 'A', 'H'], segs: [{ from: 'A', to: 'H', label: 'AH' }] })!
  expect(namedPoints(s).H).toEqual([0, 0, 0])
  const html = renderToStaticMarkup(createElement(AnimatedSolid, { op: { op: 'solid', ...s }, ms: 100 }))
  expect(html).toContain('data-vertex="H"')
  expect(html).toMatch(/text-decoration="overline"[^>]*>AH</)
})

it('錐高給四捨五入的小數，最短路徑還是寫成根號', () => {
  const s = cleanSolid({ kind: 'cone', r: 4, h: 11.31, path: 'around', unfold: true })!
  expect(niceLen(buildSolid(s, 1).pathLen!)).toBe('12√3')
})

it('被擋住的頂點文字畫在正面之前而且變淡，看得見的不變淡', () => {
  const s = cleanSolid({ kind: 'cuboid', size: [6, 4, 3], labels: ['E', 'F', 'G', 'H', 'A', 'B', 'C', 'D'] })!
  const html = renderToStaticMarkup(createElement(AnimatedSolid, { op: { op: 'solid', ...s }, ms: 5000 }))
  const label = (n: string) => html.match(new RegExp(`<text[^>]*data-vertex="${n}"[^>]*>`))![0]
  const opacity = (n: string) => Number(label(n).match(/fill-opacity="([^"]+)"/)![1])
  // 靜態輸出是進場第一格：從預設角度往左偏 80 度
  const cam = { ...VIEWS.iso, yaw: VIEWS.iso.yaw - 80 }, scene = viewSolid(buildSolid(s, 0), cam, 6)
  const hidden = Object.entries(namedPoints(s)).filter(([, p]) => scene.hiddenAt(project(p, cam))).map(([n]) => n)
  expect(hidden).toEqual(['E'])
  for (const n of 'ABCDEFGH') expect(opacity(n) < 1, n).toBe(hidden.includes(n))
  expect(html.indexOf(label('E'))).toBeLessThan(html.lastIndexOf('fill-rule="evenodd"'))
})
