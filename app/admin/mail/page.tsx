import { HudHeader } from '@/components/hud'
import AdminMail from '@/components/AdminMail'

export default function AdminMailPage() {
  return (
    <>
      <HudHeader status="ADMIN" />
      <main className="mx-auto w-full max-w-[1480px] flex-1 p-4 lg:p-5"><AdminMail /></main>
    </>
  )
}
