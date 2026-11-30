# 外觀：Light Crysis HUD

來源：使用者提供的設計稿「CODEX STUDY — Light Crysis HUD 學習平臺 App × 功能性網站」；系統名稱改為「學習計畫」（`lib/brand.ts`）。樣式在 `app/globals.css`，元件在 `components/hud.tsx`，品牌字樣在 `lib/brand.ts`。

## 基本規則

- **底**：淺灰藍 `#EEF3F8`＋40px 天藍細格線；面板白底、2px 天藍框（`border-sky-600/35`）。
- **幾何**：不用圓角。卡片右上＋左下斜切（`.chamfer-card`）、按鈕右上斜切（`.chamfer-btn`，hover 右移 3px）、面板標籤右下斜切（`.select-badge`）。
- **字型**：中文 Noto Sans TC；英文代號標題 Rajdhani（`.font-hud`，大寫＋字距）；數字 JetBrains Mono（`.font-mono-num`）。
- **標題寫法**：`英文代號 // 中文`，例：`EXAM SCOPE // 段考範圍`。
- **顏色語意**（Tailwind 內建色）：sky 主色／選中；emerald 通過、熟練（≥85%）；orange 指令、待辦（DIRECTIVE）、50–69%；violet AI 對話；rose 錯誤、弱點（<50%）。熟練度上色用 `toneOf()`。
- **飾件**：面板頁尾斜紋條（`.hud-hatch-bar`）、漸層導線（`.hud-divider`）、品牌雷達旋轉圈、掃描線（`.hud-scanline`，拍照批改時用）、知識圖譜流動虛線（`.dag-flow`）。
- 動畫在「減少動態」設定下全部關閉。

## 元件（`components/hud.tsx`）

| 元件 | 用途 |
|---|---|
| `HudHeader` | 頂部遙測條＋品牌列 |
| `HudPanel` | 主面板：`SELECT 01` 標籤、標題、斜紋頁尾 |
| `HudCard` | 左側色條小卡 |
| `HudButton` | 斜切按鈕（tone：sky／emerald／orange／violet／rose／slate） |
| `Segment` | 分段切換 |
| `Meter` | 進度條（不給 tone 就依百分比上色） |
| `Directive` | 橘色指令橫幅 |
| `HudLabel`、`HudDivider`、`BrandMark` | 小標、導線、品牌 |

## 注意

- Tailwind 類別要寫完整字串（例如 `bg-emerald-600`），不要用程式組字，否則會被清掉。
- 中文字型用 Google Fonts `<link>` 載入（next/font 處理不了 Noto Sans TC 的分片）。
- 手機寬度（390px）不能水平捲動；面板內兩欄在 `lg` 以下改成一欄。
