/**
 * The port list of one faceplate: name, type, remove, and the switch into
 * placement mode.
 *
 * Shared by the rack canvas' device modal and the Device Inventory detail modal
 * — a device's ports belong to its inventory row, so both edit the same list and
 * must offer the same editor.
 */
import { Move, Plus, X } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { nextPortSpot } from '../portLayout'
import { generateUUID } from '@/utils/uuid'
import { PORT_TYPES, type Port, type PortType } from '@/types'

const PORT_LABELS: Record<PortType, string> = {
  rj45: 'RJ45', sfp: 'SFP', 'sfp+': 'SFP+', hdmi: 'HDMI', rca: 'RCA',
  xlr: 'XLR', trs: 'TRS ¼″', speaker: 'Speaker', phoenix: 'Phoenix',
  db25: 'DB25', toslink: 'TOSLINK', bnc: 'BNC', usb: 'USB', trigger: 'Trigger',
  'ac-outlet': 'NEMA 5-15R', 'iec-c14': 'IEC C14', 'iec-c13': 'IEC C13',
}

interface Props {
  ports: Port[]
  onChange: (ports: Port[]) => void
  /** Placement mode, owned by the parent: the plate it drives lives there. */
  positioning: boolean
  onPositioningChange: (positioning: boolean) => void
  /** Highlighted port, shared with the plate. */
  selectedPortId: string | null
  onSelect: (portId: string | null) => void
  /**
   * What a port is called in the control names: `port` by default, `rear port`
   * for the rear list — a dialog showing both needs to tell them apart.
   */
  noun?: string
}

export function PortListEditor({
  ports,
  onChange,
  positioning,
  onPositioningChange,
  selectedPortId,
  onSelect,
  noun = 'port',
}: Props) {
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1)
  const patch = (portId: string, fields: Partial<Port>) =>
    onChange(ports.map((p) => (p.id === portId ? { ...p, ...fields } : p)))

  const selected = ports.find((port) => port.id === selectedPortId)

  const add = () => {
    // A new port continues the last row instead of landing on the middle of the
    // plate, under the one before it.
    const port: Port = {
      id: generateUUID(),
      label: `p${ports.length + 1}`,
      type: 'rj45',
      ...nextPortSpot(ports),
    }
    onSelect(port.id)
    onChange([...ports, port])
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground">{`${Noun}s (${ports.length})`}</Label>
        <div className="flex items-center gap-1">
          {/* Placing a port is a mode, not a field: the plate takes the pointer
              while it is on. */}
          <button
            type="button"
            aria-label={`Position ${noun}s`}
            aria-pressed={positioning}
            disabled={ports.length === 0}
            className={`cursor-pointer rounded border px-2 py-0.5 text-xs disabled:cursor-not-allowed disabled:opacity-40 ${
              positioning
                ? 'border-primary text-primary'
                : 'border-border hover:border-primary'
            }`}
            onClick={() => onPositioningChange(!positioning)}
          >
            <Move size={12} className="inline" /> Position
          </button>
          <button
            type="button"
            aria-label={`Add ${noun}`}
            className="cursor-pointer rounded border border-border px-2 py-0.5 text-xs hover:border-primary"
            onClick={add}
          >
            <Plus size={12} className="inline" /> Add
          </button>
        </div>
      </div>
      {/* Two columns of one-line chips: a 24-port switch used to draw 24 full
          rows of full-height inputs, so the list ran a metre down the modal and
          buried everything under it. Name, type and remove all fit on one 28px
          line, and two columns halve the scroll again. */}
      <ul className="grid max-h-[19rem] grid-cols-3 gap-1 overflow-y-auto pr-0.5">
        {ports.map((port) => (
          <li
            key={port.id}
            // Editing or clicking a port highlights it on the plate — and, in
            // placement mode, the arrow keys then move that one.
            onFocusCapture={() => onSelect(port.id)}
            onClick={() => onSelect(port.id)}
            className={`flex h-7 items-center gap-0.5 rounded border bg-[#1c2128] pr-0.5 ${
              selectedPortId === port.id ? 'border-primary' : 'border-border'
            }`}
          >
            <input
              // Borderless inside the chip: a box drawn inside a box is what
              // made the old rows twice as tall as they needed to be.
              className="h-6 min-w-0 flex-1 bg-transparent px-1.5 text-xs text-foreground outline-none"
              aria-label={`${Noun} ${port.label} label`}
              placeholder="Name"
              value={port.label}
              onChange={(e) => patch(port.id, { label: e.target.value })}
            />
            <select
              className="h-6 max-w-[55%] shrink-0 cursor-pointer rounded bg-transparent text-[11px] text-muted-foreground outline-none hover:text-foreground"
              aria-label={`${Noun} ${port.label} type`}
              value={port.type}
              onChange={(e) => patch(port.id, { type: e.target.value as PortType })}
            >
              {PORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {PORT_LABELS[t]}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label={`Remove ${noun} ${port.label}`}
              className="cursor-pointer px-0.5 text-muted-foreground hover:text-destructive"
              onClick={() => onChange(ports.filter((p) => p.id !== port.id))}
            >
              <X size={11} />
            </button>
          </li>
        ))}
        {ports.length === 0 && (
          <li className="col-span-2 text-[11px] text-muted-foreground">No port on this plate.</li>
        )}
      </ul>
      {selected && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Cable limit for {selected.label}
          <input
            type="number"
            min={1}
            step={1}
            placeholder="Auto"
            className="h-7 w-20 rounded border border-border bg-secondary px-2"
            value={selected.maxCables ?? ''}
            onChange={(e) => {
              const limit = e.target.valueAsNumber
              if (!e.target.value || (Number.isSafeInteger(limit) && limit >= 1)) {
                patch(selected.id, { maxCables: Number.isNaN(limit) ? undefined : limit })
              }
            }}
          />
        </label>
      )}
    </div>
  )
}
