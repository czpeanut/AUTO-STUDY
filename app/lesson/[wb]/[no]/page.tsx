import { HudHeader } from '@/components/hud'
import LessonPlayer from '@/components/LessonPlayer'

export default async function LessonPage({ params, searchParams }: { params: Promise<{ wb: string; no: string }>; searchParams: Promise<{ mode?: string }> }) {
  const { wb, no } = await params
  const { mode } = await searchParams
  return (
    <>
      <HudHeader status="LESSON ONLINE" />
      <main className="mx-auto w-full max-w-[1480px] flex-1 p-4 lg:p-5">
        <LessonPlayer workbookId={wb} no={Number(no)} mode={mode === 'prereq' || mode === 'concept' ? mode : 'section'} />
      </main>
    </>
  )
}
