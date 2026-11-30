/** Shared defaults, kept out of the store to avoid a cycle with demoData. */
import type { CableType, Port, PortType, RackStyle } from '@/types'

export const DEFAULT_RACK_STYLE: RackStyle = {
  frame: '#1c2129',
  rail: '#39424f',
  interior: '#0d1117',
  showNumbers: true,
  enclosed: false,
}

/**
 * Capacity a rack may be set to. The backend accepts up to 100 U; the UI stops
 * at 48 — taller than any cabinet a homelab owns, and the number input's
 * `min`/`max` are only hints, so the store clamps to these for real.
 */
export const MIN_RACK_U = 1
export const MAX_RACK_U = 48

/** The legacy pass-through patch panel ports take two runs. */
export function portCableLimit(port: Port, patchPanel = false): number {
  if (port.maxCables !== undefined) return port.maxCables
  if (port.type === 'db25' || port.type === 'phoenix') return 8
  return patchPanel && PORT_CABLE_TYPE[port.type] !== 'power' ? 2 : 1
}

/**
 * How far a cable's annotation plate may be dragged from its run, in canvas
 * units per axis. The backend refuses anything past it (`MAX_LABEL_OFFSET` in
 * `schemas/racks.py`), and a refused cable fails the whole save.
 */
export const MAX_LABEL_OFFSET = 10_000

export const CABLE_COLORS: Record<CableType, string> = {
  ethernet: '#39d353',
  fiber: '#f0a500',
  hdmi: '#60a5fa',
  analog: '#c084fc',
  speaker: '#fb7185',
  'digital-coax': '#22d3ee',
  optical: '#fde047',
  'db25-breakout': '#fb923c',
  trigger: '#a3e635',
  usb: '#94a3b8',
  power: '#000000',
}

export const CABLE_DASH: Partial<Record<CableType, string>> = {
  fiber: '9 3',
  hdmi: '6 2',
  analog: '4 2',
  speaker: '2 2',
  'digital-coax': '6 2 1 2',
  optical: '1 3',
  'db25-breakout': '8 2 3 2',
  trigger: '1 2',
  usb: '4 3 1 3',
  power: '10 3 2 3',
}

export const CABLE_TYPE_LABELS: Record<CableType, string> = {
  ethernet: 'Ethernet', fiber: 'Fibre', hdmi: 'HDMI', analog: 'Analog', speaker: 'Speaker',
  'digital-coax': 'Digital coax', optical: 'Optical', 'db25-breakout': 'DB25 breakout',
  trigger: 'Trigger', usb: 'USB', power: 'Power',
}

/**
 * Swatches offered when recolouring a patch — the sheaths a homelab actually
 * has on the shelf. Any other colour still goes in through the free-text field.
 */
export const CABLE_COLOR_PRESETS: string[] = [
  '#39d353', // green
  '#00d4ff', // cyan
  '#f0a500', // amber / fibre
  '#f85149', // red
  '#a855f7', // purple
  '#e3b341', // yellow
  '#3b82f6', // blue
  '#8b949e', // grey
  '#f2f2f2', // white
  '#161b22', // black
]

/** Property keys a cable is most often annotated with, offered as one-click adds. */
export const CABLE_PROPERTY_SUGGESTIONS = ['Length', 'VLAN', 'Speed', 'Category', 'Patch ref']

export const PORT_CABLE_TYPE: Record<PortType, CableType> = {
  rj45: 'ethernet',
  sfp: 'fiber',
  'sfp+': 'fiber',
  hdmi: 'hdmi', rca: 'analog', xlr: 'analog', trs: 'analog', speaker: 'speaker',
  phoenix: 'speaker', db25: 'db25-breakout', toslink: 'optical', bnc: 'digital-coax',
  usb: 'usb', trigger: 'trigger', 'ac-outlet': 'power', 'iec-c14': 'power', 'iec-c13': 'power',
}

export function defaultCableType(from: PortType, to?: PortType): CableType {
  if (from === 'db25' || to === 'db25') return 'db25-breakout'
  return PORT_CABLE_TYPE[from]
}
