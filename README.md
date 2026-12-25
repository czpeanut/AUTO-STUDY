# AUTO-STUDY（學習計畫）

社群導流 → 免登入檢測 → 弱點與前置缺口 → 紙本專屬教材（定位符拍照批改）→ 即時推薦 → 虛擬老師「沂彥」板書動畫講解、隨時發問換教法。

| 頁面 | 用途 |
|---|---|
| `/` | 選年級、學校 → 推算段考範圍 → 開始檢測 |
| `/test/[id]` | 自適應檢測、結果、留資料 |
| `/workbook/[id]`、`/workbook/[id]/print` | 專屬教材總覽（拍照批改、下一步）、A4 列印 |
| `/lesson/[教材]/[題號]` | 沂彥講解（`?mode=concept` 觀念課、`?mode=prereq` 先補前置） |
| `/me` | 學生主頁 |
| `/admin/mail` | 館方寄送清單 |

文件：開發路線 `docs/ROADMAP.md`、候補交接 `docs/BACKLOG.md`、部署 `docs/DEPLOY.md`、外觀 `docs/DESIGN.md`、教材 `docs/WORKBOOK.md`、資料分隔 `docs/DATA-SEPARATION.md`。

```bash
npm install
npm run bank     # 從 OLE-QS 匯出檔建立題目池與範圍統計（npm run build 會自動跑）
npm run dev
npm test         # 單元測試
```
