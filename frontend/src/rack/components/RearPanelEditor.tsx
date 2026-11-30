/**
 * The rear side of a device: its plate, its fill and its ports.
 *
 * Shared by the rack's device modal and the Device Inventory's faceplate editor
 * — the inventory row owns the rear like it owns the front, so both edit the
 * same thing and must offer the same editor.
 *
 * Folded away until asked for: most gear is documented from the front, and a
 * second plate with a second port list would otherwise double the length of
 * every device form.
 */
import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { FaceplatePicker } from './FaceplatePicker'
import { PortListEditor } from './PortListEditor'
import { PortPositionEditor } from './PortPositionEditor'
import { RearColorField } from './PlateColorFields'
import { SectionHeader } from './SectionHeader'
import { getRearFaceplate } from '../faceplates'
import type { DeviceStatus, Port } from '@/types'

export interface RearPanel {
  /** Null: no plate picked, the plain rear is drawn. */
  faceplateId: string | null
  color: string | null
  ports: Port[]
}

interface Props {
  value: RearPanel
  /** Printed on the plate, like the mount's label on a rack. */
  label: string
  status: DeviceStatus
  /** The device's size: the front plate sets it, the rear plate is drawn to it. */
  uHeight: number
  colSpan: number
  /** Read-only when false: the plate is shown, nothing can be changed. */
  editable: boolean
  /** Open from the start — the canvas is showing the rear. */
  defaultOpen?: boolean
  /** Printed under the plate picker, e.g. what a plate change costs. */
  notice?: string
  /**
   * A plate was picked. The parent decides what becomes of the ports: a mount
   * reseeds them, the inventory keeps the ones cables may already name.
   */
  onPickPlate: (faceplateId: string) => void
  onChange: (patch: Partial<RearPanel>) => void
}

export function RearPanelEditor({
  value,
  label,
  status,
  uHeight,
  colSpan,
  editable,
  defaultOpen = false,
  notice,
  onPickPlate,
  onChange,
}: Props) {
  const [open, setOpen] = useState(defaultOpen)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [positioning, setPositioning] = useState(false)
  const [selectedPortId, setSelectedPortId] = useState<string | null>(null)

  const plate = getRearFaceplate(value.faceplateId)
  const summary = `${plate.label} · ${value.ports.length} port${value.ports.length === 1 ? '' : 's'}`

  return (
    <section className="flex flex-col gap-3" data-testid="rear-panel">
      <SectionHeader
        aside={
          <button
            type="button"
            aria-label="Rear panel"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex max-w-[65%] cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <span className="truncate">{summary}</span>
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        }
      >
        Rear panel
      </SectionHeader>

      {open && (
        <>
          {/* The same dot-grid stage the front plate gets, drawn at the device's
              own size — a rear plate never resizes a mount. */}
          <div
            className="flex flex-col items-center justify-center rounded-lg border border-border bg-background px-4 py-5"
            style={{
              backgroundImage: 'radial-gradient(rgba(139,148,158,0.18) 1px, transparent 1px)',
              backgroundSize: '14px 14px',
            }}
          >
            <PortPositionEditor
              faceplateId={plate.id}
              label={label}
              status={status}
              ports={value.ports}
              uHeight={uHeight}
              colSpan={colSpan}
              color={value.color ?? undefined}
              interactive={editable && positioning}
              selectedPortId={selectedPortId}
              onSelect={setSelectedPortId}
              onChange={(ports) => onChange({ ports })}
              noun="rear port"
            />
          </div>

          {editable && (
            <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs text-muted-foreground">Rear plate</Label>
                  <button
                    type="button"
                    aria-label="Rear plate"
                    data-faceplate={plate.id}
                    onClick={() => setPickerOpen(true)}
                    className="flex cursor-pointer flex-col items-start gap-0.5 rounded-md border border-border bg-secondary px-2.5 py-1.5 text-left transition-colors hover:border-primary"
                  >
                    <span className="text-sm">{plate.label}</span>
                    <span className="text-[11px] text-primary">Browse rear plates…</span>
                  </button>
                  <FaceplatePicker
                    open={pickerOpen}
                    face="rear"
                    value={plate.id}
                    onPick={onPickPlate}
                    onClose={() => setPickerOpen(false)}
                  />
                  {notice && <p className="text-[11px] text-warning">{notice}</p>}
                </div>
                <RearColorField
                  faceplateId={plate.id}
                  value={value.color}
                  onChange={(color) => onChange({ color })}
                />
              </div>
              <PortListEditor
                ports={value.ports}
                onChange={(ports) => onChange({ ports })}
                positioning={positioning}
                onPositioningChange={setPositioning}
                selectedPortId={selectedPortId}
                onSelect={setSelectedPortId}
                noun="rear port"
              />
            </div>
          )}
        </>
      )}
    </section>
  )
}
