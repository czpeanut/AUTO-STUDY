# 交接：`components/MathText.tsx` 的兩個顯示問題（給 student-app）

AUTO-STUDY、Self-learning-sys 都複製了 student-app 的 `components/MathText.tsx`（快照，不能單邊改）。
AUTO-STUDY 遇到下面兩個問題，先在自己這邊包一層處理；請 student-app 修正本體，修好後各專案重新複製快照。

## 1. 公式收尾的 `$` 被當成貨幣（會在 student-app 發生）

`protectDollars()` 的規則：

```ts
.replace(/(?<=[A-Za-z])\$(?=\s?\d)/g, DOLLAR)   // 貨幣：字母 + $ + 數字（US$10、NT$ 100）
```

這條規則也會吃到「以英文字母結尾的公式」的收尾 `$`，只要後面接數字：

| 文字 | 結果 |
|---|---|
| `2的因數有 1, 2 $\rightarrow$ 2為質數` | `\rightarrow` 的 w 後面的 `$` 被當成錢字號，整段顯示原始碼 |
| `$x$ 2個`、`設 $a$ 3 倍` | 同上 |

**建議修法**：只把「不是收尾」的 `$` 當貨幣。先把成對的 `$…$` 找出來，落在公式收尾位置的 `$` 不套貨幣規則；或在貨幣規則加條件「這個 `$` 之前，未跳脫的 `$` 是偶數個」（也就是它是開頭，不是收尾）。

AUTO-STUDY 的暫時做法（`lib/mathify.ts` 的 `guardMathDollars`、`components/Tex.tsx`）：`$` 總數為偶數時，收尾 `$` 前面是英文字母、後面接數字，就在 `$` 前補 `{}`（`\rightarrow{}`），顯示不變。

**回歸測試**：

```ts
'2的因數有 1, 2 $\\rightarrow$ 2為質數'   // → 要渲染出箭頭
'$x$ 2個'                                // → 要渲染出 x
'US$10 ~ US$25'                          // → 兩個都是錢字號（原本修過的情況，不能壞）
'NT$ 100'                                // → 錢字號
```

## 2. 截斷後的 LaTeX（AUTO-STUDY 的問題，student-app 參考就好）

AUTO-STUDY 的觀念卡（Self-learning-sys 的 `lib/concept.ts` 快照）會把每格文字截在固定字數，截到 `\right)` 中間就顯示紅色的原始碼。
這不是 MathText 的錯；AUTO-STUDY 已在截斷前先縮短式子（`lib/mathify.ts` 的 `fitExpr`、`fitMathText`）。
student-app 如果有「先截斷再交給 MathText」的地方，也會遇到同樣情況，可以參考。

## 修好之後

1. student-app 推上去後告訴使用者。
2. AUTO-STUDY：重新複製 `components/MathText.tsx`；`components/Tex.tsx` 可以保留（無害），或改回直接用 MathText。
3. Self-learning-sys：同樣重新複製。
