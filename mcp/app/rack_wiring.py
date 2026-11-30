"""Rack connector types and defaults shared by the rack and inventory tools."""

from typing import Any

PORT_CABLE_TYPE = {
    "rj45": "ethernet", "sfp": "fiber", "sfp+": "fiber",
    "hdmi": "hdmi", "rca": "analog", "xlr": "analog", "trs": "analog",
    "speaker": "speaker", "phoenix": "speaker", "db25": "db25-breakout",
    "toslink": "optical", "bnc": "digital-coax", "usb": "usb", "trigger": "trigger",
    "ac-outlet": "power", "iec-c14": "power", "iec-c13": "power",
}
CABLE_COLORS = {
    "ethernet": "#39d353", "fiber": "#f0a500", "hdmi": "#60a5fa", "analog": "#c084fc",
    "speaker": "#fb7185", "digital-coax": "#22d3ee", "optical": "#fde047",
    "db25-breakout": "#fb923c", "trigger": "#a3e635", "usb": "#94a3b8", "power": "#000000",
}
PORT_ITEMS = {
    "type": "object",
    "properties": {
        "id": {"type": "string"},
        "label": {"type": "string"},
        "type": {"type": "string", "enum": list(PORT_CABLE_TYPE)},
        "x": {"type": "number", "minimum": 0, "maximum": 1},
        "y": {"type": "number", "minimum": 0, "maximum": 1},
        "max_cables": {"type": "integer", "minimum": 1, "description": "Optional cable capacity override."},
    },
}
CABLE_FIELDS = {
    "type": {"type": "string", "enum": list(CABLE_COLORS)},
    "color": {"type": "string", "description": "Sheath colour, e.g. '#39d353'."},
    "label": {"type": ["string", "null"], "description": "Cable label, e.g. a patch reference. Null clears it."},
    "label_visible": {"type": "boolean", "description": "Print the label on the run."},
    "properties": {"type": "array", "items": {"type": "object"}, "description": "Records with key, value, icon and visible. An empty list clears them."},
}


def default_cable_type(source: dict[str, Any], target: dict[str, Any]) -> str:
    start, end = source.get("type"), target.get("type")
    if "db25" in (start, end):
        return "db25-breakout"
    return PORT_CABLE_TYPE.get(start) or PORT_CABLE_TYPE.get(end, "ethernet")


def port_cable_limit(mount: dict[str, Any], port: dict[str, Any]) -> int:
    limit = port.get("max_cables", port.get("maxCables"))
    if type(limit) is int and limit > 0:
        return limit
    if port.get("type") in ("ac-outlet", "iec-c14", "iec-c13"):
        return 1
    if port.get("type") in ("db25", "phoenix"):
        return 8
    return 2 if mount.get("faceplate_id") in ("patch-24", "patch-fiber-12") else 1
