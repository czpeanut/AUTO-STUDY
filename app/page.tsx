import scopes from '@/lib/data/scopes.json'
import catalog from '@/lib/data/catalog.json'

// P1 會換成導流落地頁（年級＋學校 → 推算範圍 → 檢測）
export default function Home() {
  const subjects = Object.keys(catalog.subjects)
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-bold">AUTO-STUDY</h1>
      <p className="mt-2 text-sm text-gray-500">建置中</p>
      <ul className="mt-8 space-y-1 text-sm">
        <li>收錄學校：{scopes.schools.length} 所</li>
        <li>科目：{subjects.join('、')}</li>
      </ul>
    </main>
  )
}
