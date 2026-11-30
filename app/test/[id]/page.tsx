import { HudHeader } from '@/components/hud'
import PlacementRunner from '@/components/PlacementRunner'

export default async function TestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <>
      <HudHeader status="DIAGNOSTIC ONLINE" />
      <main className="mx-auto w-full max-w-[1480px] flex-1 p-4 lg:p-5">
        <PlacementRunner id={id} />
      </main>
    </>
  )
}
