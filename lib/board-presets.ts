// /board-lab 動態板書實測專頁的跨科預設腳本（免 API Key 即時實測所有向量動畫與標註能力）
import { markSegments } from './segments'
import { cleanScript, type Script } from '@/lib/board'
import poolBiology from '@/data/board-pool/biology.json'
import poolChinese from '@/data/board-pool/chinese.json'
import poolEarth from '@/data/board-pool/earth-science.json'
import poolEnglish from '@/data/board-pool/english.json'
import poolMath from '@/data/board-pool/math.json'
import poolScience from '@/data/board-pool/science.json'

export type BoardPreset = {
  id: string
  subject: string
  label: string
  summary: string
  raw: Record<string, unknown>
}

export const BOARD_PRESETS: BoardPreset[] = [
  {
    id: 'physics-projectile',
    subject: '理化',
    label: '平拋運動與受力拆解',
    summary: '多幕清場 (clear) ＋ 拋物線虛線揭示 ＋ 向量箭頭打叉 (cross-out)',
    raw: {
      title: '平拋運動與受力',
      beats: [
        {
          say: '[[@t1]] 我們來看看為什麼踢出去的球會走弧線。[[@v1]] 桌邊有兩顆球：A 直接自由落下，B 水平往右拋出去。',
          emo: 'explain',
          board: [
            { op: 'title', id: 't1', text: '平拋運動：A 自由落體 vs B 水平拋出' },
            {
              op: 'vector',
              id: 'v1',
              zone: 'left',
              groundY: 84,
              bodies: [
                { id: 'ballA', x: 24, y: 24, shape: 'ball', label: 'A', color: 'sky' },
                { id: 'ballB', x: 42, y: 24, shape: 'ball', label: 'B', color: 'red' },
              ],
              arrows: [
                { id: 'v0', body: 'ballB', dx: 18, dy: 0, label: '水平初速', color: 'yellow' },
              ],
              trajectories: [
                { id: 'arcA', points: [[24, 24], [24, 84]], label: '垂直落下', color: 'sky', dashed: true },
                { id: 'arcB', points: [[42, 24], [64, 42], [82, 84]], label: '拋物線', color: 'yellow', dashed: true },
              ],
            },
            { op: 'line', id: 'l1', text: 'A：無初速，鉛直自由落下', color: 'sky' },
            { op: 'line', id: 'l2', text: 'B：有水平初速，同時受重力下墜', color: 'yellow' },
          ],
        },
        {
          say: '[[@p_b]] 猜猜看誰先落地？其實 [[@l3]] 它們在同一高度出發，會同時著地喔！',
          emo: 'surprised',
          board: [
            { op: 'point', target: 'arcB' },
            { op: 'line', id: 'l3', text: '同高度出發 $\\rightarrow$ 同時落地！', color: 'emerald' },
            { op: 'mark', id: 'p_b', target: 'l3', style: 'highlight', color: 'emerald' },
          ],
        },
        {
          say: '為什麼呢？[[@v2]] 把球飛到半空中的樣子放大看。[[@fg]] 離手之後只受向下的重力，[[@ff]] 水平方向已經沒有任何推力了！',
          emo: 'think',
          board: [
            { op: 'clear', keep: ['t1'] },
            {
              op: 'vector',
              id: 'v2',
              zone: 'left',
              groundY: 86,
              bodies: [
                { id: 'midB', x: 46, y: 40, shape: 'ball', label: 'B(空中)', color: 'red' },
              ],
              trajectories: [
                { id: 'arcIn', points: [[16, 22], [32, 28], [46, 40]], color: 'yellow', dashed: true },
              ],
              arrows: [
                { id: 'fg', body: 'midB', dx: 0, dy: 28, label: '重力 mg', color: 'sky' },
                { id: 'ff', body: 'midB', dx: 24, dy: 0, label: '向前推力？', color: 'red', dashed: true },
              ],
            },
            { op: 'mark', target: 'ff', style: 'cross-out', color: 'red' },
            { op: 'line', id: 'l4', text: '鉛直方向：只受重力（加速度相同）', color: 'sky' },
            { op: 'line', id: 'l5', text: '水平方向：不受力，維持等速前進', color: 'yellow' },
          ],
        },
        {
          say: '[[@ans]] 所以水平速度越快只會飛得越遠，[[@tip1]] 落地時間完全由高度決定！',
          emo: 'happy',
          board: [
            { op: 'mark', target: 'l4', style: 'underline', color: 'sky' },
            { op: 'answer', id: 'ans', text: '同高同時落地；水平越快飛越遠' },
            { op: 'tip', id: 'tip1', text: '平拋＝水平等速 ＋ 鉛直自由落體' },
          ],
        },
      ],
    },
  },
  {
    id: 'math-parabola',
    subject: '數學',
    label: '二次函數與直線交點',
    summary: '精算函數曲線 (plot) ＋ 交點座標軸投影 ＋ 左圖右式分區聯立',
    raw: {
      title: '拋物線與直線交點',
      beats: [
        {
          say: '[[@p1]] 我們來找拋物線 [[@f1]] $y = x^2$ 跟直線 [[@f2]] $y = 2x + 3$ 的交點。先看左邊畫出來的兩條線。',
          emo: 'explain',
          board: [
            { op: 'title', id: 't1', text: '求 $y=x^2$ 與 $y=2x+3$ 交點' },
            {
              op: 'plot',
              id: 'p1',
              zone: 'left',
              xDomain: [-3, 4.5],
              yDomain: [-2, 11],
              showGrid: true,
              funcs: [
                { id: 'f1', expr: 'x^2', label: 'y=x²', color: 'sky' },
                { id: 'f2', expr: '2x+3', label: 'y=2x+3', color: 'yellow' },
              ],
              marks: [
                { id: 'ptA', x: -1, y: 1, label: 'A(-1,1)', color: 'red', projectAxes: true },
                { id: 'ptB', x: 3, y: 9, label: 'B(3,9)', color: 'emerald', projectAxes: true },
              ],
            },
            { op: 'line', id: 's1', text: '令兩式 $y$ 相等，解聯立：', color: 'white' },
          ],
        },
        {
          say: '[[@s2]] 把兩條式子連起來寫成 $x^2 = 2x + 3$，全部移到左邊變號整理成等於零。',
          emo: 'explain',
          board: [
            {
              op: 'eq',
              id: 's2',
              lhs: [{ tex: 'x^2' }],
              rhs: [
                { tex: '2x', color: 'sky', moveTo: 'left', flippedTex: '-2x' },
                { tex: '+3', color: 'yellow', moveTo: 'left', flippedTex: '-3' },
              ],
              note: '移項變號',
            },
          ],
        },
        {
          say: '[[@cr1]] 接著用十字交乘分解，$x^2$ 拆成 $x$ 和 $x$，$-3$ 拆成 $-3$ 和 $+1$，交叉剛好湊出 $-2x$。',
          emo: 'think',
          board: [
            { op: 'cross', id: 'cr1', left: ['x', 'x'], right: ['-3', '+1'], check: 'x - 3x = -2x', result: '(x-3)(x+1)=0' },
          ],
        },
        {
          say: '算出 $x = -1$ 或 $3$！你看左圖的 [[@ptA]] A 點和 [[@ptB]] B 點，[[@ans]] 交點座標就對上了！',
          emo: 'happy',
          board: [
            { op: 'point', target: 'ptA' },
            { op: 'point', target: 'ptB' },
            { op: 'answer', id: 'ans', text: '交點為 $(-1, 1)$ 與 $(3, 9)$' },
            { op: 'tip', text: '圖形交點就是兩式聯立的實數解' },
          ],
        },
      ],
    },
  },
  {
    id: 'math-algebra',
    subject: '數學',
    label: '移項消去與十字交乘',
    summary: '分色飛越移項變號 (eq) ＋ 同類項消去 ＋ 十字交乘',
    raw: {
      title: '一元二次方程式解法',
      beats: [
        {
          say: '[[@e1]] 這題兩邊都有二次項和常數，我們把右邊這三項分別移到左邊，記得過等號全部都要變號！',
          emo: 'explain',
          board: [
            { op: 'title', id: 't1', text: '解 $2x^2+3x-5 = x^2+4x+1$' },
            {
              op: 'eq',
              id: 'e1',
              lhs: [{ tex: '2x^2' }, { tex: '+3x' }, { tex: '-5' }],
              rhs: [
                { tex: 'x^2', color: 'sky', moveTo: 'left', flippedTex: '-x^2' },
                { tex: '+4x', color: 'yellow', moveTo: 'left', flippedTex: '-4x' },
                { tex: '+1', color: 'red', moveTo: 'left', flippedTex: '-1' },
              ],
              note: '移項變號',
            },
          ],
        },
        {
          say: '[[@w1]] 小心很多人常把 $+1$ 直接抄過來忘了變號！[[@e3]] 正確合起來應該是 $x^2 - x - 6 = 0$。',
          emo: 'surprised',
          board: [
            { op: 'note', id: 'w1', text: '常見錯誤：常數寫成 $-5 + 1 = -4$' },
            { op: 'mark', target: 'w1', style: 'cross-out', color: 'red' },
            { op: 'line', id: 'e3', text: '$x^2 - x - 6 = 0$', color: 'yellow' },
            { op: 'mark', target: 'e3', style: 'circle', color: 'yellow' },
          ],
        },
        {
          say: '[[@cr1]] 現在標準式出來了，畫十字交乘：$-6$ 拆成 $-3$ 配 $+2$，交叉相乘正好等於 $-x$。',
          emo: 'explain',
          board: [
            { op: 'cross', id: 'cr1', left: ['x', 'x'], right: ['-3', '+2'], check: '2x - 3x = -x', result: '(x-3)(x+2)=0' },
          ],
        },
        {
          say: '[[@ans]] 所以兩根是 $x = 3$ 或 $x = -2$，記得可以代回原式驗算一次。',
          emo: 'happy',
          board: [
            { op: 'answer', id: 'ans', text: '$x = 3$ 或 $x = -2$' },
            { op: 'tip', text: '移項必變號，歸零後再因式分解' },
          ],
        },
      ],
    },
  },
  {
    id: 'math-geometry',
    subject: '數學',
    label: '直角三角形外心與輔助線',
    summary: '幾何圖形逐筆描繪 (figure) ＋ 虛線輔助線揭示 ＋ 外接圓半徑推導',
    raw: {
      title: '直角三角形的外心位置',
      beats: [
        {
          say: '[[@g1]] 我們看這個兩股長 $6$ 跟 $8$ 的直角三角形 $ABC$。[[@s1]] 先用畢氏定理算出斜邊 $AC$ 的長度。',
          emo: 'explain',
          board: [
            { op: 'title', id: 't1', text: '直角 $\\triangle ABC$ 的外心與半徑' },
            {
              op: 'visual',
              id: 'g1',
              zone: 'left',
              visual: {
                type: 'figure',
                figure: {
                  points: [
                    { name: 'A', x: 0, y: 6, showCoord: true },
                    { name: 'B', x: 0, y: 0, showCoord: true },
                    { name: 'C', x: 8, y: 0, showCoord: true },
                    { name: 'O', x: 4, y: 3, label: 'O(4,3)' },
                  ],
                  polygons: [{ vertices: ['A', 'B', 'C'] }],
                  circles: [{ center: 'O', through: 'A' }],
                  segments: [
                    { from: 'O', to: 'A', dashed: true },
                    { from: 'O', to: 'B', dashed: true },
                    { from: 'O', to: 'C', dashed: true },
                  ],
                  rightAngles: [{ at: 'B', from: 'A', to: 'C' }],
                  segLabels: [
                    { on: 'A-B', text: '6' },
                    { on: 'B-C', text: '8' },
                    { on: 'A-C', text: '10' },
                  ],
                  showAxes: true,
                },
              },
            },
            { op: 'line', id: 's1', text: '斜邊 $\\overline{AC} = \\sqrt{6^2 + 8^2} = 10$', color: 'sky' },
          ],
        },
        {
          say: '[[@s2]] 因為圓周角 $90^\\circ$ 所對的弦一定就是直徑，[[@m_s2]] 所以外接圓的圓心 $O$ 剛好落在斜邊 $AC$ 的正中央！',
          emo: 'explain',
          board: [
            { op: 'line', id: 's2', text: '$\\angle B = 90^\\circ \\Rightarrow$ 斜邊 $\\overline{AC}$ 為外接圓直徑', color: 'yellow' },
            { op: 'mark', id: 'm_s2', target: 's2', style: 'highlight', color: 'yellow' },
          ],
        },
        {
          say: '[[@s3]] 看看左邊三條虛線半徑 $OA、OB、OC$，通通等於斜邊的一半。[[@ans]] 外心在 $(4, 3)$，外接圓半徑是 $5$！',
          emo: 'happy',
          board: [
            { op: 'line', id: 's3', text: '中點 $O = (\\frac{0+8}{2}, \\frac{6+0}{2}) = (4, 3)$', color: 'white' },
            { op: 'line', id: 's4', text: '外接圓半徑 $R = \\overline{OA} = \\overline{OB} = \\overline{OC} = 5$', color: 'emerald' },
            { op: 'answer', id: 'ans', text: '外心 $O(4, 3)$，半徑 $R = 5$' },
            { op: 'tip', text: '直角三角形：外心＝斜邊中點，R＝斜邊/2' },
          ],
        },
      ],
    },
  },
  {
    id: 'physics-gas-pressure',
    subject: '理化',
    label: '氣體壓力的微觀碰撞',
    summary: '長條器壁 (wall) ＋ 氣體分子飛越碰撞反彈 (bounce) ＋ 撞擊波紋與施力箭頭',
    raw: {
      title: '氣體壓力的微觀本質',
      beats: [
        {
          say: '[[@v1]] 容器裡有無數個高速亂竄的氣體分子，[[@l1]] 我們把單一分子飛過去撞擊右邊器壁的瞬間放大來看。',
          emo: 'explain',
          board: [
            { op: 'title', id: 't1', text: '氣體壓力的微觀本質' },
            {
              op: 'vector',
              id: 'v1',
              zone: 'left',
              bodies: [
                { id: 'mol1', x: 18, y: 50, shape: 'ball', label: '氣體分子', color: 'sky', toX: 64, toY: 50, bounce: true },
                { id: 'wall1', x: 70, y: 50, shape: 'wall', label: '器壁', color: 'white' },
              ],
              trajectories: [
                { id: 'path1', points: [[18, 50], [64, 50]], dashed: true, color: 'yellow', label: '碰撞軌跡' },
              ],
              arrows: [
                { id: 'f_wall', body: 'wall1', dx: 20, dy: 0, label: '正向推力 F', color: 'red' },
              ],
            },
            { op: 'line', id: 'l1', text: '氣體分子具有質量與速度 $v$', color: 'white' },
            { op: 'line', id: 'l2', text: '撞擊器壁反彈 $\\rightarrow$ 給予器壁推力 $F$', color: 'yellow' },
          ],
        },
        {
          say: '[[@l3]] 當單位面積內，分子撞擊越頻繁、或撞擊力道越大，[[@m3]] 器壁感受到的壓力就越大！',
          emo: 'explain',
          board: [
            { op: 'line', id: 'l3', text: '碰撞頻率與力道 $\\rightarrow$ 決定壓力大小', color: 'emerald' },
            { op: 'mark', id: 'm3', target: 'l3', style: 'highlight', color: 'emerald' },
          ],
        },
        {
          say: '[[@v2]] 把鏡頭拉遠到巨觀世界：無數個氣體分子連續撞擊器壁，[[@ans]] 所有小推力彙整成一個大推力，就是壓力 $P = \\frac{F}{A}$！',
          emo: 'happy',
          board: [
            { op: 'clear', keep: ['t1', 'l1', 'l2', 'l3', 'm3'] },
            {
              op: 'vector',
              id: 'v2',
              zone: 'left',
              zoomOut: true,
              bodies: [
                { id: 'wall2', x: 52, y: 50, shape: 'wall', label: '器壁（巨觀）', color: 'white' },
              ],
              swarm: {
                count: 12,
                fromX: 12,
                toX: 48,
                yRange: [20, 80],
                color: 'sky',
                arrowColor: 'yellow',
                sumLabel: '總推力 ΣF',
                sumColor: 'red',
              },
            },
            { op: 'answer', id: 'ans', text: '微觀連續撞擊 $\\Rightarrow$ 巨觀壓力 $P = \\frac{F}{A}$' },
            { op: 'tip', text: '溫度高或體積小 $\\rightarrow$ 撞更兇、壓力變大' },
          ],
        },
      ],
    },
  },
  {
    id: 'bio-adrenaline',
    subject: '生物',
    label: '神經與內分泌聯動（腎上腺素）',
    summary: '動態因果流程鏈 (flow) ＋ 流動訊號線 ＋ 生理效應標籤',
    raw: {
      title: '生物學的超級賽亞人',
      beats: [
        {
          say: '[[@fl1]] 當遇到強烈危機時，大腦會立刻啟動自主神經，[[@l1]] 讓交感神經興奮，接著刺激腎上腺髓質分泌大量腎上腺素。',
          emo: 'explain',
          board: [
            { op: 'title', id: 't1', text: '緊急應變：交感神經 ＋ 腎上腺素' },
            {
              op: 'flow',
              id: 'fl1',
              zone: 'left',
              layout: 'vertical',
              nodes: [
                { label: '強烈情緒（危機／憤怒）', color: 'yellow' },
                { label: '交感神經興奮', badge: '自主神經', color: 'sky' },
                { label: '腎上腺髓質分泌激素', badge: '內分泌', color: 'red' },
              ],
              effects: [
                { label: '心跳加快', color: 'red' },
                { label: '血壓上升', color: 'yellow' },
                { label: '肌肉充血', color: 'emerald' },
              ],
            },
            { op: 'line', id: 'l1', text: '1. 交感神經快速啟動應變', color: 'sky' },
            { op: 'line', id: 'l2', text: '2. 腎上腺素放大並延長戰力', color: 'yellow' },
          ],
        },
        {
          say: '[[@l3]] 血液會集中到骨骼肌、心跳加快且血壓上升，讓身體進入最佳戰鬥狀態！',
          emo: 'explain',
          board: [
            { op: 'line', id: 'l3', text: '3. 血液集中至骨骼肌準備戰鬥', color: 'emerald' },
            { op: 'mark', target: 'l3', style: 'highlight', color: 'emerald' },
          ],
        },
        {
          say: '[[@ans]] 這就是為什麼危機來臨時，人的反應與力量會瞬間爆發！',
          emo: 'happy',
          board: [
            { op: 'answer', id: 'ans', text: '神經（快）＋ 激素（久）聯手爆發' },
          ],
        },
      ],
    },
  },
  {
    id: 'physics-wave',
    subject: '理化',
    label: '橫波傳播與質點振動',
    summary: '連續前進波 (wave) ＋ 質點上下振動 ＋ 波長振幅標註',
    raw: {
      title: '波動與能量傳遞',
      beats: [
        {
          say: '[[@w1]] 注意看左邊的橫波動畫：波浪一直往右傳遞能量，[[@l1]] 但紅色的質點只會在原地上下振動，不會跟著跑走！',
          emo: 'explain',
          board: [
            { op: 'title', id: 't1', text: '橫波：波向右傳 vs 質點原地振動' },
            {
              op: 'wave',
              id: 'w1',
              zone: 'left',
              mode: 'transverse',
              wavelength: '波長 λ',
              amplitude: '振幅 A',
              speedLabel: '波速 v（能量向右）',
              color: 'sky',
            },
            { op: 'line', id: 'l1', text: '1. 介質只做原地上下簡諧振動', color: 'red' },
          ],
        },
        {
          say: '[[@l2]] 相鄰兩個波峰之間的距離就是波長 $\\lambda$，振幅 $A$ 則決定波攜帶的能量大小。',
          emo: 'explain',
          board: [
            { op: 'line', id: 'l2', text: '2. 能量與波形以波速 $v$ 向右傳遞', color: 'sky' },
            { op: 'mark', target: 'l2', style: 'underline', color: 'sky' },
          ],
        },
        {
          say: '[[@ans]] 記住：波傳遞的是能量，不是物質！',
          emo: 'happy',
          board: [
            { op: 'answer', id: 'ans', text: '波傳遞能量，介質不隨波遷移' },
            { op: 'tip', text: '波速 v = 頻率 f × 波長 λ' },
          ],
        },
      ],
    },
  },
  {
    id: 'english-tense-grammar',
    subject: '英文',
    label: '現在完成式與關係子句',
    summary: '時態時間軸 (timeline) ＋ 句構修飾箭頭 (grammar)',
    raw: {
      title: '英文時態與關係子句',
      beats: [
        {
          say: '[[@tl1]] 很多同學分不清過去式和現在完成式，看左邊的時間軸：過去式只停在過去一點，但現在完成式是從過去一路延續到現在！',
          emo: 'explain',
          board: [
            { op: 'title', id: 't1', text: '現在完成式 vs 關係子句' },
            {
              op: 'timeline',
              id: 'tl1',
              zone: 'left',
              nowPos: 72,
              span: { from: 26, to: 72, label: 'have lived（持續至今）', color: 'emerald' },
              events: [
                { label: 'Past 過去', sub: '3 years ago', pos: 26, color: 'sky' },
                { label: 'Now 現在', sub: 'still here', pos: 72, color: 'yellow' },
              ],
            },
            { op: 'line', id: 'l1', text: '1. 過去式 (V-ed)：動作在過去已結束', color: 'sky' },
            { op: 'line', id: 'l2', text: '2. 完成式 (have + p.p.)：從過去持續到現在', color: 'emerald' },
          ],
        },
        {
          say: '[[@gr1]] 再看關係子句：which I bought 是用來修飾前面的先行詞 the book，所以箭頭會回指它！',
          emo: 'explain',
          board: [
            { op: 'clear', keep: ['t1', 'l1', 'l2'] },
            {
              op: 'grammar',
              id: 'gr1',
              zone: 'left',
              tokens: [
                { text: 'I', role: '主詞 S', color: 'sky' },
                { text: 'read', role: '動詞 V', color: 'red' },
                { text: 'the book', role: '先行詞 O', color: 'yellow' },
                { text: 'which I bought', role: '關係子句', color: 'emerald', modTarget: 2 },
              ],
              note: '關係子句回指修飾先行詞',
              result: 'I read the book [which I bought].',
            },
          ],
        },
        {
          say: '[[@ans]] 把時態軸跟修飾箭頭記起來，長難句一眼就能看懂！',
          emo: 'happy',
          board: [
            { op: 'answer', id: 'ans', text: 'have + p.p. 連到現在；關代回指先行詞' },
            { op: 'tip', text: '看到 since / for 常配現在完成式' },
          ],
        },
      ],
    },
  },
  {
    id: 'chinese-classical',
    subject: '國文',
    label: '文言倒裝句與古今異義',
    summary: '賓語提前移位還原 (grammar) ＋ 古今詞義對照 (compare)',
    raw: {
      title: '文言文倒裝與古今異義',
      beats: [
        {
          say: '[[@gr1]] 讀《陋室銘》的「何陋之有」時，其實是把賓語「何陋」提前了！「之」只是倒裝的語氣助詞，還原回來就是「有何陋」？',
          emo: 'explain',
          board: [
            { op: 'title', id: 't1', text: '文言密碼：倒裝還原 ＆ 古今異義' },
            {
              op: 'grammar',
              id: 'gr1',
              zone: 'left',
              tokens: [
                { text: '何陋', role: '賓語(提前)', color: 'yellow', moveTo: 2 },
                { text: '之', role: '助詞(無義)', color: 'white' },
                { text: '有', role: '謂語(動詞)', color: 'sky' },
              ],
              note: '「之」作賓語提前標誌，還原移到動詞後',
              result: '有何陋？（有什麼簡陋的呢？）',
            },
            { op: 'line', id: 'l1', text: '1. 遇到「……之有」先找倒裝賓語', color: 'yellow' },
          ],
        },
        {
          say: '[[@cp1]] 另外古文裡很多字跟現在意思不同，例如「走」在古時候是快跑，「湯」是指熱水，千萬別用白話文直覺去猜！',
          emo: 'explain',
          board: [
            { op: 'clear', keep: ['t1', 'l1'] },
            {
              op: 'compare',
              id: 'cp1',
              zone: 'left',
              leftTitle: '古義（文言文）',
              rightTitle: '今義（現代白話）',
              pairs: [
                { left: '走（快跑、逃跑）', right: '步行、走路', note: '如「兒童急走追黃蝶」', color: 'sky' },
                { left: '湯（熱水、開水）', right: '食物煮的湯汁', note: '如「赴湯蹈火」', color: 'yellow' },
              ],
            },
            { op: 'line', id: 'l2', text: '2. 古今異義詞須依上下文與典故判斷', color: 'sky' },
          ],
        },
        {
          say: '[[@ans]] 掌握倒裝還原跟古今異義，文言文閱讀就會順非常多！',
          emo: 'happy',
          board: [
            { op: 'answer', id: 'ans', text: '倒裝看「之／是」；詞義別望文生義' },
            { op: 'tip', text: '何陋之有 ＝ 有何陋；走 ＝ 跑' },
          ],
        },
      ],
    },
  },
]

export function getPresetScripts(): (BoardPreset & { script: Script })[] {
  return BOARD_PRESETS.map(p => ({
    ...p,
    script: cleanScript(p.raw, 'standard')!,
  }))
}

const RAW_POOL = [
  ...poolMath,
  ...poolScience,
  ...poolBiology,
  ...poolEarth,
  ...poolEnglish,
  ...poolChinese,
] as BoardPreset[]

export function getPoolScripts(): (BoardPreset & { script: Script })[] {
  return RAW_POOL.map(p => {
    const script = cleanScript(p.raw, 'standard')
    return script ? { ...p, script } : null
  }).filter((x): x is BoardPreset & { script: Script } => !!x)
}

export function getAllLabScripts(): (BoardPreset & { script: Script; isPool?: boolean })[] {
  const core = getPresetScripts()
  const pool = getPoolScripts().map(p => ({ ...p, isPool: true }))
  return [...core, ...pool].map(p => (p.subject === '數學' ? { ...p, script: markSegments(p.script) } : p))
}
