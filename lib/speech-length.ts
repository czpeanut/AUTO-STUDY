// 估一段旁白唸完要幾秒（純函式）。語音模型偶爾會停不下來、把同一段反覆唸，用這個訂上限。
// 用真實旁白校準過：正常是估計值的 0.8～1.6 倍（英文句子最長）。
export function speechSeconds(text: string): number {
  const words = (text.match(/[A-Za-z]{2,}/g) ?? []).join('').length
  const rest = text.replace(/[A-Za-z]{2,}/g, '').replace(/\s/g, '').length
  return (rest + words * 0.5) * 0.22 + 1
}

/** 超過這個長度就當成重複唸 */
export const maxSpeechSeconds = (text: string) => speechSeconds(text) * 1.7 + 1
