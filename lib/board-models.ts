// 構造與地形模型的目錄（純資料＋純函式）：有哪些模型、哪些部位、每個部位的說明。
// 圖由 components/teacher/AnimatedModels.tsx 畫；AI 只能選模型、模式和要標的部位，不能自己畫構造。

export type ModelPart = { id: string; name: string; info: string; modes?: string[] }
export type ModelDef = { title: string; subjects: string[]; use: string; modes?: Record<string, string>; parts: ModelPart[] }

export const MODELS = {
  cell: {
    title: '細胞構造', subjects: ['生物'], use: '細胞構造、動植物細胞比較',
    modes: { animal: '動物細胞', plant: '植物細胞' },
    parts: [
      { id: 'membrane', name: '細胞膜', info: '控制物質進出細胞' },
      { id: 'cytoplasm', name: '細胞質', info: '膠狀，含有各種胞器，多數代謝在這裡進行' },
      { id: 'nucleus', name: '細胞核', info: '含有遺傳物質，是細胞的生命中樞' },
      { id: 'mito', name: '粒線體', info: '進行呼吸作用，產生能量' },
      { id: 'vacuole', name: '液胞', info: '儲存水分、養分和廢物；成熟植物細胞的液胞很大' },
      { id: 'wall', name: '細胞壁', info: '在細胞膜外，由纖維素構成，支持和保護', modes: ['plant'] },
      { id: 'chloro', name: '葉綠體', info: '含葉綠素，進行光合作用', modes: ['plant'] },
    ],
  },
  heart: {
    title: '心臟與血液循環', subjects: ['生物'], use: '心臟構造、體循環與肺循環、充氧血與缺氧血（用詞就用這兩個）',
    modes: { all: '全部循環', pulmonary: '肺循環', systemic: '體循環' },
    parts: [
      { id: 'ra', name: '右心房', info: '接收大靜脈送回來的缺氧血' },
      { id: 'rv', name: '右心室', info: '把缺氧血壓進肺動脈' },
      { id: 'la', name: '左心房', info: '接收肺靜脈送回來的充氧血' },
      { id: 'lv', name: '左心室', info: '肌肉壁最厚，把充氧血壓進主動脈送到全身' },
      { id: 'pa', name: '肺動脈', info: '離開心臟的是動脈，但裡面是缺氧血' },
      { id: 'pv', name: '肺靜脈', info: '回到心臟的是靜脈，但裡面是充氧血' },
      { id: 'aorta', name: '主動脈', info: '把充氧血送往全身' },
      { id: 'vena', name: '大靜脈', info: '把全身的缺氧血送回右心房' },
      { id: 'lungs', name: '肺', info: '微血管和肺泡交換氣體：得到氧、排出二氧化碳' },
      { id: 'body', name: '全身', info: '微血管和組織細胞交換物質：送出氧和養分、帶走廢物' },
    ],
  },
  digest: {
    title: '消化系統', subjects: ['生物'], use: '食物經過的路徑、消化腺',
    parts: [
      { id: 'mouth', name: '口腔', info: '咀嚼；唾液中的酵素開始分解澱粉' },
      { id: 'esoph', name: '食道', info: '靠肌肉蠕動把食物送到胃' },
      { id: 'stomach', name: '胃', info: '胃液含鹽酸和酵素，開始分解蛋白質' },
      { id: 'liver', name: '肝臟', info: '製造膽汁；食物不會經過這裡' },
      { id: 'gall', name: '膽囊', info: '儲存膽汁；膽汁不含酵素，能把脂質乳化成小油滴' },
      { id: 'pancreas', name: '胰臟', info: '胰液能分解澱粉、蛋白質和脂質；食物不會經過這裡' },
      { id: 'small', name: '小腸', info: '消化和吸收養分的主要場所，內壁有絨毛' },
      { id: 'large', name: '大腸', info: '吸收剩下的水分，形成糞便' },
      { id: 'anus', name: '肛門', info: '排出糞便' },
    ],
  },
  breath: {
    title: '呼吸運動', subjects: ['生物'], use: '吸氣呼氣時橫膈、肋骨、胸腔的變化（可以拖）',
    parts: [
      { id: 'trachea', name: '氣管', info: '空氣進出的通道，內壁黏液和纖毛能清除異物' },
      { id: 'lung', name: '肺', info: '本身沒有肌肉，跟著胸腔變大變小；肺泡進行氣體交換' },
      { id: 'rib', name: '肋骨', info: '吸氣時上舉，呼氣時下降' },
      { id: 'diaphragm', name: '橫膈', info: '吸氣時收縮下降，呼氣時舒張上升' },
    ],
  },
  reflex: {
    title: '反射的神經傳導', subjects: ['生物'], use: '不經大腦決定的反射，例如碰到燙的東西縮手；由大腦決定的動作用 voluntary',
    parts: [
      { id: 'receptor', name: '受器', info: '皮膚感受到燙的刺激' },
      { id: 'sensory', name: '感覺神經', info: '把訊息從受器傳到脊髓' },
      { id: 'cord', name: '脊髓', info: '這個反射的中樞，直接下命令，不用等大腦' },
      { id: 'motor', name: '運動神經', info: '把命令從脊髓傳到動器' },
      { id: 'effector', name: '動器', info: '手臂肌肉收縮，把手縮回來' },
      { id: 'brain', name: '大腦', info: '訊息也會傳上來，所以手縮回後才覺得燙' },
    ],
  },
  voluntary: {
    title: '有意識反應的神經傳導', subjects: ['生物'], use: '由大腦決定的反應，例如看到球伸手去接、看到紅燈停下來',
    parts: [
      { id: 'receptor', name: '受器', info: '接受刺激，例如眼睛看到、耳朵聽到' },
      { id: 'sensory', name: '感覺神經', info: '把訊息傳向中樞神經' },
      { id: 'brain', name: '大腦', info: '產生感覺、做判斷，再下命令' },
      { id: 'cord', name: '脊髓', info: '在大腦和脖子以下的身體之間傳遞訊息' },
      { id: 'motor', name: '運動神經', info: '把命令傳到動器' },
      { id: 'effector', name: '動器', info: '表現反應，例如肌肉收縮、腺體分泌' },
    ],
  },
  front: {
    title: '鋒面', subjects: ['地科', '地理'], use: '冷鋒、暖鋒的剖面、雲雨和氣團移動',
    modes: { cold: '冷鋒', warm: '暖鋒' },
    parts: [
      { id: 'cold', name: '冷空氣', info: '密度大，總是在暖空氣下面' },
      { id: 'warm', name: '暖空氣', info: '密度小，沿著鋒面往上爬升' },
      { id: 'surface', name: '鋒面', info: '冷、暖氣團的交界面，向冷空氣那邊傾斜' },
      { id: 'cloud', name: '雲', info: '暖空氣上升、膨脹降溫，水氣凝結成雲' },
      { id: 'rain', name: '降水', info: '冷鋒坡度陡，雨區窄、雨勢較大；暖鋒坡度緩，雨區廣、雨勢較小' },
    ],
  },
  orographic: {
    title: '地形雨與焚風', subjects: ['地科', '地理'], use: '迎風坡多雨、背風坡乾燥、焚風',
    parts: [
      { id: 'moist', name: '潮溼氣流', info: '從海上吹來，含有大量水氣' },
      { id: 'windward', name: '迎風坡', info: '氣流被山抬升、降溫，水氣凝結' },
      { id: 'cloud', name: '雲和地形雨', info: '水氣在迎風坡凝結降雨' },
      { id: 'leeward', name: '背風坡', info: '氣流下沉，少雨，又稱雨影區' },
      { id: 'foehn', name: '焚風', info: '下沉的空氣壓縮增溫，變得又乾又熱' },
    ],
  },
  breeze: {
    title: '海陸風', subjects: ['地科', '地理'], use: '海風、陸風的成因與對流（季風的道理相同、範圍更大）',
    modes: { day: '白天海風', night: '夜晚陸風' },
    parts: [
      { id: 'land', name: '陸地', info: '比熱小，白天升溫快，夜晚降溫也快' },
      { id: 'sea', name: '海洋', info: '比熱大，溫度變化慢' },
      { id: 'wind', name: '地面的風', info: '從氣壓高的地方吹向氣壓低的地方' },
      { id: 'rise', name: '上升氣流', info: '比較熱的那邊空氣上升，地面氣壓較低' },
      { id: 'sink', name: '下沉氣流', info: '比較冷的那邊空氣下沉，地面氣壓較高' },
    ],
  },
  pressure: {
    title: '高氣壓與低氣壓（北半球）', subjects: ['地科', '地理'], use: '高低氣壓的旋轉方向、垂直氣流與天氣',
    modes: { low: '低氣壓', high: '高氣壓' },
    parts: [
      { id: 'center', name: '氣壓中心', info: '低氣壓中心比四周低，高氣壓中心比四周高' },
      { id: 'spiral', name: '地面氣流', info: '北半球：低氣壓逆時針吹入，高氣壓順時針吹出' },
      { id: 'vertical', name: '垂直氣流', info: '低氣壓上升，高氣壓下沉' },
      { id: 'sky', name: '天氣', info: '低氣壓易成雲降雨，高氣壓天氣晴朗' },
    ],
  },
  plate: {
    title: '板塊邊界', subjects: ['地科', '地理'], use: '聚合、張裂、錯動邊界的地形與地震火山',
    modes: { subduct: '聚合（隱沒）', collide: '聚合（碰撞）', diverge: '張裂', transform: '錯動' },
    parts: [
      { id: 'trench', name: '海溝', info: '海洋板塊往下隱沒的地方，海底特別深', modes: ['subduct'] },
      { id: 'slab', name: '隱沒的板塊', info: '密度較大的海洋板塊插到另一塊下面，沿線常有地震', modes: ['subduct'] },
      { id: 'volcano', name: '火山', info: '隱沒帶上方產生岩漿，上升噴出形成火山', modes: ['subduct'] },
      { id: 'mountain', name: '褶皺山脈', info: '兩塊大陸板塊互相擠壓，岩層變形隆起，例如喜馬拉雅山', modes: ['collide'] },
      { id: 'ridge', name: '中洋脊', info: '岩漿湧出、冷卻成新的海洋地殼，離中洋脊越遠越老', modes: ['diverge'] },
      { id: 'magma', name: '岩漿', info: '從地函上升補進裂縫', modes: ['diverge'] },
      { id: 'fault', name: '轉形斷層', info: '兩塊板塊水平錯開，沒有火山，但常有地震', modes: ['transform'] },
    ],
  },
  contour: {
    title: '等高線與剖面', subjects: ['地理', '地科'], use: '等高線判讀、山峰稜線山谷鞍部、剖面圖（剖面線可以拖）',
    parts: [
      { id: 'peak', name: '山峰', info: '等高線封閉，越往內越高' },
      { id: 'saddle', name: '鞍部', info: '兩座山峰之間較低的地方' },
      { id: 'ridge', name: '稜線', info: '等高線向低處凸出' },
      { id: 'valley', name: '山谷', info: '等高線向高處凸出，常有河流' },
      { id: 'steep', name: '陡坡', info: '等高線越密，坡度越陡' },
    ],
  },
  river: {
    title: '河流地形', subjects: ['地理', '地科'], use: '上中下游的侵蝕與堆積地形、曲流',
    parts: [
      { id: 'gorge', name: 'V 形谷', info: '上游坡度陡、流速快，向下侵蝕成 V 形谷' },
      { id: 'fan', name: '沖積扇', info: '河流出山谷口，流速變慢，沙石堆成扇形' },
      { id: 'cut', name: '凹岸', info: '曲流外側流速快，侵蝕成陡岸' },
      { id: 'bar', name: '凸岸', info: '曲流內側流速慢，沙石堆積' },
      { id: 'oxbow', name: '牛軛湖', info: '曲流彎到截斷，舊河道留下來形成' },
      { id: 'delta', name: '三角洲', info: '河口流速變慢，泥沙堆積而成' },
    ],
  },
} satisfies Record<string, ModelDef>

export type ModelKind = keyof typeof MODELS
export const modelDef = (kind: ModelKind): ModelDef => MODELS[kind]
export const isModelKind = (v: unknown): v is ModelKind => typeof v === 'string' && Object.hasOwn(MODELS, v)

/** 這個模式下看得到的部位 */
export const modelParts = (kind: ModelKind, mode?: string): ModelPart[] =>
  modelDef(kind).parts.filter(p => !p.modes || (mode != null && p.modes.includes(mode)))
export const defaultMode = (kind: ModelKind): string | undefined => Object.keys(modelDef(kind).modes ?? {})[0]
/** 部位在黑板上的 id，給 mark／point 當目標 */
export const partId = (opId: string, part: string) => `${opId}-${part}`

/** 給 AI 的模型清單（只列這科用得到的） */
export function modelSpec(subject?: string): string {
  const list = (Object.keys(MODELS) as ModelKind[]).filter(k => !subject || modelDef(k).subjects.includes(subject))
  return list.map(k => {
    const d = modelDef(k)
    const modes = d.modes ? `；mode：${Object.entries(d.modes).map(([m, n]) => `${m}=${n}`).join('、')}` : ''
    return `  · ${k}（${d.use}）${modes}；部位：${d.parts.map(p => `${p.id}=${p.name}${p.modes ? `（限 ${p.modes.join('/')}）` : ''}`).join('、')}`
  }).join('\n')
}

// ── 等高線地形：x、y 都是 -3～3，回傳公尺 ──
export function terrain(x: number, y: number): number {
  const g = (cx: number, cy: number, sx: number, sy: number, h: number) => h * Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2)
  return g(-1.2, 0.5, 0.95, 1.0, 520) + g(1.35, 0.4, 0.95, 0.95, 400) + g(-1.75, -0.9, 0.42, 1.15, 210) + g(-0.55, -0.9, 0.42, 1.1, 190) + g(0, 0, 2.6, 2.3, 90)
}
/** 各部位在地形上的位置 */
export const TERRAIN_SPOTS: Record<string, [number, number]> = { peak: [-1.2, 0.48], saddle: [0.17, 0.3], ridge: [-1.82, -1.25], valley: [-1.16, -1.2], steep: [2.2, 0.75] }

/** marching squares：某個高度的等高線線段（地形坐標） */
export function contourSegments(level: number, n = 72): [number, number, number, number][] {
  const out: [number, number, number, number][] = []
  const at = (i: number) => -3 + (6 * i) / n
  const cut = (a: number, b: number, va: number, vb: number) => a + ((level - va) / (vb - va)) * (b - a)
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x0 = at(i), x1 = at(i + 1), y0 = at(j), y1 = at(j + 1)
    const a = terrain(x0, y0), b = terrain(x1, y0), c = terrain(x1, y1), d = terrain(x0, y1)
    const pts: [number, number][] = []
    if (a > level !== b > level) pts.push([cut(x0, x1, a, b), y0])
    if (b > level !== c > level) pts.push([x1, cut(y0, y1, b, c)])
    if (d > level !== c > level) pts.push([cut(x0, x1, d, c), y1])
    if (a > level !== d > level) pts.push([x0, cut(y0, y1, a, d)])
    for (let k = 0; k + 1 < pts.length; k += 2) out.push([...pts[k], ...pts[k + 1]])
  }
  return out
}
