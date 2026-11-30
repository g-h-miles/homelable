import { beforeEach, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { cableScheduleCsv, cableScheduleRows } from '../cableSchedule'
import { CableSchedule } from '../components/CableSchedule'
import { useRackStore } from '../store'

beforeEach(() => {
  const store = useRackStore.getState()
  store.loadDemo()
  const [source, target] = useRackStore.getState().devices
  const from = { deviceId: source.id, portId: 'rear-out' }
  store.setPorts(source.id, [{ id: from.portId, label: 'Out', type: 'phoenix', x: 0.5, y: 0.5 }], 'rear')
  useRackStore.setState({ cables: [] })

  store.addCable(from, { deviceId: target.id, portId: target.ports[0].id }, { label: 'Zone 10', type: 'analog' })
  const second = store.addCable(from, 'Room "2"', { label: 'Zone 2' })!
  store.updateCable(second, { properties: [{ key: 'Length', value: '20 ft', icon: null, visible: false }] })
})

it('sorts the schedule with both endpoint faces and includes hidden properties', () => {
  render(<CableSchedule />)
  fireEvent.click(screen.getByRole('button', { name: 'Cable schedule' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Cable schedule' }))
  const label = dialog.getByRole('button', { name: 'Label' })
  fireEvent.click(label)
  expect(dialog.getAllByRole('row')[1]).toHaveTextContent('Zone 2')
  expect(dialog.getAllByRole('row')[1]).toHaveTextContent('Length: 20 ft')
  fireEvent.click(label)
  expect(dialog.getAllByRole('row')[1]).toHaveTextContent('Zone 10')
  expect(dialog.getAllByRole('row')[1]).toHaveTextContent('· rear')
  expect(dialog.getAllByRole('row')[1]).toHaveTextContent('· front')
})

it('escapes CSV fields and protects spreadsheet formula cells', () => {
  const { cables, devices } = useRackStore.getState()
  const csv = cableScheduleCsv(cableScheduleRows([{ ...cables[1], label: '=SUM(1,2)' }], devices))
  expect(csv).toMatch(/^"From","To","Type","Label","Colour","Properties"\r\n/)
  expect(csv).toContain('"Room ""2"""')
  expect(csv).toContain(',"\'=SUM(1,2)",')
  expect(csv).toContain('"Length: 20 ft"')
})
