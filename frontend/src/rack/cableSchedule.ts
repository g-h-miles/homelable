import { describeCablePort } from './faces'
import { CABLE_TYPE_LABELS } from './rackDefaults'
import type { Cable, RackDevice } from '@/types'

export const COLUMNS = ['From', 'To', 'Type', 'Label', 'Colour', 'Properties']

function describeEndpoint(devices: RackDevice[], ref: Cable['from']): string {
  const { device, port, face } = describeCablePort(devices, ref)
  return [device, port, face].filter(Boolean).join(' · ')
}

export function cableScheduleRows(cables: Cable[], devices: RackDevice[]) {
  return cables.map((cable) => ({
    id: cable.id,
    cells: [
      describeEndpoint(devices, cable.from),
      cable.to ? describeEndpoint(devices, cable.to) : cable.toExternal ?? '',
      CABLE_TYPE_LABELS[cable.type],
      cable.label ?? '',
      cable.color,
      (cable.properties ?? []).map(({ key, value }) => value ? `${key}: ${value}` : key).join('\n'),
    ],
  }))
}

export function cableScheduleCsv(rows: ReturnType<typeof cableScheduleRows>): string {
  const quote = (value: string) => {
    // Keep user-entered names and notes inert when opened in a spreadsheet.
    const safe = /^\s*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value
    return `"${safe.replaceAll('"', '""')}"`
  }
  return [COLUMNS, ...rows.map((row) => row.cells)].map((cells) => cells.map(quote).join(',')).join('\r\n') + '\r\n'
}
