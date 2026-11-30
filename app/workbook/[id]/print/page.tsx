import WorkbookPrint from '@/components/WorkbookPrint'

export default async function PrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <main className="p-4 print:p-0"><WorkbookPrint id={id} /></main>
}
