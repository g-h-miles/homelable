"""Rack canvas tools.

The rack canvas is a design whose `design_type` is `rack`: racks, the gear
mounted in them, and port-to-port cables. Its persistence is one full-state
endpoint — `POST /api/v1/racks/save` upserts what it is sent and prunes the rest
— so every write here is load, mutate, save the whole thing back.

Two consequences worth knowing:

* The save is last-writer-wins with no versioning. A write made while the user
  has the rack canvas open with unsaved changes loses one side's work. The
  load/save window is a single dispatch, so it is small, not zero.
* A mount's plates, colours and ports — front and rear — belong to the
  *inventory row*, not to the mount: `/racks/save` writes them through to
  `device_inventory` itself (backend/app/api/routes/racks.py), so nothing here
  has to patch the inventory to make a faceplate change stick.

A mount has two faces. `ports` and `faceplate_id` are its front; `rear_ports`
and `rear_faceplate_id` its rear, drawn by the canvas' rear view. A port id is
unique across both, and a cable joins two ports of the same face.
"""

import uuid
from typing import Any, cast
from urllib.parse import quote

from mcp.types import Tool

from .backend_client import backend, safe_id
from .faceplates import (
    FACEPLATES,
    RACK_COLUMNS,
    REAR_FACEPLATES,
    face_of,
    get_faceplate,
    suggest_faceplate,
)
from .rack_layout import can_place, find_slot, free_units

# Capacity the UI allows. The backend accepts 1..100; the rack canvas stops at
# 48, and a rack this side of that bound is one the user can still edit by hand.
MIN_RACK_U = 1
MAX_RACK_U = 48

DEFAULT_RACK_STYLE = {
    "frame": "#1c2129",
    "rail": "#39424f",
    "interior": "#0d1117",
    "showNumbers": True,
    "enclosed": False,
}

# Cable type implied by the port a patch starts from, and the sheath colour that
# goes with it (frontend/src/rack/rackDefaults.ts).
PORT_CABLE_TYPE = {"rj45": "ethernet", "sfp": "fiber", "sfp+": "fiber"}
CABLE_COLORS = {"ethernet": "#39d353", "fiber": "#f0a500"}

WIDTH_STANDARDS = ["19", "10"]
NUMBERINGS = ["bottom-up", "top-down"]
FACES = ["front", "rear"]
# Where each face keeps its ports on a mount row.
_PORTS_KEY = {"front": "ports", "rear": "rear_ports"}

_DESIGN_ID = {
    "design_id": {"type": "string", "description": "Rack design id. Use list_designs to find one (design_type 'rack')."},
}


# --- State round-trip -------------------------------------------------------
# GET returns rows carrying `design_id`; the save schemas do not have that field
# (it is top-level on the request), so echoing a row back verbatim is a 422.
def _savable(row: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in row.items() if k != "design_id"}


async def _load_state(design_id: str) -> dict[str, Any]:
    return cast(dict[str, Any], await backend.get(f"/api/v1/racks?design_id={quote(safe_id(design_id, field='design id'))}"))


async def _save_state(design_id: str, state: dict[str, Any]) -> dict[str, Any]:
    return await backend.post("/api/v1/racks/save", {
        "design_id": design_id,
        "racks": [_savable(r) for r in state["racks"]],
        "devices": [_savable(d) for d in state["devices"]],
        "cables": [_savable(c) for c in state["cables"]],
        # Pan/zoom shares the design's CanvasState row and is overwritten on
        # every save: not echoing what the load returned resets the user's view.
        "viewport": state.get("viewport") or {},
    })


def _rack_or_raise(state: dict[str, Any], rack_id: str) -> dict[str, Any]:
    for rack in state["racks"]:
        if rack["id"] == rack_id:
            return rack
    known = ", ".join(f"{r['id']} ({r['name']})" for r in state["racks"]) or "none"
    raise ValueError(f"Unknown rack {rack_id}. Racks on this design: {known}")


def _mount_or_raise(state: dict[str, Any], mount_id: str) -> dict[str, Any]:
    for device in state["devices"]:
        if device["id"] == mount_id:
            return device
    raise ValueError(f"Unknown mount {mount_id}. Call get_rack to list the mounts.")


def _placement(row: dict[str, Any]) -> dict[str, Any]:
    return {k: row[k] for k in ("u_start", "u_height", "col_start", "col_span")}


# --- Slimming ---------------------------------------------------------------
def _slim_rack(rack: dict[str, Any], devices: list[dict[str, Any]]) -> dict[str, Any]:
    mounted = [d for d in devices if d["rack_id"] == rack["id"]]
    return {
        "id": rack["id"],
        "name": rack["name"],
        "u_height": rack["u_height"],
        "width_standard": rack["width_standard"],
        "numbering": rack["numbering"],
        "location": rack.get("location"),
        "mount_count": len(mounted),
        "free_u": free_units(rack, devices),
    }


def _slim_mount(device: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": device["id"],
        "label": device["label"],
        "u_start": device["u_start"],
        "u_height": device["u_height"],
        "col_start": device["col_start"],
        "col_span": device["col_span"],
        "faceplate_id": device["faceplate_id"],
        "status": device.get("status"),
        "device_id": device.get("device_id"),
        "node_id": device.get("node_id"),
        "ports": _slim_ports(device, "front"),
        # The rear side. `rear_faceplate_id` is None until one is picked; the
        # canvas then draws a plain rear.
        "rear_faceplate_id": device.get("rear_faceplate_id"),
        "rear_ports": _slim_ports(device, "rear"),
    }


def _slim_ports(device: dict[str, Any], face: str) -> list[dict[str, Any]]:
    return [
        {"id": p.get("id"), "label": p.get("label"), "type": p.get("type")}
        for p in _face_ports(device, face)
    ]


def _slim_cable(cable: dict[str, Any], by_mount: dict[str, dict[str, Any]]) -> dict[str, Any]:
    def endpoint(mount_id: str, port_id: str) -> dict[str, Any]:
        mount = by_mount.get(mount_id) or {}
        found = _find_port(mount, port_id)
        return {
            "mount_id": mount_id,
            "device": mount.get("label"),
            "port_id": port_id,
            "port": found[0].get("label") if found else None,
        }

    return {
        "id": cable["id"],
        "type": cable["type"],
        "color": cable.get("color"),
        "label": cable.get("label"),
        "face": _cable_face(cable, by_mount),
        "from": endpoint(cable["from_device_id"], cable["from_port_id"]),
        "to": endpoint(cable["to_device_id"], cable["to_port_id"]),
    }


def _slim_inventory_item(item: dict[str, Any]) -> dict[str, Any]:
    out = {
        "id": item["id"],
        "label": item["label"],
        "suggested_type": item.get("suggested_type"),
        "ip": item.get("ip"),
        "status": item.get("status"),
        "discovery_source": item.get("discovery_source"),
        "racked": item.get("racked", False),
        # Already wearing a front panel: mount_device reuses it as-is.
        "modelled": bool(item.get("rack_faceplate_id")),
    }
    if item.get("rack_faceplate_id"):
        out["faceplate_id"] = item["rack_faceplate_id"]
    if item.get("rack_rear_faceplate_id"):
        out["rear_faceplate_id"] = item["rack_rear_faceplate_id"]
    if item.get("node_id"):
        out["node_id"] = item["node_id"]
    return out


# --- Ports ------------------------------------------------------------------
def _seed_ports(plate: dict[str, Any]) -> list[dict[str, Any]]:
    """Template ports with fresh ids — the ids are the device's, and a cable is
    the only thing that ever refers to one."""
    return [{**port, "id": str(uuid.uuid4())} for port in plate["ports"]]


def _face_ports(mount: dict[str, Any], face: str) -> list[dict[str, Any]]:
    """The ports a mount carries on one face. `rear_ports` is absent on a row
    from a backend that predates the rear view."""
    return [p for p in mount.get(_PORTS_KEY[face]) or [] if isinstance(p, dict)]


def _find_port(mount: dict[str, Any], port_id: str) -> tuple[dict[str, Any], str] | None:
    """A port by id, with the face it is on. Ids are unique across both faces."""
    for face in FACES:
        for port in _face_ports(mount, face):
            if port.get("id") == port_id:
                return port, face
    return None


def _cable_face(cable: dict[str, Any], by_mount: dict[str, dict[str, Any]]) -> str:
    """The face a cable runs on, read off the ports it ends on. One whose ports
    are gone reads as a front cable, which is where it was drawn before the
    rear existed."""
    for end in ("from", "to"):
        found = _find_port(by_mount.get(cable[f"{end}_device_id"]) or {}, cable[f"{end}_port_id"])
        if found:
            return found[1]
    return "front"


def _resolve_port(mount: dict[str, Any], ref: str, face: str = "front") -> tuple[dict[str, Any], str]:
    """A port named by id, or case-insensitively by label (`eth1`, `P12`).

    An id is looked up on both faces — it is unique, so it says which face it
    is on. A label is looked up on `face` only: the front and the rear of a
    server both have an `eth1`. Returns the port and the face it is on.
    """
    by_id = _find_port(mount, ref)
    if by_id:
        return by_id
    ports = _face_ports(mount, face)
    matches = [p for p in ports if str(p.get("label", "")).lower() == ref.lower()]
    if len(matches) == 1:
        return matches[0], face
    labels = ", ".join(str(p.get("label")) for p in ports) or "none"
    if len(matches) > 1:
        raise ValueError(f"Port '{ref}' is ambiguous on {mount['label']}. Use the port id.")
    other = "front" if face == "rear" else "rear"
    hint = ""
    if any(str(p.get("label", "")).lower() == ref.lower() for p in _face_ports(mount, other)):
        hint = f". '{ref}' is a {other} port: pass face='{other}' to patch that side"
    # The front wording is the one this tool always used.
    what, listed = ("rear port", "Rear ports") if face == "rear" else ("port", "Ports")
    raise ValueError(f"Unknown {what} '{ref}' on {mount['label']}. {listed}: {labels}{hint}")


def _cable_on_port(state: dict[str, Any], mount_id: str, port_id: str) -> dict[str, Any] | None:
    for cable in state["cables"]:
        if (cable["from_device_id"] == mount_id and cable["from_port_id"] == port_id) or (
            cable["to_device_id"] == mount_id and cable["to_port_id"] == port_id
        ):
            return cable
    return None


# --- Tools ------------------------------------------------------------------
_GEOMETRY_FIELDS = {
    "u_start": {"type": "integer", "description": "1-based U, counted from the bottom rail. Omit to take the first free slot."},
    "col_start": {"type": "integer", "description": f"Left column, 0..{RACK_COLUMNS - 1}. Default 0."},
    "col_span": {"type": "integer", "description": f"Width in columns of the {RACK_COLUMNS}-column grid (full 12, half 6, third 4, quarter 3). Default: the faceplate's."},
    "u_height": {"type": "integer", "description": "Height in U. Default: the faceplate's."},
}

RACK_TOOLS = [
    Tool(name="list_racks", description="List the racks on a rack design with their capacity, mount count and free U.", inputSchema={
        "type": "object",
        "required": ["design_id"],
        "properties": {**_DESIGN_ID},
    }),
    Tool(name="get_rack", description="Full contents of a rack design: every rack, the gear mounted in it with its front ports (`ports`), its rear plate and rear ports (`rear_faceplate_id`, `rear_ports`), and the cables patched between them, each tagged with the face it runs on.", inputSchema={
        "type": "object",
        "required": ["design_id"],
        "properties": {
            **_DESIGN_ID,
            "rack_id": {"type": "string", "description": "Narrow to one rack. Omit for every rack on the design."},
        },
    }),
    Tool(name="list_rack_inventory", description="Device Inventory entries that can be racked on this design, each flagged with whether it is already mounted and whether it already has a faceplate.", inputSchema={
        "type": "object",
        "required": ["design_id"],
        "properties": {**_DESIGN_ID},
    }),
    Tool(name="list_faceplates", description="The faceplate catalog: plate id, what it represents, the face it dresses (front or rear), its height in U and its width in columns. Pick an id from here rather than guessing one.", inputSchema={
        "type": "object",
        "properties": {
            "face": {"type": "string", "enum": FACES, "description": "Narrow to the plates of one face. Omit for both."},
        },
    }),
    Tool(name="create_rack", description="Add an empty rack to a rack design.", inputSchema={
        "type": "object",
        "required": ["design_id", "name"],
        "properties": {
            **_DESIGN_ID,
            "name": {"type": "string"},
            "u_height": {"type": "integer", "description": f"Capacity in U, {MIN_RACK_U}..{MAX_RACK_U}. Default 24."},
            "width_standard": {"type": "string", "enum": WIDTH_STANDARDS, "description": "Rack width in inches. Default 19."},
            "numbering": {"type": "string", "enum": NUMBERINGS, "description": "Which way the printed U labels run. Default bottom-up."},
            "location": {"type": "string", "description": "Where the rack physically is (room, site)."},
            "pos_x": {"type": "number", "description": "Canvas position. Default: to the right of the last rack."},
            "pos_y": {"type": "number"},
        },
    }),
    Tool(name="update_rack", description="Rename, resize, relocate or move a rack. A shrink relocates the mounts it would push above the top rail, and is refused when one has nowhere to go.", inputSchema={
        "type": "object",
        "required": ["design_id", "rack_id"],
        "properties": {
            **_DESIGN_ID,
            "rack_id": {"type": "string"},
            "name": {"type": "string"},
            "u_height": {"type": "integer", "description": f"New capacity in U, clamped to {MIN_RACK_U}..{MAX_RACK_U}."},
            "width_standard": {"type": "string", "enum": WIDTH_STANDARDS},
            "numbering": {"type": "string", "enum": NUMBERINGS},
            "location": {"type": "string"},
            "pos_x": {"type": "number"},
            "pos_y": {"type": "number"},
        },
    }),
    Tool(name="delete_rack", description="Delete a rack, the gear mounted in it and the cables patched to that gear. The Device Inventory is untouched.", inputSchema={
        "type": "object",
        "required": ["design_id", "rack_id"],
        "properties": {**_DESIGN_ID, "rack_id": {"type": "string"}},
    }),
    Tool(name="mount_device", description="Mount a Device Inventory entry in a rack. The faceplate defaults to the one the device already wears, else the one its type suggests; the slot defaults to the lowest that fits.", inputSchema={
        "type": "object",
        "required": ["design_id", "rack_id", "inventory_device_id"],
        "properties": {
            **_DESIGN_ID,
            "rack_id": {"type": "string"},
            "inventory_device_id": {"type": "string", "description": "Inventory entry to mount. Call list_rack_inventory for ids."},
            "faceplate_id": {"type": "string", "description": "Override the faceplate. Call list_faceplates for ids."},
            "label": {"type": "string", "description": "Override the plate's printed name. Defaults to the inventory label."},
            **_GEOMETRY_FIELDS,
        },
    }),
    Tool(name="mount_accessory", description="Mount rack furniture that has no inventory entry behind it: a blank panel, a shelf, a cable manager.", inputSchema={
        "type": "object",
        "required": ["design_id", "rack_id", "faceplate_id"],
        "properties": {
            **_DESIGN_ID,
            "rack_id": {"type": "string"},
            "faceplate_id": {"type": "string", "description": "Call list_faceplates; the 'Accessories' group is what belongs here."},
            "label": {"type": "string", "description": "Printed name. Defaults to the faceplate's."},
            **_GEOMETRY_FIELDS,
        },
    }),
    Tool(name="unmount_device", description="Take gear out of a rack, along with the cables patched to it. The Device Inventory entry survives.", inputSchema={
        "type": "object",
        "required": ["design_id", "mount_id"],
        "properties": {**_DESIGN_ID, "mount_id": {"type": "string", "description": "Mount id from get_rack — not the inventory device id."}},
    }),
    Tool(name="move_device", description="Move a mount to another slot, or to another rack on the same design. Refused when the target is occupied or out of bounds.", inputSchema={
        "type": "object",
        "required": ["design_id", "mount_id"],
        "properties": {
            **_DESIGN_ID,
            "mount_id": {"type": "string"},
            "rack_id": {"type": "string", "description": "Move to this rack. Omit to stay in the current one."},
            "u_start": {"type": "integer", "description": "1-based U, counted from the bottom rail."},
            "col_start": {"type": "integer", "description": f"Left column, 0..{RACK_COLUMNS - 1}."},
        },
    }),
    Tool(name="set_device_faceplate", description="Give a mount a different faceplate, on its front (the default) or its rear. Reseeds that face's ports, dropping the cables patched to the old ones; the other face and its cables are untouched. A front plate also relocates the mount when it no longer fits where it sits; a rear plate never resizes it.", inputSchema={
        "type": "object",
        "required": ["design_id", "mount_id", "faceplate_id"],
        "properties": {
            **_DESIGN_ID,
            "mount_id": {"type": "string"},
            "faceplate_id": {"type": "string", "description": "A plate of the face being set. Call list_faceplates for ids."},
            "face": {"type": "string", "enum": FACES, "default": "front", "description": "Which side of the device to dress. Default front."},
        },
    }),
    Tool(name="patch_cable", description="Patch a cable between two ports on the same face of the rack. Ports are named by label (eth1, P12) or by id. One cable per port; the cable type follows the port it starts from. A cable from a front port to a rear port is refused.", inputSchema={
        "type": "object",
        "required": ["design_id", "from_mount_id", "from_port", "to_mount_id", "to_port"],
        "properties": {
            **_DESIGN_ID,
            "from_mount_id": {"type": "string"},
            "from_port": {"type": "string", "description": "Port label or id on the source mount."},
            "to_mount_id": {"type": "string"},
            "to_port": {"type": "string", "description": "Port label or id on the target mount."},
            "face": {"type": "string", "enum": FACES, "default": "front", "description": "The face port labels are looked up on. Default front; pass 'rear' to patch rear ports by label. A port id needs no face."},
            "color": {"type": "string", "description": "Sheath colour, e.g. '#39d353'. Defaults to the type's."},
            "label": {"type": "string", "description": "Cable label, e.g. a patch reference."},
            "label_visible": {"type": "boolean", "description": "Print the label on the run. Default false."},
        },
    }),
    Tool(name="unpatch_cable", description="Remove a patched cable, front or rear.", inputSchema={
        "type": "object",
        "required": ["design_id", "cable_id"],
        "properties": {**_DESIGN_ID, "cable_id": {"type": "string"}},
    }),
]

RACK_TOOL_NAMES = {tool.name for tool in RACK_TOOLS}


async def dispatch_rack(name: str, args: dict) -> Any:
    design_id: str = args.get("design_id") or ""

    # --- Reads --------------------------------------------------------------
    if name == "list_faceplates":
        wanted_face = _face_arg(args, default=None)
        return [
            {
                "id": plate["id"],
                "label": plate["label"],
                "group": plate["group"],
                "kind": plate["kind"],
                "face": face_of(plate),
                "u_height": plate["u_height"],
                "col_span": plate["col_span"],
                "port_count": len(plate["ports"]),
            }
            for plate in [*FACEPLATES, *REAR_FACEPLATES]
            if wanted_face is None or face_of(plate) == wanted_face
        ]

    if name == "list_racks":
        state = await _load_state(design_id)
        return [_slim_rack(r, state["devices"]) for r in state["racks"]]

    if name == "get_rack":
        state = await _load_state(design_id)
        rack_id = args.get("rack_id")
        racks = [r for r in state["racks"] if rack_id is None or r["id"] == rack_id]
        if rack_id is not None and not racks:
            _rack_or_raise(state, rack_id)
        wanted = {r["id"] for r in racks}
        mounts = [d for d in state["devices"] if d["rack_id"] in wanted]
        by_mount = {d["id"]: d for d in state["devices"]}
        mount_ids = {d["id"] for d in mounts}
        return {
            "racks": [
                {
                    **_slim_rack(rack, state["devices"]),
                    "devices": [_slim_mount(d) for d in mounts if d["rack_id"] == rack["id"]],
                }
                for rack in racks
            ],
            "cables": [
                _slim_cable(c, by_mount)
                for c in state["cables"]
                if c["from_device_id"] in mount_ids or c["to_device_id"] in mount_ids
            ],
        }

    if name == "list_rack_inventory":
        data = cast(dict[str, Any], await backend.get(f"/api/v1/racks/inventory?design_id={quote(safe_id(design_id, field='design id'))}"))
        return [_slim_inventory_item(item) for item in data.get("items", [])]

    # --- Writes -------------------------------------------------------------
    if name == "create_rack":
        state = await _load_state(design_id)
        u_height = _clamp_u(args.get("u_height", 24))
        # Lay a new rack out to the right of the last one, as the canvas does.
        count = len(state["racks"])
        rack = {
            "id": str(uuid.uuid4()),
            "name": args["name"],
            "u_height": u_height,
            "width_standard": args.get("width_standard", "19"),
            "numbering": args.get("numbering", "bottom-up"),
            "location": args.get("location"),
            "style": dict(DEFAULT_RACK_STYLE),
            "pos_x": args.get("pos_x", 80 + count * 620),
            "pos_y": args.get("pos_y", 60),
        }
        state["racks"].append(rack)
        await _save_state(design_id, state)
        return {"rack_id": rack["id"], "name": rack["name"], "u_height": u_height}

    if name == "update_rack":
        state = await _load_state(design_id)
        rack = _rack_or_raise(state, args["rack_id"])
        previous_height = rack["u_height"]

        for field in ("name", "width_standard", "numbering", "location", "pos_x", "pos_y"):
            if field in args:
                rack[field] = args[field]
        if "u_height" in args:
            rack["u_height"] = _clamp_u(args["u_height"])

        if rack["u_height"] < previous_height:
            _relocate_after_shrink(state, rack)

        await _save_state(design_id, state)
        return {"rack_id": rack["id"], "name": rack["name"], "u_height": rack["u_height"]}

    if name == "delete_rack":
        state = await _load_state(design_id)
        rack = _rack_or_raise(state, args["rack_id"])
        dropped = {d["id"] for d in state["devices"] if d["rack_id"] == rack["id"]}
        state["racks"] = [r for r in state["racks"] if r["id"] != rack["id"]]
        state["devices"] = [d for d in state["devices"] if d["id"] not in dropped]
        cables_before = len(state["cables"])
        state["cables"] = [
            c
            for c in state["cables"]
            if c["from_device_id"] not in dropped and c["to_device_id"] not in dropped
        ]
        await _save_state(design_id, state)
        return {
            "deleted": rack["id"],
            "unmounted": len(dropped),
            "cables_removed": cables_before - len(state["cables"]),
        }

    if name == "mount_device":
        return await _mount_device(design_id, args)

    if name == "mount_accessory":
        state = await _load_state(design_id)
        rack = _rack_or_raise(state, args["rack_id"])
        plate = _plate_or_raise(args["faceplate_id"], "front")
        slot = _slot_or_raise(rack, state["devices"], args, plate)
        mount = {
            "id": str(uuid.uuid4()),
            "rack_id": rack["id"],
            "device_id": None,
            "node_id": None,
            "label": args.get("label") or plate["label"],
            "faceplate_id": plate["id"],
            "color": None,
            "status": "unknown",
            "port_visibility": "auto",
            "ports": _seed_ports(plate),
            # Rack furniture has no rear worth describing: a plain one is drawn.
            "rear_faceplate_id": None,
            "rear_color": None,
            "rear_ports": [],
            **slot,
        }
        state["devices"].append(mount)
        await _save_state(design_id, state)
        return {"mount_id": mount["id"], "rack_id": rack["id"], "faceplate_id": plate["id"], **slot}

    if name == "unmount_device":
        state = await _load_state(design_id)
        mount = _mount_or_raise(state, args["mount_id"])
        state["devices"] = [d for d in state["devices"] if d["id"] != mount["id"]]
        cables_before = len(state["cables"])
        state["cables"] = [
            c
            for c in state["cables"]
            if c["from_device_id"] != mount["id"] and c["to_device_id"] != mount["id"]
        ]
        await _save_state(design_id, state)
        return {
            "unmounted": mount["id"],
            "label": mount["label"],
            "cables_removed": cables_before - len(state["cables"]),
            "inventory_device_id": mount.get("device_id"),
        }

    if name == "move_device":
        state = await _load_state(design_id)
        mount = _mount_or_raise(state, args["mount_id"])
        rack = _rack_or_raise(state, args.get("rack_id") or mount["rack_id"])
        target = {
            **_placement(mount),
            **({"u_start": args["u_start"]} if "u_start" in args else {}),
            **({"col_start": args["col_start"]} if "col_start" in args else {}),
        }
        if not can_place(rack, state["devices"], {**target, "rack_id": rack["id"]}, mount["id"]):
            raise ValueError(
                f"{mount['label']} does not fit at U {target['u_start']}, column "
                f"{target['col_start']} in {rack['name']}: out of bounds or occupied. "
                "Call get_rack to see what is there."
            )
        mount["rack_id"] = rack["id"]
        mount.update(target)
        await _save_state(design_id, state)
        return {"mount_id": mount["id"], "rack_id": rack["id"], **target}

    if name == "set_device_faceplate":
        state = await _load_state(design_id)
        mount = _mount_or_raise(state, args["mount_id"])
        rack = _rack_or_raise(state, mount["rack_id"])
        face = _face_arg(args)
        plate = _plate_or_raise(args["faceplate_id"], face)

        if face == "rear":
            # The front plate owns the mount's size and slot: a rear plate only
            # swaps what the rear view draws and the ports it carries.
            mount["rear_faceplate_id"] = plate["id"]
            mount["rear_ports"] = _seed_ports(plate)
            removed = _drop_stale_cables(state, mount)
            await _save_state(design_id, state)
            return {
                "mount_id": mount["id"],
                "face": "rear",
                "rear_faceplate_id": plate["id"],
                "rear_ports": len(mount["rear_ports"]),
                "cables_removed": removed,
            }

        desired = {
            "u_start": mount["u_start"],
            "u_height": plate["u_height"],
            "col_start": mount["col_start"],
            "col_span": plate["col_span"],
        }
        placed = find_slot(rack, state["devices"], desired, mount["id"])
        if placed is None:
            raise ValueError(
                f"{rack['name']} has no free slot for a {plate['u_height']}U x "
                f"{plate['col_span']}-column plate. Free some room or pick a smaller faceplate."
            )
        mount["faceplate_id"] = plate["id"]
        mount["ports"] = _seed_ports(plate)
        mount.update(placed)

        # Cables point at front port ids that no longer exist on this mount. The
        # rear is another plate: its ports and the cables on them stay.
        removed = _drop_stale_cables(state, mount)
        await _save_state(design_id, state)
        return {
            "mount_id": mount["id"],
            "faceplate_id": plate["id"],
            "cables_removed": removed,
            **placed,
        }

    if name == "patch_cable":
        state = await _load_state(design_id)
        source = _mount_or_raise(state, args["from_mount_id"])
        target = _mount_or_raise(state, args["to_mount_id"])
        face = _face_arg(args)
        from_port, from_face = _resolve_port(source, args["from_port"], face)
        to_port, to_face = _resolve_port(target, args["to_port"], face)
        if source["id"] == target["id"] and from_port["id"] == to_port["id"]:
            raise ValueError("A cable cannot patch a port to itself.")
        # The canvas draws one face at a time: a front-to-rear cable would end
        # on a plate that is not on screen, and the backend refuses to store it.
        if from_face != to_face:
            raise ValueError(
                "A cable cannot run from a front port to a rear port: "
                f"{source['label']} {from_port['label']} is on the {from_face}, "
                f"{target['label']} {to_port['label']} is on the {to_face}. "
                "Patch front to front or rear to rear."
            )

        for mount, port in ((source, from_port), (target, to_port)):
            existing = _cable_on_port(state, mount["id"], port["id"])
            if existing is not None:
                raise ValueError(
                    f"{mount['label']} port {port['label']} is already patched "
                    f"(cable {existing['id']}). Unpatch it first."
                )

        cable_type = PORT_CABLE_TYPE.get(str(from_port.get("type")), "ethernet")
        cable = {
            "id": str(uuid.uuid4()),
            "from_device_id": source["id"],
            "from_port_id": from_port["id"],
            "to_device_id": target["id"],
            "to_port_id": to_port["id"],
            "type": cable_type,
            "color": args.get("color") or CABLE_COLORS[cable_type],
            "label": args.get("label"),
            "label_visible": args.get("label_visible", False),
            "properties": [],
        }
        state["cables"].append(cable)
        await _save_state(design_id, state)
        return {
            "cable_id": cable["id"],
            "type": cable_type,
            "face": from_face,
            "from": f"{source['label']} {from_port['label']}",
            "to": f"{target['label']} {to_port['label']}",
        }

    if name == "unpatch_cable":
        state = await _load_state(design_id)
        cable_id = args["cable_id"]
        cable = next((c for c in state["cables"] if c["id"] == cable_id), None)
        if cable is None:
            raise ValueError(f"Unknown cable {cable_id}. Call get_rack to list the cables.")
        face = _cable_face(cable, {d["id"]: d for d in state["devices"]})
        state["cables"] = [c for c in state["cables"] if c["id"] != cable_id]
        await _save_state(design_id, state)
        return {"unpatched": cable_id, "face": face}

    raise ValueError(f"Unknown rack tool: {name}")


def _clamp_u(value: Any) -> int:
    """The rack canvas' own capacity bounds. The backend takes up to 100 U, but a
    rack outside 1..48 is one the UI's own controls cannot edit back."""
    return max(MIN_RACK_U, min(MAX_RACK_U, int(value)))


def _face_arg(args: dict[str, Any], default: str | None = "front") -> str | None:
    """The `face` argument, validated. Tools that predate the rear view never
    send one, and keep meaning the front."""
    face = args.get("face", default)
    if face is not None and face not in FACES:
        raise ValueError(f"Unknown face '{face}'. Use 'front' or 'rear'.")
    return face


def _plate_or_raise(faceplate_id: str, face: str | None = None) -> dict[str, Any]:
    """The plate, checked against the face it is meant for when one is given."""
    plate = get_faceplate(faceplate_id)
    if plate is None:
        raise ValueError(f"Unknown faceplate '{faceplate_id}'. Call list_faceplates for the catalog.")
    if face is not None and face_of(plate) != face:
        raise ValueError(
            f"'{faceplate_id}' is a {face_of(plate)} plate and cannot dress the {face} of a "
            f"device. Call list_faceplates with face='{face}' for the plates that can."
        )
    return plate


def _drop_stale_cables(state: dict[str, Any], mount: dict[str, Any]) -> int:
    """Remove the cables on `mount` whose port is gone, and count them.

    Run after one face's ports were reseeded: a cable on that face now names an
    id the mount no longer has, and one on the other face still finds its port.
    """
    known = {p.get("id") for face in FACES for p in _face_ports(mount, face)}
    before = len(state["cables"])
    state["cables"] = [
        c
        for c in state["cables"]
        if not (c["from_device_id"] == mount["id"] and c["from_port_id"] not in known)
        and not (c["to_device_id"] == mount["id"] and c["to_port_id"] not in known)
    ]
    return before - len(state["cables"])


def _slot_or_raise(
    rack: dict[str, Any],
    devices: list[dict[str, Any]],
    args: dict[str, Any],
    plate: dict[str, Any],
    u_height: int | None = None,
    col_span: int | None = None,
) -> dict[str, Any]:
    desired = {
        "u_start": args.get("u_start", 1),
        "u_height": args.get("u_height") or u_height or plate["u_height"],
        "col_start": args.get("col_start", 0),
        "col_span": args.get("col_span") or col_span or plate["col_span"],
    }
    slot = find_slot(rack, devices, desired)
    if slot is None:
        raise ValueError(
            f"{rack['name']} has no free slot for a {desired['u_height']}U x "
            f"{desired['col_span']}-column plate ({free_units(rack, devices)}U free)."
        )
    return slot


def _relocate_after_shrink(state: dict[str, Any], rack: dict[str, Any]) -> None:
    """Move the mounts a shrink pushed above the top rail down into the rack.

    Placed one at a time against the layout decided so far, so two relocated
    mounts cannot be handed the same slot. Refuses the whole edit when one has
    nowhere to go, rather than dropping a mount off the rack — the rule the
    canvas applies (frontend/src/rack/store.ts:492).
    """
    mounted = [d for d in state["devices"] if d["rack_id"] == rack["id"]]
    pushed_out = [d for d in mounted if d["u_start"] + d["u_height"] - 1 > rack["u_height"]]
    if not pushed_out:
        return

    pushed_ids = {d["id"] for d in pushed_out}
    settled = [d for d in mounted if d["id"] not in pushed_ids]
    for device in pushed_out:
        slot = find_slot(
            rack, settled, {**_placement(device), "u_start": rack["u_height"]}, device["id"]
        )
        if slot is None:
            raise ValueError(
                f"Cannot shrink {rack['name']} to {rack['u_height']}U: {device['label']} "
                "would sit above the top rail and there is no free slot left for it."
            )
        device.update(slot)
        settled.append(device)


async def _mount_device(design_id: str, args: dict[str, Any]) -> dict[str, Any]:
    state = await _load_state(design_id)
    rack = _rack_or_raise(state, args["rack_id"])

    inventory = cast(
        dict[str, Any], await backend.get(f"/api/v1/racks/inventory?design_id={quote(safe_id(design_id, field='design id'))}")
    )
    item = next(
        (i for i in inventory.get("items", []) if i["id"] == args["inventory_device_id"]), None
    )
    if item is None:
        raise ValueError(
            f"Unknown inventory device {args['inventory_device_id']}, or its type cannot be "
            "racked. Call list_rack_inventory for what is available."
        )
    if item.get("racked"):
        raise ValueError(
            f"{item['label']} is already mounted on this design. Use move_device to "
            "relocate it, or unmount_device first."
        )

    # The inventory row owns the front panel: a device racked before keeps the
    # plate it wears, and only a never-racked one falls back to its type's.
    plate_id = args.get("faceplate_id") or item.get("rack_faceplate_id") or suggest_faceplate(
        item.get("suggested_type")
    )
    plate = _plate_or_raise(plate_id, "front")
    # The stored size and ports only apply to the plate they were measured on.
    modelled = item.get("rack_faceplate_id") == plate["id"]

    slot = _slot_or_raise(
        rack,
        state["devices"],
        args,
        plate,
        u_height=item.get("rack_u_height") if modelled else None,
        col_span=item.get("rack_col_span") if modelled else None,
    )
    ports = (
        [dict(p) for p in item.get("rack_ports") or []]
        if modelled
        else _seed_ports(plate)
    )

    mount = {
        "id": str(uuid.uuid4()),
        "rack_id": rack["id"],
        "device_id": item["id"],
        "node_id": item.get("node_id"),
        "label": args.get("label") or item["label"],
        "faceplate_id": plate["id"],
        "color": item.get("rack_color") if modelled else None,
        # The save writes the front panel back to the inventory row, so leaving
        # these out would wipe the row's own label / port-bay colours.
        "text_color": item.get("rack_text_color") if modelled else None,
        "bay_color": item.get("rack_bay_color") if modelled else None,
        "status": item.get("status", "unknown"),
        "port_visibility": "auto",
        "ports": ports,
        # The rear is its own plate: a device racked before keeps it, whichever
        # front plate is picked here. Port ids are the device's, reused as-is.
        "rear_faceplate_id": item.get("rack_rear_faceplate_id"),
        "rear_color": item.get("rack_rear_color"),
        "rear_ports": [dict(p) for p in item.get("rack_rear_ports") or []],
        **slot,
    }
    state["devices"].append(mount)
    await _save_state(design_id, state)
    return {
        "mount_id": mount["id"],
        "rack_id": rack["id"],
        "label": mount["label"],
        "faceplate_id": plate["id"],
        "ports": len(ports),
        **slot,
    }
