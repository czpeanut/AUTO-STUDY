import { HudHeader } from '@/components/hud'
import TeacherLab from '@/components/TeacherLab'

export default function TeacherLabPage() {
  return (
    <>
      <HudHeader status="ONLINE" />
      <main className="mx-auto w-full max-w-[1100px] flex-1 p-4 lg:p-5">
        <TeacherLab />
      </main>
    </>
  )
}
