/**
 * The device's front panel, edited away from any rack — the editor the Device
 * Inventory embeds.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DeviceFaceplateEditor } from '../components/DeviceFaceplateEditor'
import { emptyRackModel, type DeviceRackModel } from '../deviceRackModel'
import { getFaceplate } from '../faceplates'
import { RACK_COLUMNS } from '@/types'

const model: DeviceRackModel = {
  faceplateId: 'switch-24',
  uHeight: 1,
  colSpan: RACK_COLUMNS,
  color: null,
  ports: [{ id: 'p1', label: 'eth0', type: 'rj45', x: 0.2, y: 0.5 }],
}

function draw(over: Partial<React.ComponentProps<typeof DeviceFaceplateEditor>> = {}) {
  const onChange = vi.fn()
  render(
    <DeviceFaceplateEditor
      value={model}
      label="sw-01"
      status="online"
      editable
      onChange={onChange}
      {...over}
    />,
  )
  return { onChange }
}

describe('emptyRackModel', () => {
  it('takes its size from the plate, so a new model is never 0U', () => {
    const plate = getFaceplate('server-2u-bays')
    expect(emptyRackModel('server-2u-bays')).toEqual({
      faceplateId: 'server-2u-bays',
      uHeight: plate.uHeight,
      colSpan: plate.colSpan,
      color: null,
      ports: [],
    })
  })
})

describe('DeviceFaceplateEditor', () => {
  it('offers nothing to edit in read-only mode, only the plate and its summary', () => {
    draw({ editable: false })

    expect(screen.getByTestId('faceplate-stage')).toBeInTheDocument()
    expect(screen.queryByLabelText('Faceplate')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add port' })).toBeNull()
    expect(screen.getByText(/Switch 24 ports.*1U.*1 port$/)).toBeInTheDocument()
  })

  it('edits the ports through the same list the rack modal uses', () => {
    const { onChange } = draw()
    fireEvent.change(screen.getByLabelText('Port eth0 label'), { target: { value: 'wan' } })

    expect(onChange.mock.calls.at(-1)![0].ports[0].label).toBe('wan')
  })

  it('reseeds the size from the plate that was picked, and keeps the ports', () => {
    const { onChange } = draw()
    fireEvent.click(screen.getByLabelText('Faceplate'))
    fireEvent.click(screen.getByRole('button', { name: /Server 2U — 8 bays/ }))

    const next = onChange.mock.calls.at(-1)![0] as DeviceRackModel
    expect(next.faceplateId).toBe('server-2u-bays')
    expect(next.uHeight).toBe(getFaceplate('server-2u-bays').uHeight)
    // The ports belong to the device, not to the plate it happens to wear.
    expect(next.ports).toEqual(model.ports)
  })

  it('clamps a typed height to what a rack can hold', () => {
    const { onChange } = draw()
    fireEvent.change(screen.getByLabelText('Height (U)'), { target: { value: '999' } })

    expect(onChange.mock.calls.at(-1)![0].uHeight).toBe(48)
  })

  it('clears the colour override rather than writing a default hex', () => {
    const { onChange } = draw({ value: { ...model, color: '#ff6e00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))

    expect(onChange.mock.calls.at(-1)![0].color).toBeNull()
  })
})

describe('DeviceFaceplateEditor colours', () => {
  it('edits the label and port-bay colours of the inventory plate', () => {
    const { onChange } = draw()
    fireEvent.change(screen.getByLabelText('Label colour'), { target: { value: '#111111' } })
    expect(onChange.mock.calls.at(-1)![0]).toMatchObject({ textColor: '#111111', color: null })
    fireEvent.change(screen.getByLabelText('Port bay colour'), { target: { value: '#cccccc' } })
    expect(onChange.mock.calls.at(-1)![0]).toMatchObject({ bayColor: '#cccccc' })
  })
})

describe('DeviceFaceplateEditor — rear panel', () => {
  const openRear = () => fireEvent.click(screen.getByRole('button', { name: 'Rear panel' }))
  const withRear: DeviceRackModel = {
    ...model,
    rearFaceplateId: 'rear-switch',
    rearPorts: [{ id: 'r1', label: 'mgmt1', type: 'rj45', x: 0.77, y: 0.5 }],
  }

  it('names the rear folded away, and draws it on demand even read-only', () => {
    draw({ editable: false, value: withRear })
    expect(screen.getByRole('button', { name: 'Rear panel' })).toHaveTextContent(
      'Switch rear — power inlet · 1 port',
    )
    expect(screen.getAllByTestId('faceplate-stage')).toHaveLength(1)

    openRear()
    expect(screen.getAllByTestId('faceplate-stage')).toHaveLength(2)
    // Read-only: the plate, and nothing to change it with.
    expect(screen.queryByLabelText('Rear plate')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add rear port' })).toBeNull()
  })

  it('seeds the ports of a rear plate picked for a device that had no rear', () => {
    const { onChange } = draw()
    openRear()
    fireEvent.click(screen.getByLabelText('Rear plate'))
    fireEvent.click(screen.getByRole('button', { name: 'Server rear 1U — PSU, 2 RJ45' }))

    const next = onChange.mock.calls.at(-1)![0] as DeviceRackModel
    expect(next.rearFaceplateId).toBe('rear-server-1u')
    expect(next.rearPorts!.map((p) => p.label)).toEqual(['eth1', 'eth2'])
    // The front panel is not the rear's business.
    expect(next.faceplateId).toBe(model.faceplateId)
    expect(next.ports).toEqual(model.ports)
  })

  it('keeps rear ports a cable may already name when the rear plate changes', () => {
    const { onChange } = draw({ value: withRear })
    openRear()
    fireEvent.click(screen.getByLabelText('Rear plate'))
    fireEvent.click(screen.getByRole('button', { name: 'Server rear 1U — PSU, 2 RJ45' }))

    const next = onChange.mock.calls.at(-1)![0] as DeviceRackModel
    expect(next.rearFaceplateId).toBe('rear-server-1u')
    expect(next.rearPorts).toEqual(withRear.rearPorts)
  })

  it('edits the rear ports and the rear colour', () => {
    const { onChange } = draw({ value: withRear })
    openRear()
    fireEvent.change(screen.getByLabelText('Rear port mgmt1 label'), { target: { value: 'ipmi' } })
    expect((onChange.mock.calls.at(-1)![0] as DeviceRackModel).rearPorts![0].label).toBe('ipmi')

    fireEvent.change(screen.getByLabelText('Rear colour override'), { target: { value: '#445566' } })
    expect((onChange.mock.calls.at(-1)![0] as DeviceRackModel).rearColor).toBe('#445566')
  })
})
