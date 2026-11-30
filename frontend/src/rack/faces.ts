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

/**
 * The face a cable runs on.
 *
 * A cable carries no face of its own: both its ends are on the same one, and
 * that is the one. A cable whose ports are gone reads as a front cable, which
 * is where it was drawn before the rear existed.
 */
export function cableFace(cable: Cable, devices: RackDevice[]): RackFace {
  const from = devices.find((d) => d.id === cable.from.deviceId)
  const to = devices.find((d) => d.id === cable.to.deviceId)
  return portFace(from, cable.from.portId) ?? portFace(to, cable.to.portId) ?? 'front'
}

/** The cables that run on `face` — each face shows only its own. */
export function cablesOnFace(cables: Cable[], devices: RackDevice[], face: RackFace): Cable[] {
  // One lookup per device rather than a scan per cable end.
  const faceOfPort = new Map<string, RackFace>()
  for (const device of devices) {
    for (const port of device.ports) faceOfPort.set(`${device.id}:${port.id}`, 'front')
    for (const port of device.rearPorts ?? []) faceOfPort.set(`${device.id}:${port.id}`, 'rear')
  }
  return cables.filter((cable) => {
    const cableOn =
      faceOfPort.get(`${cable.from.deviceId}:${cable.from.portId}`) ??
      faceOfPort.get(`${cable.to.deviceId}:${cable.to.portId}`) ??
      'front'
    return cableOn === face
  })
}
