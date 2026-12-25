# AUTO-STUDY 動態板書預產工具包 — Agent 交接指南

本工具包用於**離線批次預產高品質動態板書腳本（JSON）**，搭配系統現有的即時 Gemini 追問模式，形成「**高頻核心觀念 0 秒秒開 ＋ 冷門／追問即時生成**」的混合架構。

---

## 一、工具包檔案結構

```text
tools/board-pregen/
├── HANDOFF.md                 # 本交接文件（規格、SOP、品質標準）
├── board-script.schema.json   # 嚴格 JSON Schema（Structured Output / 靜態檢查用）
├── subject-specs.json         # 分科精簡規格與 Prompt 範本（避免單次塞太多模組導致 AI 選錯）
├── validate.mjs               # 零依賴 Node.js 驗證＋品質評分 CLI（0–100 分）
└── examples/
    └── sample-batch.json      # 數學／理化／英文標準範例批次檔
```

專案端相關核心檔案（供參考，**唯讀快照檔請勿修改**）：
- 腳本型別與清洗排程：`lib/board.ts`（`cleanScript`、`scheduleBeatOps`、`BOARD_SPEC`）
- 預設範例庫：`lib/board-presets.ts`（`/board-lab` 直接載入）
- 渲染元件：`components/teacher/Chalkboard.tsx`、`components/teacher/AnimatedVisual.tsx`、`components/teacher/AnimatedEquation.tsx`、`components/teacher/AnimatedModules.tsx`、`components/teacher/AnimatedLangModules.tsx`

---

## 二、15 種板書指令與動畫模組總覽

### A. 基礎文字與標註（cost = 1 或 0）
| `op` | cost | 用途 | 關鍵欄位 |
|---|---:|---|---|
| `title` | 1 | 板書主標題（≤12 字） | `id`, `text` |
| `line` | 1 | 算式或重點（數學用 `$...$`） | `id`, `text`, `color` (`white`/`yellow`/`sky`/`emerald`/`red`) |
| `note` | 1 | 小字補充（≤30 字） | `id`, `text` |
| `answer` | 1 | 紅框結論或最終答案 | `id`, `text` |
| `tip` | 0 | 右下角速解口訣（≤20 字） | `text` |
| `mark` | 0 | 對既有 `id` 掃螢光／底線／圈選／打叉 | `target`, `style` (`highlight`/`underline`/`circle`/`cross-out`), `color` |
| `point` | 0 | 光筆游標指向既有 `id` | `target` |
| `clear` | 0 | 局部清場，釋放 14 行預算給下一幕 | `keep?: string[]` |

課本方框 `card`（cost 2）：`kind`（`definition`／`theorem`／`formula`／`keypoint`／`mistake`）、`head`、`lines`（≤4 行）。
每段可加 `part`（章節：hook／concept／explore／analyze／example／solve／verify／mistake／summary）與 `quiz`（`q`, `options`, `answer`, `why`）；章節順序與寫法見 `docs/LESSON.md`。

### B. 數學專用動態模組
| `op` | cost | 用途 | 關鍵欄位 |
|---|---:|---|---|
| `eq` | 2 | **分色飛越移項變號**（解方程式必用） | `lhs`, `rhs`（每項含 `tex`, `color`, `moveTo`, `flippedTex`）, `note`, `result` |
| `derive` | 3 | **逐步推導**（一行一步、右邊寫理由） | `steps`（2–6 個 `tex`, `why`） |
| `plot` | 4 | **精算函數曲線與交點投影**；加 `param` 圖形會連續變化、學生可拖動 | `param` (`name`, `from`, `to`), `zone: "left"`, `xDomain`, `yDomain`, `showGrid`, `funcs`, `marks` (`projectAxes`) |
| `cross` | 4 | **十字交乘因式分解** | `left: [a, b]`, `right: [c, d]`, `check`, `result` |

### C. 理化／物理／化學／生物專用動態模組（預設 `zone: "left"`）
| `op` | cost | 用途 | 關鍵欄位 |
|---|---:|---|---|
| `motion` | 4 | **直線運動模擬**（小車與 v–t 圖同步，可拖時間） | `v0`, `a`, `duration`, `label` |
| `vector` | 4 | 受力、拋體、**器壁碰撞反彈**、**巨觀多粒子彙整** | `groundY`, `inclineAngle`, `zoomOut`, `bodies`（支援 `wall` 與 `toX/toY/bounce`）, `arrows`, `trajectories`, `swarm` |
| `flow` | 4 | **因果／機制／循環流程鏈**（生物生理、地科循環） | `layout` (`vertical`/`horizontal`/`cycle`), `nodes` (`label`, `badge`, `color`), `effects` |
| `wave` | 4 | **波動動畫**（橫波質點振動／縱波疏密／駐波） | `mode` (`transverse`/`longitudinal`/`standing`), `wavelength`, `amplitude`, `speedLabel` |
| `circuit` | 4 | **串聯／並聯動態電流流動** | `kind` (`series`/`parallel`), `voltage`, `current`, `parts` |
| `reaction` | 4 | **微觀粒子重組／半透膜擴散** | `mode` (`recombine`/`diffusion`), `left`, `right`, `note` |
| `optics` | 4 | **透鏡／面鏡三條主光線動態成像** | `kind` (`convex`/`concave`), `objDist`, `focal`, `objLabel`, `imgLabel`（像的名稱由程式算） |
| `balance` | 4 | **天平／槓桿力矩平衡** | `leftLabel`, `rightLabel`, `leftArm`, `rightArm`, `tilt` |
| `energy` | 4 | **動能／位能消長與守恆柱狀圖** | `items` (`label`, `from`, `to`, `color`), `totalLabel` |
| `model` | 4 | **人體、細胞、天氣、地形模型**（清單與部位在 `lib/board-models.ts`） | `kind`, `mode`, `focus`；部位用 `mark`／`point` 指 `<id>-<部位>` |
| `solid` | 4 | **可自由轉動的立體圖形**：長方體、角柱、角錐、圓柱、圓錐、積木；可攤成展開圖（`lib/solid.ts`） | `kind` 與尺寸, `labels`, `segs`, `faces`, `unfold`, `path`, `ends` |
| `thermo` | 4 | **相變化溫度-時間曲線**（含潛熱平台） | `mode` (`heating`/`cooling`), `substance`, `meltLabel`, `boilLabel` |

### D. 國文／英文專用動態模組（預設 `zone: "left"`）
| `op` | cost | 用途 | 關鍵欄位 |
|---|---:|---|---|
| `grammar` | 4 | **英文 S+V+O 修飾箭頭 / 文言倒裝移位還原** | `tokens` (`text`, `role`, `color`, `moveTo`, `modTarget`), `note`, `result` |
| `timeline` | 4 | **英文時態時間軸 / 國文朝代與起承轉合脈絡** | `nowPos`, `span` (`from`, `to`, `label`), `events` (`label`, `sub`, `pos`) |
| `compare` | 4 | **國文古今異義與修辭 / 英文易混淆字詞對照** | `leftTitle`, `rightTitle`, `pairs` (`left`, `right`, `note`, `color`) |

---

## 三、硬性規則（違反會被 `cleanScript` 截斷或丟棄）

1. **段數（`beats`）**：必須 **2–10 段**（最佳為 **3–5 段**），`beats.length < 2` 整份會被退回 `null`。
2. **旁白（`say`）**：每段去標記後 ≤ 160 字；**必須用一對一「你」**（不可用「各位同學」「大家」）。
3. **同畫面預算（`budget = 14`）**：
   - 每個一般文字 `op` 佔 **1**、`eq`／`card` 佔 **2**、`derive` 佔 **3**、圖表模組佔 **4**、`mark`/`point`/`clear`/`tip` 佔 **0**。
   - 超過 14 會被靜默丟棄！多幕講解務必用 `{"op":"clear","keep":["t1"]}` 清場釋放預算。
4. **單段上限**：每段內容型 `op`（`cost > 0`）**最多 4 個**，總 `board` 陣列最多 8 個。
5. **座標範圍**：
   - `vector` 場景座標為 `0..100`；碰撞器壁請用 `shape: "wall"` 搭配分子 `toX/toY/bounce: true`，巨觀碰撞請加 `zoomOut: true` + `swarm`。
   - `plot` 的 `expr` 僅支援安全數學表示式（如 `x^2`、`2*x+3`、`sin(x)`）。

---

## 四、另一個 Agent 的標準作業流程（SOP）

1. **挑選科目與主題**：從 `subject-specs.json` 讀取該科目對應的「精選模組子集」與 Prompt 範本（**不要**每次把全部 15 種模組都塞進 Prompt）。
2. **兩輪生成或生成＋自檢**：
   - 第一輪：依 `board-script.schema.json` 輸出 JSON（含 `subject`、`id`、`label`、`summary`、`raw` 或直接輸出 `{ title, beats }`）。
   - 第二輪（可選但強烈建議）：檢查每個主要圖表／算式是否都在 `say` 中有對應 `[[@id]]` 錨點、數字條列是否按 `1. 2. 3.` 順序排列。
3. **執行工具包驗證**：
   ```bash
   node tools/board-pregen/validate.mjs <你的輸出檔.json> --strict
   ```
   - 通過條件：`errors === 0` 且品質分數 `score >= 75`（滿分 100）。
   - 若失敗，依 `validate.mjs` 輸出的 `errors` / `warnings` 修正後重跑。
4. **整合進專案**：
   - 示範腳本可加入 `lib/board-presets.ts` 並在 `/board-lab` 實測，或存成 `data/board-pool/<subject>.json` 供前端／API 優先命中快取。
   - 最後於專案根目錄執行 `npx vitest run tests/unit/board-v4.test.ts` 確認 `cleanScript` 全部通過。
