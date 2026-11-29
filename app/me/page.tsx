import { HudHeader } from '@/components/hud'
import MeDashboard from '@/components/MeDashboard'

export default function MePage() {
  return (
    <>
      <HudHeader status="PLAN ONLINE" />
      <main className="mx-auto w-full max-w-[1480px] flex-1 p-4 lg:p-5"><MeDashboard /></main>
    </>
  )
}
