# 資料分隔與搬遷

AUTO-STUDY 暫時和 student-app 共用同一個 Supabase 專案（東京）。這份文件說明兩邊怎麼分開，以及之後怎麼整組搬到獨立專案。

## 分隔規則

| 項目 | AUTO-STUDY 的做法 | 和 student-app 的關係 |
|---|---|---|
| 資料表 | 一律 `as_` 前綴，每張表的註解寫「AUTO-STUDY」 | 沒有任何外鍵、觸發器、檢視表指向 student-app 的表；student-app 也沒有指向 `as_` |
| 函式 | `as_touch_updated_at()`（註解寫 AUTO-STUDY） | 不共用 |
| 檔案空間 | bucket `as-scans`（私有） | 不共用 |
| Realtime | 只把 `as_recommendations`、`as_skill_state` 加進 `supabase_realtime` 發布 | 發布清單是共用的，但各表獨立加入、可個別移除 |
| 主鍵 | 全部 uuid／自動編號，不借用 student-app 的 id | — |
| **登入帳號** | **共用 Supabase Auth**（唯一的共用處）。AUTO-STUDY 建帳號時一律：email 用 `@auto-study.local`（手機或 LINE 登入則照實際），`app_metadata.app = 'auto-study'` | student-app 用 `@student.local` 和 Google 白名單；兩邊靠 email 網域和 `app_metadata` 分得開 |

查證（2026-11-29，唯讀）：student-app 沒有掛在 `auth.users` 上的觸發器，不會因為 AUTO-STUDY 建帳號就自動產生 student-app 的學生資料；它的管理 API 只建立、修改、刪除自己 `students` 表記錄的帳號。

開發時要守的：
- 不在 `as_` 表加任何指向 student-app 表的外鍵；要關聯 student-app 的學生，存成普通文字欄位，不設外鍵。
- 不改 student-app 的表、函式、RLS 規則、bucket。
- 新增的資料庫物件一律 `as_`／`as-` 開頭，並在 migration 裡加註解。

## 整組搬遷到新專案（之後要做時）

AUTO-STUDY 的資料全在 `as_` 表、`as-scans` bucket 和 `app_metadata.app = 'auto-study'` 的帳號，可以只搬這三樣，不碰 student-app。

1. **新專案**：建好新的 Supabase 專案，在 SQL Editor 執行 `supabase/migrations/` 全部檔案（建出空的 `as_` 表）。
2. **資料表**（需要舊專案的資料庫連線字串，在 Project Settings → Database）：
   ```bash
   pg_dump "$OLD_DB_URL" --data-only --table='public.as_*' > as-data.sql
   psql "$NEW_DB_URL" -f as-data.sql
   ```
3. **登入帳號**：只匯出 AUTO-STUDY 的帳號（`auth.users` 裡 `raw_app_meta_data->>'app' = 'auto-study'`）再匯入新專案，id 保持不變，`as_students.auth_user_id` 就不用改。密碼雜湊會一起搬，學生不用重設密碼。
4. **照片**：把 `as-scans` bucket 的檔案複製到新專案同名 bucket（路徑不變）。
5. **切換**：Vercel 環境變數換成新專案的網址和金鑰、重新部署。
6. **清舊資料**（確認新專案正常後）：舊專案刪除 `as_` 表、`as_touch_updated_at()`、`as-scans` bucket、AUTO-STUDY 帳號。這一步要另外寫清除 SQL，先給使用者看過再執行。
