import { HudHeader } from '@/components/hud'
import ScopePicker from '@/components/ScopePicker'

export default function Home() {
  return (
    <>
      <HudHeader status="ACCESS GRANTED" />
      <main className="mx-auto w-full max-w-[1480px] flex-1 p-4 lg:p-5">
        <ScopePicker />
      </main>
    </>
  )
}
