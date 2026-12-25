import { memo } from 'react'
import MathText from '@/components/MathText'
import { guardMathDollars } from '@/lib/mathify'

/**
 * MathText（student-app 快照，不改）外面包一層：先修掉會被當成貨幣的收尾 $（例：`$\rightarrow$ 2為質數`）。
 * AUTO-STUDY 的畫面一律用這個，不要直接用 MathText。
 * memo：播放時畫面每秒更新幾十次，內容沒變就不要重畫算式（會卡到板書落後語音）。
 */
export default memo(function Tex(props: { children: string; className?: string; newlines?: boolean }) {
  return <MathText {...props}>{guardMathDollars(props.children ?? '')}</MathText>
})
