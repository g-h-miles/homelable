/**
 * The two faces of a rack.
 *
 * A mount has a front panel and a rear panel, each with its own plate and its
 * own ports. Every rule that depends on which one is on screen lives here, so
 * the canvas, the cable layer and the store cannot disagree about it.
 */
import { getRearFaceplate } from './faceplates'
import type { Cable, Port, RackDevice, RackFace } from '@/types'

export const RACK_FACES: RackFace[] = ['front', 'rear']

/** The ports a mount carries on `face`. */
export function facePorts(device: RackDevice, face: RackFace): Port[] {
  return face === 'rear' ? device.rearPorts ?? [] : device.ports
}

/** The plate a mount is drawn with on `face`. */
export function faceFaceplateId(device: RackDevice, face: RackFace): string {
  if (face === 'front') return device.faceplateId
  return getRearFaceplate(device.rearFaceplateId).id
}

/** Which face of the mount a port is on, or null when it has no such port. */
export function portFace(device: RackDevice | undefined, portId: string): RackFace | null {
  if (!device) return null
  if (device.ports.some((p) => p.id === portId)) return 'front'
  if (device.rearPorts?.some((p) => p.id === portId)) return 'rear'
  return null
}

/** A port of a mount, whichever face it is on. */
export function findPort(device: RackDevice | undefined, portId: string): Port | undefined {
  return (
    device?.ports.find((p) => p.id === portId) ?? device?.rearPorts?.find((p) => p.id === portId)
  )
}

/** The source face, falling back to the target for an older dangling cable. */
export function cableFace(cable: Cable, devices: RackDevice[]): RackFace {
  const from = devices.find((d) => d.id === cable.from.deviceId)
  const to = cable.to && devices.find((d) => d.id === cable.to?.deviceId)
  return portFace(from, cable.from.portId) ?? (cable.to && portFace(to || undefined, cable.to.portId)) ?? 'front'
}

/** Cross-face cables appear on both sides, each showing the local endpoint. */
export function cablesOnFace(cables: Cable[], devices: RackDevice[], face: RackFace): Cable[] {
  const faceOfPort = new Map<string, RackFace>()
  for (const device of devices) {
    for (const port of device.ports) faceOfPort.set(`${device.id}:${port.id}`, 'front')
    for (const port of device.rearPorts ?? []) faceOfPort.set(`${device.id}:${port.id}`, 'rear')
  }
  return cables.filter(({ from, to }) => {
    const start = faceOfPort.get(`${from.deviceId}:${from.portId}`)
    const end = to && faceOfPort.get(`${to.deviceId}:${to.portId}`)
    return start === face || end === face || (!start && !end && face === 'front')
  })
}

export function describeCablePort(devices: RackDevice[], ref: Cable['from']) {
  const device = devices.find((d) => d.id === ref.deviceId)
  return {
    device: device?.label ?? ref.deviceId,
    port: findPort(device, ref.portId)?.label ?? ref.portId,
    face: portFace(device, ref.portId),
  }
}
