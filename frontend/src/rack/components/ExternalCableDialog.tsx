import { useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useRackStore } from '../store'

export function ExternalCableDialog() {
  const draft = useRackStore((s) => s.cableDraft)
  const addCable = useRackStore((s) => s.addCable)
  const cancelCableDraft = useRackStore((s) => s.cancelCableDraft)
  const selectCable = useRackStore((s) => s.selectCable)
  const [open, setOpen] = useState(false)
  const [destination, setDestination] = useState('')
  const [error, setError] = useState(false)

  return (
    <Dialog open={open} onOpenChange={(next) => {
      setOpen(next)
      if (next) {
        setDestination('')
        setError(false)
      }
    }}>
      <DialogTrigger render={<Button size="sm" variant="ghost" className="gap-1.5 text-muted-foreground" />}>
        <ArrowUpRight size={14} /> Off-rack
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Off-rack cable</DialogTitle></DialogHeader>
        <form className="flex flex-col gap-3" onSubmit={(event) => {
          event.preventDefault()
          const id = draft && addCable(draft, destination)
          if (!id) {
            setError(true)
            return
          }
          setOpen(false)
          cancelCableDraft()
          selectCable(id)
        }}>
          <Label htmlFor="external-cable-destination">Destination</Label>
          <Input id="external-cable-destination" value={destination} onChange={(e) => setDestination(e.target.value)} />
          {error && <p role="alert" className="text-destructive">The source port is unavailable or at its cable limit.</p>}
          <Button type="submit" disabled={!destination.trim()} className="self-end">Add cable</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
