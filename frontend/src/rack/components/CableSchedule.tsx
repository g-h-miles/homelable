import { useState } from 'react'
import { ArrowDown, ArrowUp, Download, List } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { COLUMNS, cableScheduleCsv, cableScheduleRows } from '../cableSchedule'
import { useRackStore } from '../store'

function downloadSchedule(rows: ReturnType<typeof cableScheduleRows>) {
  const url = URL.createObjectURL(new Blob([cableScheduleCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'cable-schedule.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function CableSchedule() {
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="ghost" className="gap-1.5 text-muted-foreground" />}>
        <List size={14} /> Cable schedule
      </DialogTrigger>
      <DialogContent className="sm:max-w-6xl">
        <ScheduleTable />
      </DialogContent>
    </Dialog>
  )
}

function ScheduleTable() {
  const cables = useRackStore((s) => s.cables)
  const devices = useRackStore((s) => s.devices)
  const [sort, setSort] = useState({ column: 0, descending: false })
  const rows = cableScheduleRows(cables, devices).sort((a, b) =>
    a.cells[sort.column].localeCompare(b.cells[sort.column], undefined, { numeric: true }) *
    (sort.descending ? -1 : 1),
  )

  return (
    <>
      <DialogHeader className="flex-row items-center justify-between pr-9">
        <DialogTitle>Cable schedule</DialogTitle>
        <Button size="sm" variant="outline" disabled={!rows.length} onClick={() => downloadSchedule(rows)}>
          <Download size={14} /> Export CSV
        </Button>
      </DialogHeader>
      <div className="max-h-[72vh] overflow-auto rounded-md border border-border">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-muted text-muted-foreground">
            <tr>
              {COLUMNS.map((label, column) => {
                const active = sort.column === column
                const SortIcon = sort.descending ? ArrowDown : ArrowUp
                return (
                  <th key={label} scope="col" aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-1 px-3 py-2 font-medium hover:text-foreground"
                      onClick={() => setSort({ column, descending: active && !sort.descending })}
                    >
                      {label}{active && <SortIcon size={12} aria-hidden />}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, cells }) => (
              <tr key={id} className="border-t border-border even:bg-muted/35">
                {cells.map((value, i) => (
                  <td key={COLUMNS[i]} className="whitespace-pre-line break-words px-3 py-2 align-top">
                    {i === 4 && <span className="mr-1.5 inline-block size-2.5 rounded-sm border border-border align-baseline" style={{ backgroundColor: value }} />}
                    {value || <span className="text-muted-foreground">—</span>}
                  </td>
                ))}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={COLUMNS.length} className="p-4 text-muted-foreground">No cables</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}
