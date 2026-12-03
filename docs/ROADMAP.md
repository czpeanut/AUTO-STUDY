# AUTO-STUDY 開發路線

社群影片導流 → 免登入檢測（填段考範圍，不確定就由學校＋年級推算）→ 弱點與前置缺口 → 專屬教材（紙本，定位符拍照批改）
→ 即時資料庫推薦下一步 → 線上虛擬老師「沂彥」以板書動畫講解、隨時發問、調整教法。

## 已定案（2026-11-29）

| 項目 | 決定 |
|---|---|
| 科目 | 五科全做。數學用題型（OLE-QS `pattern`）當能力單位；其他科 OLE-QS 還沒有題型，**暫用單元**，缺的見 `docs/BACKLOG.md` |
| 教材列印 | 家用 A4 自印＋館方印好寄出，兩種都支援；定位符要容忍家用印表機縮放（「符合頁面」約 94–97%） |
| 老師語音 | 先用 Gemini TTS（沿用 student-app `lib/speaking` 的串流與語音票做法）；之後換雲端 GPT-SoVITS |
| 虛擬老師 | 「沂彥」（立繪、聲音為使用者本人，可商用） |
| 檢測入口 | 免登入做完檢測；看完整報告時留 LINE 或手機 |
| 資料庫 | 與 student-app 共用 Supabase（東京），AUTO-STUDY 資料表一律 `as_` 前綴，不動 student-app 的表 |
| 部署 | Vercel，函式固定東京（hnd1） |

## 參考模組（都是唯讀，只複製不修改）

| 來源 | 拿什麼 |
|---|---|
| OLE-QS `data/export/` | 題目、單元、數學題型、各校歷屆段考卷（推算範圍） |
| Self-learning-sys | `lib/workbook.ts`（A4 mm 版面）、`lib/scan.ts`（定位符、頁碼條碼、劃記）、`lib/prereq.ts`（前置單元）、`lib/concept.ts`（圖解觀念卡）、`lib/readiness.ts`、`lib/exam.ts` |
| student-app | `lib/gemini.ts`、`components/MathText.tsx`、`GeometryFigure.tsx`、`SolutionView.tsx`、`lib/speaking/`（TTS 串流） |
| Teacher-manage | 板書 JSON 規格（左欄觀念／右欄算式或 SVG／速解、三色粉筆編碼）→ 改成時間軸動畫 |
| suit_dialogue（ZIP） | WebGL 網格變形角色、7 種情緒、眨眼、嘴型；拆成 React 元件 |
| test-output-sys | 模考分級表（A++～C）呈現方式 |

## 階段

### P0 地基（進行中）
- [x] Next.js 15＋React 19＋TypeScript＋Tailwind 專案骨架、Vitest
- [x] `scripts/build-bank.mjs`：五科題目池（`data/pool/`，不進版控）＋能力目錄＋**各校段考範圍統計**（`lib/data/school-scopes.json`）＋全台主流範圍（`lib/data/exam-scopes.json`）
- [x] `lib/exam-calendar.ts`（依日期推算下一次段考）、`lib/scope.ts`（學校 → 縣市 → 全台，三層退回）
- [x] `supabase/migrations/` 的 `as_` 資料表（使用者在 SQL Editor 執行）
- [x] 外觀採用 Light Crysis HUD（`docs/DESIGN.md`、`components/hud.tsx`）
- [x] 題庫附圖代理（短效簽章網址，`/api/bank/assets/...`）
- [x] 首頁：年級＋學校 → 推算各科段考範圍（P1 第一步）
- [x] `as_` 資料表已在 Supabase 建立（2026-11-29，13 張）
- [x] 系統名稱「學習計畫」（`lib/brand.ts`）
- [ ] 題目池改放 Supabase（`as_bank_questions`）或保留檔案：等 P1 量測函式大小再決定

### P1 導流入口與檢測（進行中）
- [x] 檢測引擎 `lib/placement.ts`（純函式）：依出題率挑目標題型 → 每題型一題 → 答錯追一層前置（數學）→ 準備度、弱點、前置缺口
- [x] `/api/placement`（開始／作答／結果／留資料），答案只在伺服器；免登入用 httpOnly cookie，資料庫只存雜湊
- [x] `/test/[id]`：作答、結果摘要（最弱 3 個）、留手機或 LINE 解鎖完整報告；寫入 `as_students`、`as_events`、`as_skill_state`、`as_prereq_gaps`，帶 utm 來源
- [ ] 濫用防護（同 IP 建立檢測的頻率限制）
- [x] **檢測 v2：混合式診斷模型**（2026-12，`docs/DIAGNOSIS.md`）：時間軸路由、三層節點、多階段定位＋DINA、先備推論、四象限信心度、秒猜／作答速度、迷思追問、BKT、考前不回溯＋考後修復清單。舊引擎 `lib/placement.ts` 留著當結果格式與選題工具
- [ ] 其他科的前置追溯（等 BACKLOG A3）
- 落地頁 → 年級＋學校（自動完成）→ 帶出推算範圍（可改）→ 自適應檢測約 15 題
- 每個範圍內能力先出一題標準題；錯了往前追一層前置（數學用 `prereq`，其他科用前一冊同主題單元）
- 結果頁：能力雷達、分級、專屬教材預覽；留聯絡方式後存進 `as_leads`／`as_students`

### P2 專屬教材 v2（核心，進行中）
- [x] 依檢測結果排小節（前置補強＋段考重點）、選題（不重複、依難度），`lib/workbook.ts`
- [x] 每節：觀念講解（圖解觀念卡＋常見錯誤）→ 例題分步詳解（答案與題庫比對）→ 題型關鍵題（分段步驟綁前置能力）
- [x] AI 內容快取 `as_concept_cards`、`as_solutions`；LaTeX 修補 `lib/mathify.ts`
- [x] A4 列印頁（定位符、頁碼條碼、作答區 mm 座標存回）、瀏覽器存 PDF；說明 `docs/WORKBOOK.md`
- [ ] 館方批次列印寄送後台、伺服器端 PDF
- 小節結構：觀念圖解 → 例題分步詳解 → **題型關鍵題**（作答欄分 ①②③ 步驟格，每一步對應一個前置能力）
- 排版：Paged.js 分頁＋伺服器端 KaTeX＋Playwright 輸出 PDF；定位符沿用 `scan.ts` 的 mm 座標
- 兩種出貨：學生下載 PDF 自印／館方批次列印寄出

### P3 拍照批改與即時推薦（完成）
- [x] 前端：定位符校正、頁碼條碼、劃記判讀、裁作答區（`lib/scan.ts`，Self-learning-sys 快照），找不到定位符改送整頁
- [x] AI 抄寫步驟、找第一個錯的步驟、分觀念錯／粗心；錯在綁了前置的步驟＝前置缺口（`lib/grading.ts`）
- [x] 寫入 `as_events`、`as_skill_state`、`as_prereq_gaps`（前置補強節答對 → resolved）、`as_scans`；手動修正選項
- [x] 下一步推薦（先補前置 → 看講解 → 下一節 → 重測）寫 `as_recommendations`，Supabase Realtime 廣播通知學生端（實測 2 秒內跨分頁更新）
- 實測：合成「手機倒拿、斜拍、光線不均」照片，校正、頁碼、劃記、AI 判讀全通
- 拍照 → 定位符校正 → 頁碼 → 劃記＋作答區裁切 → 對錯跟題庫答案比，AI 只判斷錯在哪一步、缺哪個前置
- 寫入 `as_events`，更新 `as_skill_state`、`as_prereq_gaps`，產生 `as_recommendations`
- Supabase Realtime 推給學生端：「接下來練第 X 節」；前置缺口排進下一份教材與線上補課

### P4 虛擬老師與板書動畫（完成）
- [x] `components/teacher/yiyan-engine.js`：suit_dialogue 的 WebGL 引擎原樣包成工廠函式（網格變形、7 種情緒、眨眼、依音量動嘴）；素材在 `public/teacher/`
- [x] 板書腳本（`lib/board.ts`）：旁白＋表情＋板書動作（標題／白黃粉筆算式／小字／紅框答案／速解／圖解），答案要等於題庫答案
- [x] 黑板（`components/teacher/Chalkboard.tsx`）：三色粉筆、由左到右描出來，跟著語音時間寫
- [x] 語音：Gemini TTS（`gemini-3.8-flash-tts`、Charon），只給已留資料的學生用、有頻率限制
- [x] `/lesson/[教材]/[題號]`（`?mode=prereq` 先補前置），標準講法快取在 `as_solutions.board`，開場依批改結果個人化
- `<Teacher>`：suit_dialogue 引擎拆成元件（情緒標記、嘴型、眨眼）
- 板書腳本 JSON：每句旁白對應板書動作（寫字、畫線、框重點、SVG 圖），筆畫動畫，與 TTS 時間軸同步
- 中文筆順用 Hanzi Writer，算式與圖形用 SVG 路徑逐筆描繪

### P5 隨時發問與調整教法（完成）
- [x] 「這段我不懂」／打字發問 → 換教法重講（換個說法／用圖解／先補前置），依這位學生各教法的聽懂率挑（`lib/tutor-policy.ts`）
- [x] 「懂了／還是不懂」記到 `as_teaching_prefs`；對話存 `as_tutor_sessions`、`as_tutor_turns`，事件存 `as_events`
- 「我不懂」或打字／說話 → 暫停 → 判斷卡在哪一步 → 換說法／換圖解／退回前置
- 記錄有效教法（`as_teaching_prefs`），下次優先使用

### P6 學生主頁與營運（完成第一版）
- [x] `/me` 學生主頁：下一步、專屬教材進度、最需要加強的題型、前置缺口、檢測紀錄、再測一次；頁首「我的學習計畫」
- [x] 教材一產生就推「寫第 1、2 節」，批改後更新
- [x] 館方寄送清單 `/admin/mail`（暫用 `AS_ADMIN_CODE` 通行碼）：列印、標記已寄出
- [x] 頻率限制：檢測（每 IP 每小時 12 次）、發問、語音
- [ ] 家長報告與 LINE 通知（等 LINE 官方帳號，BACKLOG B5）
- [ ] 後台改 Google 登入＋白名單
- 家長報告、LINE 通知、轉換追蹤
