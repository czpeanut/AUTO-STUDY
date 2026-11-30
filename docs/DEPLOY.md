# 部署（Vercel）

## 一次性設定

1. 先把程式合併進 `main`（Vercel 匯入時讀的是 `main`；`main` 只有 README 時會被認成 Other）。再到 Vercel → Add New Project → 匯入 `czpeanut/AUTO-STUDY`。`vercel.json` 已指定 `framework: nextjs`，Build／Install 指令都用預設。
2. 區域：`vercel.json` 已固定 `hnd1`（東京），跟 Supabase 同區，不要改。
3. Environment Variables（Production 與 Preview 都要）：

| 變數 | 必要 | 說明 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | 與 student-app 同一個 Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | publishable key（前端只用來收 Realtime 廣播） |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | secret key（只在伺服器；也用來衍生簽章金鑰） |
| `GEMINI_API_KEY` | ✅ | 教材講解、例題詳解、拍照判讀、沂彥講解與語音 |
| `OLEQS_SITE_CODE` | ✅ | 題庫附圖（OLE-QS 網站通行碼） |
| `AS_ADMIN_CODE` | 選用 | 館方寄送清單 `/admin/mail` 的通行碼；沒設就不能進後台 |
| `AS_GEMINI_MODEL`、`AS_TTS_MODEL`、`AS_TTS_VOICE` | 選用 | 覆寫模型（預設 `gemini-3.7-flash`、`gemini-3.8-flash-tts`、`Charon`） |

4. Supabase：`supabase/migrations/` 的 SQL 已在 2026-11-29 執行過（13 張 `as_` 表、`as-scans` bucket、Realtime）。之後有新的 migration 檔再到 SQL Editor 執行。

## 建置時會發生什麼

- `npm run build` 先跑 `prebuild`：找不到 `../OLE-QS` 時，從 GitHub 下載 OLE-QS 的匯出檔（`.cache/oleqs-export/`），產生題目池 `data/pool/`（約 116 MB、169,091 題）。
- 題目池會打包進讀題目的 API 函式，每支約 121 MB（Vercel 上限 250 MB）。
- 2026-11-29 用「乾淨 clone、沒有 OLE-QS 資料夾」實測：下載＋建置約 36 秒，產生的統計檔與 repo 一致。

## 部署後檢查（照順序點一次）

1. 首頁選年級、學校 → 出現推算範圍。
2. 開始檢測 → 做完 → 留手機或 LINE → 完整報告。
3. 「自己列印」→ 教材頁 → 列印頁出現 A4 頁面（第一次會準備講解，約 20–40 秒）。
4. 手機拍一頁寫好的教材 → 教材頁出現批改結果與「下一步」，LIVE 亮綠燈。
5. 點「沂彥講解」→ 開始上課，有聲音、嘴巴會動、黑板會寫。
6. `/me` 看得到這位學生；`/admin/mail` 用通行碼登入看得到寄送清單（有設 `AS_ADMIN_CODE` 時）。

## 已知限制

- 免登入：學生身分綁在瀏覽器 cookie（`as_anon`），換手機或清 cookie 就看不到。之後加 LINE／手機登入。
- 頻率限制是每個函式實例各自計數（記憶體），擋得住單一來源連續濫用，擋不住分散攻擊。
- 語音用 Gemini TTS（每段約 3–4 秒產生，播放時會先準備下一段）；沂彥本人聲線要等雲端 GPT-SoVITS（BACKLOG B1）。
