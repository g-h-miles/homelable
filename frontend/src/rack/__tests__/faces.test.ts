/**
 * The two faces of a rack: which ports, plate and cables belong to the side on
 * screen, and where a mount is drawn once the rack is seen from behind.
 */
import { describe, it, expect } from 'vitest'
import { cableFace, cablesOnFace, faceFaceplateId, facePorts, findPort, portFace } from '../faces'
import { deviceBox, faceColStart, portPosition } from '../layout'
import { DEFAULT_RACK_STYLE } from '../rackDefaults'
import { RACK_COLUMNS, type Cable, type Port, type Rack, type RackDevice } from '@/types'

const rack: Rack = {
  id: 'r1',
  name: 'Rack',
  uHeight: 10,
  widthStandard: '19',
  numbering: 'bottom-up',
  style: { ...DEFAULT_RACK_STYLE },
  position: { x: 100, y: 50 },
}

const port = (id: string, x = 0.5): Port => ({ id, label: id, type: 'rj45', x, y: 0.5 })

function makeDevice(patch: Partial<RackDevice> = {}): RackDevice {
  return {
    id: 'd1',
    rackId: 'r1',
    deviceId: null,
    nodeId: null,
    label: 'dev',
    uStart: 1,
    uHeight: 1,
    colStart: 0,
    colSpan: RACK_COLUMNS,
    faceplateId: 'server-1u',
    status: 'unknown',
    ports: [port('f1')],
    ...patch,
  }
}

const cable = (id: string, from: [string, string], to: [string, string]): Cable => ({
  id,
  type: 'ethernet',
  color: '#39d353',
  from: { deviceId: from[0], portId: from[1] },
  to: { deviceId: to[0], portId: to[1] },
})

describe('mirroring', () => {
  it('leaves the front where it is stored', () => {
    expect(faceColStart('front', 2, 4)).toBe(2)
  })

  it('mirrors a span across the 12-column grid for the rear', () => {
    // A third-width node at the left edge is at the right edge from behind.
    expect(faceColStart('rear', 0, 4)).toBe(8)
    expect(faceColStart('rear', 4, 4)).toBe(4)
    expect(faceColStart('rear', 6, 6)).toBe(0)
    expect(faceColStart('rear', 0, RACK_COLUMNS)).toBe(0)
  })

  it('gives the start back when mirrored twice', () => {
    for (const [start, span] of [[0, 4], [3, 3], [6, 6], [10, 2]]) {
      expect(faceColStart('rear', faceColStart('rear', start, span), span)).toBe(start)
    }
  })

  it('draws a mount on the other side of the rack, at the same U and size', () => {
    const device = makeDevice({ colStart: 0, colSpan: 4, uStart: 3 })
    const front = deviceBox(rack, device)
    const rear = deviceBox(rack, device, 'rear')
    expect(rear.x - front.x).toBeCloseTo(front.width * 2)
    expect([rear.y, rear.width, rear.height]).toEqual([front.y, front.width, front.height])
  })

  it('places a rear port on the mirrored box, at its own coordinates', () => {
    const device = makeDevice({ colStart: 0, colSpan: 6, rearPorts: [port('r1', 0.25)] })
    const box = deviceBox(rack, device, 'rear')
    expect(portPosition(rack, device, device.rearPorts![0], 'rear')).toEqual({
      x: rack.position.x + box.x + 0.25 * box.width,
      y: rack.position.y + box.y + 0.5 * box.height,
    })
  })
})

describe('faces of a mount', () => {
  it('reads the ports of the face asked for', () => {
    const device = makeDevice({ rearPorts: [port('r1')] })
    expect(facePorts(device, 'front').map((p) => p.id)).toEqual(['f1'])
    expect(facePorts(device, 'rear').map((p) => p.id)).toEqual(['r1'])
    // A mount saved before the rear view has no rear list at all.
    expect(facePorts(makeDevice(), 'rear')).toEqual([])
  })

  it('tells which face a port is on', () => {
    const device = makeDevice({ rearPorts: [port('r1')] })
    expect(portFace(device, 'f1')).toBe('front')
    expect(portFace(device, 'r1')).toBe('rear')
    expect(portFace(device, 'nope')).toBeNull()
    expect(portFace(undefined, 'f1')).toBeNull()
    expect(findPort(device, 'r1')?.id).toBe('r1')
  })

  it('draws a plain rear until a rear plate is picked', () => {
    expect(faceFaceplateId(makeDevice(), 'front')).toBe('server-1u')
    expect(faceFaceplateId(makeDevice(), 'rear')).toBe('rear-blank')
    expect(faceFaceplateId(makeDevice({ rearFaceplateId: 'rear-switch' }), 'rear')).toBe('rear-switch')
  })

  it('never draws a front plate, or an unknown one, on the rear', () => {
    expect(faceFaceplateId(makeDevice({ rearFaceplateId: 'switch-24' }), 'rear')).toBe('rear-blank')
    expect(faceFaceplateId(makeDevice({ rearFaceplateId: 'gone' }), 'rear')).toBe('rear-blank')
  })
})

describe('cables and faces', () => {
  const devices = [
    makeDevice({ id: 'a', ports: [port('a-f')], rearPorts: [port('a-r')] }),
    makeDevice({ id: 'b', uStart: 2, ports: [port('b-f')], rearPorts: [port('b-r')] }),
  ]
  const front = cable('c-front', ['a', 'a-f'], ['b', 'b-f'])
  const rear = cable('c-rear', ['a', 'a-r'], ['b', 'b-r'])
  const dangling = cable('c-gone', ['a', 'removed'], ['b', 'removed-too'])

  it('reads a cable\'s face from the ports it ends on', () => {
    expect(cableFace(front, devices)).toBe('front')
    expect(cableFace(rear, devices)).toBe('rear')
  })

  it('keeps a cable whose ports are gone on the front, where it always was', () => {
    expect(cableFace(dangling, devices)).toBe('front')
  })

  it('shows each face only its own cables', () => {
    const all = [front, rear, dangling]
    expect(cablesOnFace(all, devices, 'front').map((c) => c.id)).toEqual(['c-front', 'c-gone'])
    expect(cablesOnFace(all, devices, 'rear').map((c) => c.id)).toEqual(['c-rear'])
  })
})
