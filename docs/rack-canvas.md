# Rack Canvas

A rack canvas is the **physical** counterpart to the network diagram: real racks,
the gear mounted in them, and the patch cables between their ports. It is a
canvas kind of its own — you create it like any other canvas, and Homelable swaps
the renderer when you switch to it.

Where the diagram answers *what talks to what*, the rack answers *what is where*:
which U a machine sits in, what plate it wears, which switch port its uplink
lands on.

> Works with **and** without the backend. In the no-backend standalone/demo build
> a rack canvas persists to your browser's local storage; the Device Inventory
> picker and the live status check are backend-only (marked 🔒 below).

---

## Feature Overview

- **Racks** — any U height, 19" or 10" wide, bottom-up or top-down numbering, per-rack frame / rail / interior colours, open or enclosed.
- **Mounted gear** — a device occupies a U range and part of a 12-column width grid, so half- and third-width machines share a U.
- **Faceplates** — a visual catalog of plates (servers, switches, routers, patch panels, UPS, PDUs, desktop NAS towers, shelves, blanks, cable managers) drawn as vector artwork that scales with the rack.
- **Ports & patching** — Network, AV and power ports, with runs between ports or to off-rack destinations.
- **Front and rear** — flip the canvas to see the racks from behind: every device wears its rear plate, with its own rear ports and its own cables.
- **Device Inventory** 🔒 — a mount points at a real inventory entry, so a rack shows the same devices your scans found, and gear you rack by hand joins that inventory.
- **Live status** 🔒 — a mount can follow the status check already configured on the matching diagram node, and light its plate LED accordingly.
- **Import links** 🔒 — derive patches from the physical links already drawn on your diagrams, as often as you like.

---

## Create a rack canvas

1. Open the **canvas switcher** at the top of the left sidebar.
2. Click **New Canvas**.
3. Under **Kind**, pick **Rack** (the other kind, *Diagram*, is the usual node/link canvas).
4. Name it, pick an icon, and create.

A canvas cannot change kind afterwards — a diagram and a rack store different
things. Deleting a rack canvas deletes its racks, mounts and cables with it;
duplicating a canvas duplicates them too.

---

## Add a rack

**Add Rack** in the header drops a new rack on the canvas. Drag it anywhere; a
canvas can hold as many as you like, and cables can run between them.

**Double-click the rack chrome** (the frame, not a device) to open its settings:

| Setting | What it does |
|---|---|
| Name / Location | Free text — "Baie salon", "Garage", … |
| U height | How many mountable U the rack has (42 by default). |
| Width | 19" or 10" — drives the drawn inner width. |
| Numbering | `bottom-up` or `top-down`. **Labels only** — gear never moves. |
| Show U numbers | Print the U scale on the rails. |
| Enclosed | Draw side panels / a closed chassis. |
| Colours | Frame, rails and interior. Defaults come from your app theme. |
| Delete | Removes the rack and everything mounted in it. |

---

## Mount a device

Click **+ Device** in the left sidebar, or drag an accessory from the sidebar
tray straight onto a rack. The device modal offers three sources:

- **Device Inventory entry** 🔒 — pick something already discovered. The field
  opens the real Device Inventory, with its search, source and type filters, and
  it opens pre-filtered to **rackable** hardware (no light bulbs, no sockets).
  A device already mounted on this canvas is refused.
- **New device** — for hardware no scan can find (a patch panel, a PDU, an
  unmanaged switch). It is created as a normal Device Inventory entry tagged
  **Rack devices**, so you can search, filter, hide and delete it like any other.
- **Accessory** — rack-only furniture: blanking plate, shelf, cable manager.
  These are not devices and never appear in the inventory.

Then set:

| Field | Notes |
|---|---|
| Label | Shown on the plate. |
| Faceplate | Opens the visual catalog — see below. |
| U position / height | `U` is counted **from the bottom rail**, whatever the numbering setting prints. |
| Column / width | Full, half, third, sixth or quarter of the rack width. |
| Status | A fixed colour, or **Check device** 🔒 — see below. |
| Colour | Overrides the plate's default tint. |
| Ports | The connectors, seeded by the faceplate and editable afterwards. Select a port to override its cable limit. |
| Rear panel | The other side of the device: its rear plate, rear colour and rear ports — see [Rear view](#rear-view). |

**Double-click a plate** to reopen this modal on an existing mount; a single
click only selects it. **Unmount** takes the device out of the rack — it stays in
the Device Inventory.

### Linked device 🔒

Under the port list, a mount that stands for a real device prints what is known
about that box: name, type, hostname, IP, MAC, OS, the status check it runs, the
canvas it is drawn on, when it was last seen, and the services discovery
fingerprinted on it.

It is read-only — edit those facts in the Device Inventory or on the logical
canvas, not in the rack — and an accessory shows nothing at all. A device that is
on no diagram still prints everything discovery found about it; only the
canvas-side lines go missing, and the panel says *Not on a logical canvas.*

**Link to another device…** points the plate at a different Device Inventory
entry — the whole inventory, not just the devices you approved onto a diagram.
Use it when you created the gear from the rack (the entry starts empty, with just
a name) or when the plate ended up on the wrong twin of two look-alike hosts. The
plate takes the entry's IP, MAC, services, status and — unless you renamed it —
its name, **Check device** becomes available if that device is on a diagram, and
the link is saved with the rest of the canvas. A device already mounted elsewhere
in the design is not offered: one entry, one plate. The empty placeholder the
rack created for the plate is removed from the inventory once nothing uses it.

### Placement rules

- A drop **snaps to the nearest free slot**; a placement that cannot work
  previews in red.
- Drag a mounted device inside its rack to move it — same snapping.
- **Growing** a device, by hand or by picking a taller plate, relocates it to the
  nearest slot that takes the new size. Only a rack with no such slot refuses the
  edit, and it tells you so.

---

## Faceplates

The **Faceplate** field opens a catalog, not a dropdown of names: every plate is
drawn with the real renderer, at its real relative width and U height, grouped by
family and searchable.

| Family | Examples |
|---|---|
| Servers | 1U, 1U with drive bays, 2U with bays, 4U storage, half-width SFF, third-width mini PC |
| Network | 8 / 24 / 48-port switches, 1U router |
| Patch | 24-port copper panel, 12-port fibre panel |
| Storage | 2U NAS, desktop NAS towers in 2, 4 and 5 bays |
| Power | 2U UPS, 1U PDU |
| Accessories | Blanking plate, shelf, cable manager |
| Rear panels | Plain rear, 1U and 2U server rears, switch rear, patch panel rear — see [Rear view](#rear-view) |

Picking a plate **reseeds the ports** it comes with; your own port edits are kept
until you change plate again. Plates are drawn as vector artwork in relative
coordinates, so they stay correct at any rack width and U height, and their
colours follow the active app theme.

---

## Ports and patching

Ports are drawn at a fixed size across plates. The editor offers RJ45, SFP and
SFP+ for networking, and HDMI, RCA, XLR, ¼″ TRS, speaker terminals, Phoenix
(Euroblock), DB25, TOSLINK, BNC, USB and 3.5 mm trigger for AV. Power ports are
NEMA 5-15R (`ac-outlet`), IEC C14 inlets and IEC C13 receptacles.
To cable sockets drawn by a plate's outlet artwork, place power ports over
them. Stock plates with only outlet artwork have no patch points there.

Patch-facing gear (switches, patch panels) shows its ports permanently;
everything else reveals them on hover, on selection, or when cables are shown.

To cable:

1. Click **Patch** in the header.
2. **Drag from one port to another** — a dashed rubber band follows the pointer.
   Clicking the two ports in turn works just as well. **Escape** drops a
   half-drawn patch.
3. For a run to another room or wall plate, click its rack port, choose
   **Off-rack**, and enter the destination. The run ends in a tag outside the
   nearest rack rail.
4. For a front-to-rear run, click the source port, switch faces, and click the
   destination port. Each face shows a stub naming the port on the other side.
5. Click **Exit patching** when done — the canvas returns to the cable visibility
   it had before.

A port takes one cable by default. DB25 and Phoenix ports take eight, and
legacy patch panel ports take two. Select a port in the editor to set a
different **Cable limit**. Mixed connectors are allowed. DB25 at either end
defaults to a DB25 breakout. Other runs default to the source connector's
kind, which you can change in the cable panel.

To unplug: **click the cable** (it gets an accent halo), then press
**Delete/Backspace** or click **Unplug** in the header. A stray click never
destroys a patch.

A header select controls what you see: cables **on hover**, **always**, or
**hidden**. Cables
pan and zoom with the canvas and may run from one rack to another. A cable you
have selected stays drawn whatever that select says.

### Documenting a cable

**Click a cable** — patching or not — and a panel opens on the right:

| Field | What it does |
|---|---|
| Endpoints | The two ports or the off-rack destination. Read-only: move a patch by unplugging it and drawing it again. |
| Type | The cable kind sets its line style and default colour. A custom colour stays when the kind changes. |
| Colour | The sheath colours you actually have on the shelf, plus a free hex field for anything else. |
| Label | A name for the run — "Uplink to core", a patch-panel reference. **Show on canvas** prints it next to the cable. |
| Properties | Anything else worth recording: length, VLAN, speed, category, patch reference. Same editor as a node's properties on a diagram — a label, a value, an optional icon, and an eye that decides whether it shows on the canvas. |
| Unplug cable | Removes the patch. The devices and their ports stay. |

What you tick as visible is drawn on a small plate at the middle of the run, so a
rack photo exports with its cable lengths and VLANs on it. Everything else stays
in the panel, one click away.

### Cable schedule

Click **Cable schedule** to list the whole design, including cables on either
face and every property. Click a column heading to sort, and **Export CSV**
to download the rows in that order for printing or sharing.

### Import links 🔒

**Import links** derives patches from the physical links (ethernet, fibre, vlan,
cluster) already drawn on your diagrams, matching both ends to mounts that point
at those nodes. Run it as often as you like: a pair of devices already cabled
is left alone, so a second run after racking more gear only adds what is
missing.

---

## Rear view

A rack has two sides. **Front / Rear** in the header flips the whole canvas:

- Every device is drawn **mirrored left to right** — a mini PC on the left of a
  shared U is on the right once you walk round the rack — at the same U and the
  same size. The U numbers stay on the same side, so U12 is still U12.
- Each device wears its **rear plate** and shows its **rear ports**. A device
  with no rear plate yet shows a plain plate carrying its name.
- Each face shows the runs attached to its ports. A rack printed with *· rear*
  in its title is the rear, so an exported image says which side it is.

Moving and mounting gear works the same in both views — a device dropped on the
left in the rear view lands on the right of the rack.

### Rear plate and rear ports

Double-click a device and open **Rear panel** at the bottom of the modal (it
opens by itself when the canvas is showing the rear):

| Field | Notes |
|---|---|
| Rear plate | Opens the catalog on its rear plates: a plain rear, 1U and 2U server rears (PSU, vents, network ports), a switch rear (power inlet, management port), a patch panel rear. Picking one **reseeds the rear ports**, like the front. |
| Panel | Overrides the rear plate's tint. |
| Rear ports | The same port list and **Position** editor the front has, for the ports on the back. |

A rear plate never resizes a device — the front plate sets its height and width,
and the rear plate is drawn to that size. Like the front panel, the rear belongs
to the **Device Inventory** entry 🔒: a device wears the same rear in every rack,
and it can be edited from the inventory's device modal too. Rack furniture
(blanks, shelves, cable managers) has no rear editor and always shows a plain rear.

### Patching on the rear

Switch to **Rear** and click **Patch** to wire rear ports. On a run spanning
both faces, the two tags represent one cable and the schedule shows both
endpoint faces.

> **Patch panels.** Before the rear view, a patch panel port took two cables —
> the wall run and the patch to the switch — because there was only a front to
> hang them on. That still works, and canvases cabled that way are untouched.
> For new work, give the panel the **Patch panel rear 24** plate and land the
> wall runs on its rear ports: each rear port sits behind the front port of the
> same number.

---

## Status 🔒

A mount's **Status** is either pinned by hand (online / offline / unknown) or set
to **Check device**: the plate then follows the status check already configured
on the matching diagram node (ping, HTTP, SSH, …) and its LED lights accordingly.

The rack runs no checker of its own — it reads the result of the one your diagram
already performs. So:

- **Check device** is only offered when the mount resolves to a diagram node.
- Losing that link drops the mount back to `unknown`, rather than leaving it on a
  status nothing answers for.
- The refresh polls every 60 s, and only while at least one mount is on
  **Check device**.

---

## Saving

Like the diagram canvas, a rack canvas is **saved explicitly** — **Save Rack** in
the left sidebar, or the header's save button. Nothing is written behind your
back unless you turn on **Autosave** in Settings.

The sidebar footer counts racks, mounts, cables and free U instead of the
diagram's online/offline tally. **PNG export** works here too, and exports
whichever face — front or rear — is on screen.

---

## Known limits

- No half-depth pairing: a device takes its slot on both faces, so two short devices cannot share a U back to back.
- No 0U side-mounted PDU.
- No power draw or outlet budgeting.
- No undo/redo on a rack canvas (the diagram canvas keeps its own).
- Rack canvases are not shown by the read-only [Live View](../README.md#live-view-read-only-public-canvas).
- The MCP server can read and edit a rack canvas, front and rear, but its save is last-writer-wins:
  an AI write while you have the canvas open with unsaved changes loses one side.

---

## See also

- [FEATURES.md](../FEATURES.md) — every feature, one page.
- [Device Inventory](../FEATURES.md#12-device-inventory-) — where racked devices live.
- `frontend/src/rack/README.md` — the developer reference for this canvas.
