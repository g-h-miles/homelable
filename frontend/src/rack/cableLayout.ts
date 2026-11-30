import type { Cable, Rack, RackDevice, RackFace } from '@/types'
import { describeCablePort, facePorts, RACK_FACES } from './faces'
import { portPosition, rackHeight, rackWidth, type Box } from './layout'

type Point = { x: number; y: number }

export const ANNOTATION_FONT = 7
export const ANNOTATION_LINE = 9

export interface CableStub {
  text: string
  lines: string[]
  width: number
  direction: -1 | 1
}

interface Run {
  cable: Cable
  from: Point
  to: Point
  bundled: boolean
  lane: number
  stub?: CableStub
}

export function resolveCablePort(racks: Rack[], device: RackDevice | undefined, portId: string, face: RackFace) {
  const rack = racks.find((rack) => rack.id === device?.rackId)
  const port = device && facePorts(device, face).find((port) => port.id === portId)
  if (!device || !rack || !port) return null
  return { ...portPosition(rack, device, port, face), rack }
}

function stubLabel(text: string, width: number, direction: -1 | 1): CableStub {
  const limit = Math.max(1, Math.floor((width - 8) / (ANNOTATION_FONT * 0.58)))
  const lines: string[] = []
  let line = ''
  for (const word of text.trim().split(/\s+/)) {
    if (line && line.length + word.length + 1 <= limit) {
      line += ` ${word}`
      continue
    }
    if (line) lines.push(line)
    let remaining = word
    while (remaining.length > limit) {
      lines.push(remaining.slice(0, limit))
      remaining = remaining.slice(limit)
    }
    line = remaining
  }
  if (line) lines.push(line)
  const longest = Math.max(...lines.map((line) => line.length))
  return { text, lines, direction, width: Math.min(width, longest * ANNOTATION_FONT * 0.58 + 8) }
}

function stubWidth(racks: Rack[], rack: Rack, edge: number, direction: -1 | 1): number {
  let width = 144
  for (const neighbor of racks) {
    if (neighbor.id === rack.id || (
      neighbor.position.y >= rack.position.y + rackHeight(rack) ||
      rack.position.y >= neighbor.position.y + rackHeight(neighbor)
    )) continue
    const near = neighbor.position.x + (direction < 0 ? rackWidth(neighbor) : 0)
    const gap = (near - edge) * direction
    if (gap > 0) width = Math.min(width, Math.max(72, gap - 18))
  }
  return width
}

/** Resolve all runs in this view before applying visibility so hover keeps their geometry stable. */
export function layoutCableRuns(racks: Rack[], devices: RackDevice[], cables: Cable[], face: RackFace): Run[] {
  const byDevice = new Map(devices.map((device) => [device.id, device]))
  const resolve = (ref: Cable['from']) => resolveCablePort(racks, byDevice.get(ref.deviceId), ref.portId, face)
  const runs: Run[] = []
  const stubGroups = new Map<string, (Run & { stub: CableStub })[]>()
  const portCounts = new Map<string, number>()
  const parallelCounts = new Map<string, number>()
  const key = (ref: Cable['from']) => JSON.stringify([ref.deviceId, ref.portId])
  for (const cable of cables) {
    for (const ref of cable.to ? [cable.from, cable.to] : [cable.from]) {
      const id = key(ref)
      portCounts.set(id, (portCounts.get(id) ?? 0) + 1)
    }
  }
  for (const cable of cables) {
    const from = resolve(cable.from)
    const to = cable.to && resolve(cable.to)
    if (from && to && cable.to) {
      const ends = [key(cable.from), key(cable.to)]
      const pair = JSON.stringify(ends.sort())
      const lane = parallelCounts.get(pair) ?? 0
      parallelCounts.set(pair, lane + 1)
      runs.push({ cable, from, to, bundled: ends.some((id) => (portCounts.get(id) ?? 0) > 1), lane })
      continue
    }

    const local = from ?? to
    if (!local) continue
    const other = from ? cable.to : cable.from
    const remote = other && describeCablePort(devices, other)
    const label = cable.toExternal ?? (remote?.face && `→ ${remote.face} · ${remote.device} · ${remote.port}`)
    if (!label) continue

    const rack = local.rack
    const width = rackWidth(rack)
    const direction = local.x - rack.position.x < width / 2 ? -1 : 1
    const edge = rack.position.x + (direction > 0 ? width : 0)
    const run = {
      cable, from: local, to: { x: edge + direction * 12, y: local.y }, bundled: false, lane: 0,
      stub: stubLabel(label, stubWidth(racks, rack, edge, direction), direction),
    }
    const groupKey = `${rack.id}:${direction}`
    const group = stubGroups.get(groupKey) ?? []
    group.push(run)
    stubGroups.set(groupKey, group)
    runs.push(run)
  }
  for (const group of stubGroups.values()) {
    group.sort((a, b) => a.from.y - b.from.y)
    let bottom = -Infinity
    for (const { to, stub } of group) {
      const half = (stub.lines.length * ANNOTATION_LINE + 4) / 2
      to.y = Math.max(to.y, bottom + half + 2)
      bottom = to.y + half
    }
  }
  return runs
}

function curve({ from, to, lane, bundled, stub }: Omit<Run, 'cable'>): [Point, Point] {
  if (stub) {
    return [{ x: to.x - stub.direction * 30, y: from.y }, { x: to.x - stub.direction * 10, y: to.y }]
  }
  if (bundled && Math.abs(from.y - to.y) >= 12 && lane === 0) {
    // Fan out from a shared jack and approach each destination vertically.
    const dy = (to.y - from.y) * 0.55
    return [{ x: from.x, y: from.y + dy }, { x: to.x, y: to.y - dy }]
  }
  const bulge = Math.min(90, 18 + Math.abs(to.y - from.y) * 0.45) + lane * 9
  return [
    { x: from.x + bulge, y: from.y + bulge * 0.4 },
    { x: to.x + bulge, y: to.y + bulge * 0.4 },
  ]
}

export function cableGeometry(run: Omit<Run, 'cable'>) {
  const { from, to } = run
  const [a, b] = curve(run)
  return {
    path: `M ${from.x} ${from.y} C ${a.x} ${a.y}, ${b.x} ${b.y}, ${to.x} ${to.y}`,
    // The same cubic at t = 0.5 so an annotation starts on the cable.
    mid: {
      x: (from.x + 3 * a.x + 3 * b.x + to.x) / 8,
      y: (from.y + 3 * a.y + 3 * b.y + to.y) / 8,
    },
  }
}

/** Include the tags on both faces so flipping the loaded canvas does not clip them. */
export function taggedRackBounds(racks: Rack[], devices: RackDevice[], cables: Cable[]): Box | null {
  if (!racks.length || !cables.length) return null
  const tags = RACK_FACES.flatMap((face) => layoutCableRuns(racks, devices, cables, face))
    .flatMap(({ stub, to }) => stub ? [{ ...stub, to }] : [])
  if (!tags.length) return null
  const left = Math.min(...racks.map((r) => r.position.x), ...tags.map(({ direction, to, width }) => to.x - (direction < 0 ? width : 0)))
  const right = Math.max(...racks.map((r) => r.position.x + rackWidth(r)), ...tags.map(({ direction, to, width }) => to.x + (direction > 0 ? width : 0)))
  const top = Math.min(...racks.map((r) => r.position.y), ...tags.map(({ lines, to }) => to.y - (lines.length * ANNOTATION_LINE + 4) / 2))
  const bottom = Math.max(...racks.map((r) => r.position.y + rackHeight(r)), ...tags.map(({ lines, to }) => to.y + (lines.length * ANNOTATION_LINE + 4) / 2))
  return { x: left, y: top, width: right - left, height: bottom - top }
}
