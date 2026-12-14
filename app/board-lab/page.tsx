import { HudHeader } from '@/components/hud'
import BoardLab from '@/components/BoardLab'

export default function BoardLabPage() {
  return (
    <>
      <HudHeader status="BOARD LAB // ACTIVE" />
      <main className="mx-auto w-full max-w-[1480px] flex-1 p-4 lg:p-5">
        <BoardLab />
      </main>
    </>
  )
}
