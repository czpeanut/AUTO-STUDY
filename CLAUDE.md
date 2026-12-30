# CLAUDE.md — AUTO-STUDY「學習計畫」自主學習系統

社群導流 → 免登入檢測 → 弱點與前置缺口 → 紙本專屬教材（定位符拍照批改）→ 即時推薦 → 虛擬老師「沂彥」板書動畫講解。
路線與定案在 `docs/ROADMAP.md`，缺的資料與服務在 `docs/BACKLOG.md`，先讀這兩份。

## 規則
- **一律用中文回覆**。介面文字要短。
- 技術棧：Next.js 15 App Router＋React 19＋TypeScript＋Tailwind（同 student-app）。Next 15 route handler 的 `params` 是 Promise。
- **參考 repo 全部唯讀**：OLE-QS、Self-learning-sys、student-app、Teacher-manage、test-output-sys 只複製、不修改、不推送。
- 題庫：`npm run bank` 讀 OLE-QS `data/export/` → `data/pool/`（不進版控）＋ `lib/data/*.json`（只有統計，進版控）。發現題目有錯，記下題目 id 告訴使用者，不改 OLE-QS；使用者同意停用的加進 `data/overlay/hold.json`（不抽、不講）。
- 題庫題每題必須顯示出處（`cite`，OLE-QS 授權條件）。
- **資料庫與 student-app 共用**：AUTO-STUDY 的資料表、函式、bucket 一律 `as_` 前綴；不改、不刪 student-app 的任何資料表。DDL 寫在 `supabase/migrations/`，由使用者在 SQL Editor 執行。不加任何指向 student-app 表的外鍵；建登入帳號一律標 `app_metadata.app = 'auto-study'`（規則與搬遷步驟見 `docs/DATA-SEPARATION.md`）。
- 金鑰只放 `.env.local`（已 gitignore），不印出、不 commit，不請使用者貼到對話裡。
- 能力單位（skill key）：數學 `<冊>_<單元>:<題型>`（例 `7-1_1-1:T07`）；其他科暫用單元 `<冊>_<單元>:U`，等 OLE-QS 補題型（BACKLOG A1）。國文、歷史、地理、公民各版本課次不同，單元帶版本：`7-1_康軒/第三課:U`。
- 段考範圍：`lib/scope.ts` 依「學校 → 縣市 → 全台」退回推算（`lib/data/scopes.json`，學校 id 是 `縣市|簡稱`）；段考日期 `lib/exam-calendar.ts`。
- **外觀：Light Crysis HUD**（`docs/DESIGN.md`）：樣式在 `app/globals.css`、元件在 `components/hud.tsx`，不用圓角、斜切卡片與按鈕、標題寫成「英文代號 // 中文」。新畫面一律用這些元件。
- 題庫附圖：不在 repo 裡，一律用 `lib/bank-sign.ts` 的 `assetUrl()` 產生短效簽章網址，經 `/api/bank/assets/...` 代理（`lib/oleqs.ts` 用 `OLEQS_SITE_CODE` 向 OLE-QS 網站取）；瀏覽器不直接連題庫網站。
- 對錯一律跟題庫答案比，AI 只判斷步驟與前置缺口。AI 產生的例題詳解，答案要等於題庫答案才用。
- 專屬教材（`docs/WORKBOOK.md`）：`lib/workbook.ts`（排小節、版面 mm 座標，與拍照批改共用）、`lib/workbook-server.ts`（選題、AI 準備與快取）、`components/WorkbookPrint.tsx`（列印頁）。AI 文字一律經 `lib/lesson.ts`／`lib/mathify.ts` 整理。
- 檢測（v2，`docs/DIAGNOSIS.md`）：`lib/exam-routing.ts`（時間軸路由）、`lib/diagnosis.ts`（DINA＋KST＋信心度，純函式）、`lib/diag-graph.ts`（建診斷圖；數學節點 `lib/data/diag-math.json` 由 `scripts/import-diag-pack.py` 產生）、`lib/diag-placement.ts`（狀態與轉舊格式）、`lib/placement-server.ts`（流程）。模擬驗證 `npx tsx scripts/simulate-diagnosis.ts 200`；參數改了要重跑並更新文件數字。
- 拍照批改：`lib/scan.ts`（快照，前端影像處理）→ `/api/workbooks/[id]/scan` → `lib/grade-server.ts`（AI 判讀步驟）＋`lib/grading.ts`（判分、前置缺口、推薦，純函式）。學生端即時更新用 Realtime broadcast（頻道 `feedTopic(studentId)`，只送 refresh，資料仍經 API）。
- 虛擬老師沂彥（`docs/PUPPET.md`）：自製動態立繪，`tools/puppet/build.py`（立繪拆成 21 層 → `public/teacher/live/`，不手改）、`lib/puppet.ts`（變形、物理、眼嘴形狀，純函式）、`lib/puppet-acting.ts`（演技：每種情緒一串輪流的小動作，純函式）、`components/teacher/puppet-engine.ts`（WebGL）、`voice.ts`（播音與嘴型分析）；新舊比較在 `/board-lab/teacher`。舊引擎 `components/teacher/yiyan-engine.js` 是 suit_dialogue 的移植（保持原樣，`<Teacher live={false}>`）。`Teacher.tsx`、`Chalkboard.tsx`、`components/LessonPlayer.tsx`；腳本 `lib/board.ts`、伺服器 `lib/tutor-server.ts`、換教法 `lib/tutor-policy.ts`、語音 `lib/tts-server.ts`（長度上限 `lib/speech-length.ts`，擋模型重複唸；模型可用 `AS_TTS_MODEL`／`AS_TTS_VOICE` 覆寫）、變速 `lib/time-stretch.ts`。板書跟語音同步：時鐘用語音實際播放位置（`Teacher.clock()`），`lib/speech-align.ts` 把波形停頓跟標點對齊，`lib/cue-match.ts` 替沒標 `[[@id]]` 的板書找旁白位置。
- 講解產生（`docs/LESSON.md`）：`lib/lesson-script.ts`（先解題比對題庫答案 → 寫稿 → 檢查 → 修一次 → 小考盲解）、`lib/board-check.ts`（數學與結構檢查，純函式）、`components/LessonExtras.tsx`（章節列、隨堂小考、課本筆記）、`components/teacher/BoardDiagram.tsx`（動作 → 動畫元件）。人體、細胞、天氣、地形模型（`model` 動作）：目錄 `lib/board-models.ts`、圖 `components/teacher/AnimatedModels.tsx`，構造由程式畫、AI 只選模型與部位。可轉動的立體圖形（`solid` 動作）：幾何 `lib/solid.ts`、畫面 `components/teacher/AnimatedSolid.tsx`；積木附圖用核對過的 `lib/data/cube-figures.json`，不採信 AI 讀圖。線段記號 $\overline{AB}$ 由 `lib/segments.ts` 統一補。新增板書動作要同時改 `lib/board.ts`、`BoardDiagram.tsx`、`tools/board-pregen/`；規格大改就換 `SCRIPT_KEY`；題目或答案改過由 `lib/question-fp.ts` 的指紋判斷，快取自動重做。測試站 `/board-lab`（`components/BoardLab.tsx`）：上傳題目、直接問兩個入口在最上面；一張照片多題由 `lib/photo-split.ts`（框、裁切，純函式）、`lib/photo-server.ts`（AI 找題目）、`components/PhotoPicker.tsx`（點選、調整）處理；示範模組與腳本編輯收在選單。
- 快照（不要單邊改）：`components/MathText.tsx`、`GeometryFigure.tsx`、`lib/gemini.ts`、`lib/latex-repair.ts`（student-app）；`components/ConceptCard.tsx`、`lib/concept.ts`、`lib/json.ts`、`lib/prereq.ts`、`lib/scan.ts`（Self-learning-sys）。
- 純函式放 `lib/`，改了跑 `npm test`。

## 驗證
`npx tsc --noEmit`、`npm run lint`、`npm test`、`npm run build`（Vercel build 會跑 ESLint，未使用的 import 會讓 build 失敗）
