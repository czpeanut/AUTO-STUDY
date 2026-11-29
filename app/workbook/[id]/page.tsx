import { HudHeader } from '@/components/hud'
import WorkbookOverview from '@/components/WorkbookOverview'

export default async function WorkbookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <>
      <HudHeader status="WORKBOOK READY" />
      <main className="mx-auto w-full max-w-[1480px] flex-1 p-4 lg:p-5"><WorkbookOverview id={id} /></main>
    </>
  )
}
