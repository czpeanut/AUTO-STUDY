import MathText from '@/components/MathText'
import { guardMathDollars } from '@/lib/mathify'

/**
 * MathText（student-app 快照，不改）外面包一層：先修掉會被當成貨幣的收尾 $（例：`$\rightarrow$ 2為質數`）。
 * AUTO-STUDY 的畫面一律用這個，不要直接用 MathText。
 */
export default function Tex(props: { children: string; className?: string; newlines?: boolean }) {
  return <MathText {...props}>{guardMathDollars(props.children ?? '')}</MathText>
}
