# 交接：英語卷版本（A4）、國文題單元（A5）寫回 OLE-QS

給 OLE-QS 專案 agent。目的：把補標寫進 OLE-QS 的正本（Supabase），重新匯出 `data/export/`，
讓所有取用題庫的系統（AUTO-STUDY、Self-learning-sys、student-app 經網站 API）拿到同一份完整資料。

## 0. 原則

- **只改分類欄位**：`document.publisher`、`question.unit_publisher／unit_subject／unit_code／unit_title／unit_chapter`。
  不動題幹、選項、答案、圖片、狀態。
- 照 `scripts/apply_errata.py` 的做法寫一支 `scripts/apply_labels.py`：預設只列出會改什麼，`--apply` 才寫；
  同時更新 Supabase、`data/bank/*.yaml`、`data/oleqs.db`（有用到的話）；每筆改動（舊值→新值）記在 `out/labels/labels_applied.json`，可以還原。
- 原本已經有值的欄位**不覆蓋**，只填空值；遇到已有值又不同的，列出來不改。
- 匯出格式只能**向下相容地加欄位**，不能改名或拿掉欄位（AUTO-STUDY、Self-learning-sys 直接讀 `questions.jsonl.gz`）。
- 做完在分支開 PR，不直接推 main。

## 1. 輸入檔

這份交接附的 ZIP：

| 檔案 | 格式 |
|---|---|
| `A4_english_publisher/out/papers.jsonl` | 每份英語卷一行：`{paper_id, publisher, confidence: high/mid/low, evidence, note}`，952 行 |
| `A5_guowen_unit/out/shard_*.jsonl` | 每題一行：`{id, publisher, unit_code, confidence, note}`，9,526 行（國文缺單元的題目） |
| `pending.json` | 還沒解決的項目清單（第 4 節） |

`paper_id` 對 `document.id`，`id` 對 `question.id`。AUTO-STUDY 已核對：卷號、題號全部存在；`unit_code` 全部是題庫裡該版本該冊已經有的課次。

## 2. 要寫入的

### 2.1 英語卷版本（913 份）

- `publisher` 不是 null、`confidence` 是 high 或 mid 的卷（high 860、mid 53）→ 寫 `document.publisher`。
- 英語題目的 `unit` 是文法主題（例 `B1-07` 位置介系詞），各版本共用，**`question.unit_publisher` 維持 null**。
  取用端用卷的版本做段考範圍統計。
- 匯出：`papers.jsonl.gz` 的 `publisher` 會有值；建議 `questions.jsonl.gz` 每題加 `paper_publisher`（新欄位，向下相容），取用端就不必另外讀 papers。

### 2.2 國文題補單元（441 題）

- `unit_code` 不是 null、`confidence` 是 high 或 mid → 寫 `unit_publisher`、`unit_code`，`unit_subject = '國文'`；
  `unit_title`、`unit_chapter` 從**同版本、同冊（年級＋學期）、同課次**的現有題目抄過來（已核對每一組都找得到）。
- 其中 **162 題（43 份卷）的版本和同一份卷其他題不同**（清單在 `pending.json` 的 `chinese_cross_publisher_labels`）。
  多半是別版本的課文拿來當課外閱讀，例：`doc_113_高雄_翠屏_國文_g7s2e2_s4_7` 標南一第四課〈溪頭的竹子〉，那份卷其他 50 題都是康軒。
  - 單元照標（內容上這篇課文確實在那個版本那一課）。
  - **另外標成課外選文**：建議 `tag` 加 `axis='scope', value='extracurricular'`，匯出時每題加 `unit_extracurricular: true`（新欄位）。
    取用端算「學校段考範圍」時要排除這些題，否則範圍會混進別的版本。

### 2.3 國文跨課綜合題（8,965 題）

`unit_code` 是 null、`confidence` 是 high 的題目，成果判定為跨課綜合（字音字形、詞語、成語、量詞等，不屬於任何一課）。
現在這些題沒有單元，取用端都不收。建議：

- `unit_code = '綜合'`、`unit_title = '跨課綜合（字音字形、詞語、成語、語文常識）'`、`unit_publisher = null`、`unit_subject = '國文'`、`unit_chapter = null`。
- 代號請先跟使用者確認一次（會出現在所有系統的單元清單裡）；確定後寫進 `docs/QUESTION_FORMAT.md`，之後新卷照同樣規則標。
- `unit_code` null 但 `confidence` 是 mid（105 題）、low（15 題）的**不要寫**，跟第 4 節一起處理。

## 3. 匯出與檢查

1. 依 `docs/USING_THE_BANK.md` 重新匯出 `data/export/`，`manifest.json` 的 `exported_at` 會更新。
2. 檢查（預期數字以這份交接當時的匯出檔 2026-11-08 為準）：
   - 英語卷 `publisher` 有值 ≥ 913 份（共 952 份）。
   - 國文 `unit` 是 null 的題目從 9,722 降到約 316（9,722 − 441 − 8,965），第 4 節處理後再降。
   - 題目總數、答案、題幹的雜湊和匯出前一樣（只動分類）。
   - `python scripts/check_bank_yaml.py` 通過。
3. 更新 `docs/STATUS.md`／`docs/bank_stats.md` 的統計。

## 4. 還沒解決的（`pending.json`）

用和成果一樣的方法（看題目內容、課文、各版本課程配置）判斷，判得出來就照第 2 節寫入，判不出就留空、列在 PR 說明裡。

| 項目 | 數量 | 說明 |
|---|---|---|
| `english_unresolved_papers` | 39 份 | 判不出英語版本的卷 |
| `english_conflicts` | 2 組 | 台中中港：七下第 2 次判康軒、第 3 次判翰林（同一學期，至少一份錯）。高雄大灣：同一屆七年級判南一（含 2 份 mid）、八年級判康軒（可能真的換版本）。確認前這 2 組先不寫 |
| `chinese_unprocessed_questions` | 196 題 | 國文缺單元、成果裡沒有的題目 |
| 國文 null＋mid／low | 120 題 | 第 2.3 節不寫的那些（從原始成果檔篩 `unit_code` null 且 `confidence` 不是 high） |

## 5. 做完之後

- PR 說明寫：各項實際寫入幾筆、跳過幾筆與原因、還原方式。
- 通知使用者，AUTO-STUDY 會刪掉自己的暫用補標（`data/overlay/`），改讀新的匯出檔：
  英語用 `paper_publisher`、國文課外選文看 `unit_extracurricular`、跨課綜合是一般單元 `綜合`。
- 發現題目本身有錯（題幹、答案），記下 `id` 交給使用者，這次不要一起改。
