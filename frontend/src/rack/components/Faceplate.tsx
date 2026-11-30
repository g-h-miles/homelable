/**
 * Draws a device panel — front or rear — from its template.
 *
 * Layout is pixel-based on purpose: the status LED, the name band and the port
 * artwork all keep a fixed size whatever the U height, so plates of different
 * heights line up with each other instead of scaling apart.
 */
import { memo, useId } from 'react'
import { getFaceplate } from '../faceplates'
import { U_PX } from '../layout'
import { useRackPalette } from '../rackTheme'
import { plateTextColor } from '../plateColors'
import type { DeviceStatus, FaceplateElement, Port, PortType, PortVisibility } from '@/types'

const LED_X = 9
const LED_R = 3

interface PortShapeSize {
  w: number
  h: number
}

/**
 * Port artwork is the same size on every plate — a socket is a socket, whether
 * it sits on a 1U switch or a 4U NAS. The reference is a 1U patch panel, the
 * densest thing that has to stay legible.
 */
const PORT_W = U_PX * 0.3

function portShapeSize(type: PortType, scale: number = 1): PortShapeSize {
  const w = PORT_W * scale
  return type === 'rj45' ? { w, h: w * 0.92 } : { w: w * 1.15, h: w * 0.62 }
}

/** AV connectors in a 10 × 10 square, scaled like the network sockets. */
function Jack({ type, scale, fill, stroke, active }: {
  type: PortType
  scale: number
  fill: string
  stroke: string
  active: boolean
}) {
  const pin = (x: number, y: number, r = 0.55) =>
    <circle key={`${x}:${y}`} cx={x} cy={y} r={r} fill={stroke} stroke="none" />
  const round = (r: number) => <circle r={r} />
  let shape
  switch (type) {
    case 'hdmi':
      shape = <><path d="M-5 -2.6H5v2.2L3.3 2.6h-6.6L-5-.4Z" /><path d="M-2.9 0h5.8" /></>
      break
    case 'rca':
      shape = <>{round(3.2)}{pin(0, 0, 1)}</>
      break
    case 'xlr':
      shape = <>{round(4.5)}{[pin(-1.5, -0.8), pin(1.5, -0.8), pin(0, 1.8)]}</>
      break
    case 'trs':
      shape = <>{round(3.8)}{round(2)}</>
      break
    case 'speaker':
      shape = <>{[-2.5, 2.5].map((x) => <circle key={x} cx={x} r={1.8} />)}</>
      break
    case 'phoenix':
      shape = <><rect x={-5} y={-2.7} width={10} height={5.4} rx={0.5} /><path d="M-1.7 -2.6v5.2m3.4-5.2v5.2" /></>
      break
    case 'db25':
      shape = <><path d="M-6 -3H6L4.6 3h-9.2Z" />{[-3, -1, 1, 3].map((x) => pin(x, -0.8))}{[-2, 0, 2].map((x) => pin(x, 1))}</>
      break
    case 'toslink':
      shape = <><path d="M-3.6 -3h7.2v4.5L2 3h-4l-1.6-1.5Z" /><rect x={-1.5} y={-1.2} width={3} height={2.4} /></>
      break
    case 'bnc':
      shape = <>{round(3.8)}<path d="M-5 0h1.2M3.8 0H5" />{pin(0, 0, 0.75)}</>
      break
    case 'usb':
      shape = <><rect x={-4.5} y={-2.5} width={9} height={5} rx={0.5} /><path d="M-3 .8h6" /></>
      break
    case 'trigger':
      shape = <>{round(2.6)}{pin(0, 0, 0.55)}<path d="M-4 0h1.4" /></>
      break
    case 'ac-outlet':
      shape = <><rect x={-4.5} y={-4.5} width={9} height={9} rx={2} /><path d="M-1.7-2.6v3m3.4-2.6v2.2" />{pin(0, 2.2)}</>
      break
    case 'iec-c14':
    case 'iec-c13':
      shape = <>
        <path d="M-5 3h10v-4L3-3h-6l-2 2Z" transform={type === 'iec-c13' ? 'rotate(180)' : undefined} />
        {type === 'iec-c14' ? <path d="M-2 .5v1M2 .5v1M0-2v1" /> : [pin(-2, -0.5), pin(2, -0.5), pin(0, 1.5)]}
      </>
      break
  }
  return (
    <g transform={`scale(${PORT_W * scale / 9})`} fill={fill} stroke={stroke}
      strokeWidth={active ? 1.6 : 1} strokeLinejoin="round" strokeLinecap="round">
      {shape}
    </g>
  )
}

/** RJ45 silhouette: body with the latch slot cut into the top, centred on (0,0). */
function rj45Path(w: number, h: number): string {
  const left = -w / 2
  const top = -h / 2
  const notchW = w * 0.4
  const notchH = h * 0.4
  const shoulder = (w - notchW) / 2
  return [
    `M ${left} ${top + notchH}`,
    `h ${shoulder}`,
    `v ${-notchH}`,
    `h ${notchW}`,
    `v ${notchH}`,
    `h ${shoulder}`,
    `v ${h - notchH}`,
    `h ${-w}`,
    `Z`,
  ].join(' ')
}

/** `bayFill` overrides every `strip` — the port bays a user may recolour. */
function drawElement(el: FaceplateElement, i: number, w: number, h: number, bayFill?: string) {
  switch (el.kind) {
    case 'panel':
      return null // drawn by the caller as the plate background
    case 'image': {
      // MilesHome: drawn front panel. Path is relative to the app's base URL.
      const base = import.meta.env.BASE_URL ?? '/'
      const href = el.href.startsWith('/') ? base.replace(/\/$/, '') + el.href : el.href
      return (
        <image
          key={i}
          href={href}
          x={(el.x ?? 0) * w}
          y={(el.y ?? 0) * h}
          width={(el.w ?? 1) * w}
          height={(el.h ?? 1) * h}
          preserveAspectRatio="none"
        />
      )
    }
    case 'vents': {
      const cellW = (el.w * w) / el.cols
      const cellH = (el.h * h) / el.rows
      const cells = []
      for (let r = 0; r < el.rows; r++) {
        for (let c = 0; c < el.cols; c++) {
          cells.push(
            <rect
              key={`${i}-${r}-${c}`}
              x={el.x * w + c * cellW + cellW * 0.15}
              y={el.y * h + r * cellH + cellH * 0.15}
              width={Math.max(1, cellW * 0.7)}
              height={Math.max(1, cellH * 0.7)}
              rx={1}
              fill={el.fill ?? '#141922'}
            />,
          )
        }
      }
      return <g key={i}>{cells}</g>
    }
    case 'bays': {
      const cellW = (el.w * w) / el.cols
      const cellH = (el.h * h) / el.rows
      // Tray doors are rounded; a flat 1.5px radius reads as a square hole once
      // the cells get big, as they do on a tall desktop NAS.
      const rx = Math.max(1.5, Math.min(cellW, cellH) * 0.14)
      const cells = []
      for (let r = 0; r < el.rows; r++) {
        for (let c = 0; c < el.cols; c++) {
          cells.push(
            <rect
              key={`${i}-${r}-${c}`}
              x={el.x * w + c * cellW + 1}
              y={el.y * h + r * cellH + 1}
              width={Math.max(2, cellW - 2)}
              height={Math.max(2, cellH - 2)}
              rx={rx}
              fill={el.fill ?? '#1b1f26'}
              stroke="#0d1117"
              strokeWidth={0.5}
            />,
          )
        }
      }
      return <g key={i}>{cells}</g>
    }
    case 'strip':
      return (
        <rect
          key={i}
          x={el.x * w}
          y={el.y * h}
          width={el.w * w}
          height={el.h * h}
          rx={2}
          fill={bayFill ?? el.fill}
        />
      )
    case 'outlets': {
      // Outlets are background artwork. Ports declared at these positions draw above them.
      const slotW = (el.w * w) / el.count
      const outletW = Math.min(slotW * 0.72, el.h * h * 0.9)
      const outletH = Math.min(el.h * h, outletW * 0.85)
      const cy = el.y * h + (el.h * h) / 2
      return (
        <g key={i}>
          {Array.from({ length: el.count }, (_, n) => {
            const cx = el.x * w + slotW * (n + 0.5)
            const pinW = Math.max(0.8, outletW * 0.12)
            const pinH = Math.max(1, outletH * 0.3)
            return (
              <g key={n}>
                <rect
                  x={cx - outletW / 2}
                  y={cy - outletH / 2}
                  width={outletW}
                  height={outletH}
                  rx={1.5}
                  fill="#0b0e13"
                  stroke="#4b535e"
                  strokeWidth={0.8}
                />
                <rect x={cx - outletW * 0.26 - pinW / 2} y={cy - pinH / 2} width={pinW} height={pinH} fill="#4b535e" />
                <rect x={cx - pinW / 2} y={cy - pinH / 2} width={pinW} height={pinH} fill="#4b535e" />
                <rect x={cx + outletW * 0.26 - pinW / 2} y={cy - pinH / 2} width={pinW} height={pinH} fill="#4b535e" />
              </g>
            )
          })}
        </g>
      )
    }
  }
}

interface Props {
  faceplateId: string
  label: string
  status: DeviceStatus
  ports: Port[]
  /** Rendered size in canvas pixels. */
  width: number
  height: number
  colorOverride?: string
  /** Label colour. Absent, the theme's — or dark/light ink where it would not read. */
  textColor?: string
  /** Port-bay (`strip`) fill. Absent, the template's own. */
  bayColor?: string
  selected?: boolean
  /** Hover or selection: reveals the ports of non-patch gear. */
  revealed?: boolean
  /**
   * Per-mount override of the plate's own rule. Absent (or `auto`) leaves the
   * faceplate template in charge.
   */
  portVisibility?: PortVisibility
  /**
   * Ports a drawn cable ends on. Always rendered, whatever the plate and the
   * mode: a cable must never end on an invisible socket.
   */
  revealedPortIds?: Set<string>
  /** Ports take the pointer (patch mode). */
  interactivePorts?: boolean
  /**
   * Multiplies the socket artwork.
   *
   * Sockets are a fixed pixel size so plates of different heights stay
   * comparable on the canvas (see `PORT_W`). A blown-up plate — the port
   * positioning editor — is not on the canvas and wants them to grow with it.
   */
  portScale?: number
  /** Port id -> colour of the cable plugged into it. */
  patchedPorts?: Map<string, string>
  draftPortId?: string | null
  /** Press arms the port; release over another one closes the patch. */
  onPortPointerDown?: (portId: string) => void
  onPortPointerUp?: (portId: string) => void
}

export const Faceplate = memo(function Faceplate({
  faceplateId,
  label,
  status,
  ports,
  width,
  height,
  colorOverride,
  textColor,
  bayColor,
  selected,
  revealed,
  portVisibility,
  revealedPortIds,
  interactivePorts,
  portScale,
  patchedPorts,
  draftPortId,
  onPortPointerDown,
  onPortPointerUp,
}: Props) {
  const template = getFaceplate(faceplateId)
  const palette = useRackPalette()
  const clipId = useId()
  const panel = template.elements.find((e) => e.kind === 'panel')
  const fill = colorOverride ?? (panel?.kind === 'panel' ? panel.fill : palette.plate)
  const labelFill = plateTextColor(fill, palette.text, textColor)

  // `always` and `hover` override the plate; `auto` (the default) keeps the
  // template's own rule — patch-facing gear on, everything else on focus.
  const plateAlwaysShows =
    portVisibility === 'always' || (portVisibility !== 'hover' && !!template.alwaysShowPorts)
  const showPorts = plateAlwaysShows || revealed || interactivePorts

  const labelX = template.labelBox.x * width
  const labelW = template.labelBox.w * width
  const bandY = (template.labelBox.y ?? 0.5) * height
  const fontSize = Math.max(8, Math.min(11, height * 0.42))
  const showLabel = labelW > 24 && height >= 14

  // Plates stay opaque whatever the cable visibility. Fading them let the rail
  // strips and the U grid show through the gear, which reads as a rendering
  // bug; cables are drawn above the plates anyway, so nothing needs to see
  // through them.
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ display: 'block' }}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={labelX} y={0} width={labelW} height={height} />
        </clipPath>
      </defs>

      <rect
        x={0.5}
        y={0.5}
        width={width - 1}
        height={height - 1}
        rx={2}
        fill={fill}
        stroke={selected ? palette.accent : palette.plateOutline}
        strokeWidth={selected ? 1.5 : 1}
      />

      {/* Mounting ears — a front-panel thing; the rear of a chassis has none. */}
      {template.face !== 'rear' && (
        <>
          <rect x={1.5} y={height * 0.3} width={2.5} height={height * 0.4} rx={1} fill="#0d1117" opacity={0.55} />
          <rect x={width - 4} y={height * 0.3} width={2.5} height={height * 0.4} rx={1} fill="#0d1117" opacity={0.55} />
        </>
      )}

      {template.elements.map((el, i) => drawElement(el, i, width, height, bayColor))}

      {template.statusLed && (
        <circle cx={LED_X} cy={bandY} r={LED_R} fill={palette.status[status]} />
      )}

      {showLabel && (
        <text
          x={labelX}
          y={bandY}
          clipPath={`url(#${clipId})`}
          fontSize={fontSize}
          fill={labelFill}
          dominantBaseline="central"
          textAnchor="start"
          fontFamily="Inter, system-ui, sans-serif"
        >
          {label}
        </text>
      )}

      {ports.map((port) => {
          if (!showPorts && !revealedPortIds?.has(port.id)) return null
          const cx = port.x * width
          const cy = port.y * height
          const patchColor = patchedPorts?.get(port.id)
          const isDraft = draftPortId === port.id
          const { w, h } = portShapeSize(port.type, portScale)
          const stroke = isDraft ? palette.accent : patchColor ?? palette.portBezel

          return (
            <g
              key={port.id}
              transform={`translate(${cx} ${cy})`}
              style={{
                cursor: interactivePorts ? 'crosshair' : undefined,
                pointerEvents: interactivePorts ? 'auto' : 'none',
              }}
              onPointerDown={
                interactivePorts
                  ? (e) => {
                      // Keep the press off the plate: it would start an HTML5
                      // drag of the mount instead of a cable.
                      e.stopPropagation()
                      e.preventDefault()
                      onPortPointerDown?.(port.id)
                    }
                  : undefined
              }
              onPointerUp={
                interactivePorts
                  ? (e) => {
                      e.stopPropagation()
                      onPortPointerUp?.(port.id)
                    }
                  : undefined
              }
            >
              {/* Grab area: a 6px socket is too small to aim a cable at. */}
              {interactivePorts && <circle r={Math.max(w, h) * 0.85} fill="transparent" />}
              {port.type === 'rj45' ? (
                <path
                  d={rj45Path(w, h)}
                  fill={palette.portRecess}
                  stroke={stroke}
                  strokeWidth={isDraft ? 1.4 : 0.9}
                  strokeLinejoin="round"
                />
              ) : port.type === 'sfp' || port.type === 'sfp+' ? (
                <>
                  <rect
                    x={-w / 2}
                    y={-h / 2}
                    width={w}
                    height={h}
                    rx={1}
                    fill={palette.portRecess}
                    stroke={stroke}
                    strokeWidth={isDraft ? 1.4 : 0.9}
                  />
                  <rect
                    x={-w / 2 + w * 0.18}
                    y={-h / 2 + h * 0.3}
                    width={w * 0.64}
                    height={Math.max(0.8, h * 0.22)}
                    fill={stroke}
                    opacity={0.65}
                  />
                </>
              ) : (
                <Jack type={port.type} scale={portScale ?? 1} fill={palette.portRecess} stroke={stroke} active={isDraft} />
              )}
              <title>{`${port.label} · ${port.type}`}</title>
            </g>
          )
        })}
    </svg>
  )
})
