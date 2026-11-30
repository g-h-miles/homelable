"""The Python faceplate catalog is a hand copy of the frontend one.

A plate added, resized or reported here drifts silently otherwise: a mount would
be seeded with the wrong footprint or the wrong ports, and the renderer would
draw something else than the tool said it mounted. This parses faceplates.ts and
compares, the way test_node_types_sync.py does for NODE_TYPES.
"""

import re
from pathlib import Path

import pytest

from app.faceplates import (
    DEFAULT_REAR_FACEPLATE_ID,
    DEVICE_TYPE_BY_FACEPLATE,
    FACEPLATE_BY_DEVICE_TYPE,
    FACEPLATES,
    NAS_BAND,
    REAR_FACEPLATES,
    bank,
    face_of,
)

FRONTEND_FACEPLATES = (
    Path(__file__).resolve().parents[2] / "frontend" / "src" / "rack" / "faceplates.ts"
)

# Constants faceplates.ts writes its dimensions in terms of.
_CONSTANTS = {"RACK_COLUMNS": 12, "NAS_U": 5}


def _number(expression: str) -> int:
    """`RACK_COLUMNS / 6` and friends, resolved to the int the TS produces.

    A literal, a named constant, or a constant divided by a literal — the only
    three shapes the catalog uses. Parsed rather than evaluated.
    """
    resolved = expression.strip().rstrip(",")
    match = re.fullmatch(r"(\w+)(?:\s*/\s*(\d+))?", resolved)
    assert match, f"Unparsable dimension {expression!r} in faceplates.ts"
    term, divisor = match.group(1), match.group(2)
    value = _CONSTANTS[term] if term in _CONSTANTS else int(term)
    return value // int(divisor) if divisor else value


def _entries(catalog: str = "FACEPLATES") -> list[str]:
    """The source of every entry of one catalog array — the front plates
    (`FACEPLATES`) or the rear ones (`REAR_FACEPLATES`)."""
    source = FRONTEND_FACEPLATES.read_text()
    start = source.index(f"export const {catalog}:")
    end = source.index("\n]\n", start)
    body = source[start:end]
    # Every catalog entry is an object opened at two-space indentation.
    entries = body.split("\n  {\n")[1:]
    assert entries, (
        f"Could not split the {catalog} array in frontend/src/rack/faceplates.ts — "
        "update this parser if the file's shape changed."
    )
    return entries


def _bank_calls(ports_source: str) -> list[dict]:
    """Every `bank({...})` in a plate's `ports:` value, as Python kwargs."""
    calls = []
    for raw in re.findall(r"bank\(\{([^}]*)\}\)", ports_source):
        kwargs: dict = {}
        for key, quoted, number in re.findall(r"(\w+):\s*(?:'([^']*)'|([\d.]+))", raw):
            kwargs[key] = quoted if number == "" else float(number)
        calls.append({
            "type": kwargs["type"],
            "count": int(kwargs["count"]),
            "x": kwargs["x"],
            "w": kwargs["w"],
            "per_row": int(kwargs["perRow"]) if "perRow" in kwargs else None,
            "prefix": kwargs.get("prefix", "P"),
            "start": int(kwargs.get("start", 1)),
        })
    return calls


def _parse(entry: str) -> dict:
    plate = {
        "id": re.search(r"id: '([^']+)'", entry).group(1),
        "label": re.search(r"label: '([^']+)'", entry).group(1),
        "kind": re.search(r"kind: '([^']+)'", entry).group(1),
        "group": re.search(r"group: '([^']+)'", entry).group(1),
        "u_height": _number(re.search(r"uHeight: ([^,\n]+)", entry).group(1)),
        "col_span": _number(re.search(r"colSpan: ([^,\n]+)", entry).group(1)),
        # Optional in the TS: a plate that names no face is a front plate.
        "face": match.group(1) if (match := re.search(r"face: '([^']+)'", entry)) else "front",
    }
    # `ports:` is the last key of every entry, so everything after it is the
    # port declaration — and nothing from `elements:` (which has `count:` of its
    # own, for outlets) can leak in.
    ports_source = entry[entry.index("ports:"):]
    ports: list[dict] = []
    for call in _bank_calls(ports_source):
        ports.extend(bank(**call))
    if "nasPorts(" in ports_source:
        ports = [{**p, "y": NAS_BAND} for p in ports]
    if "mirrored(" in ports_source:
        ports = [{**p, "x": 1 - p["x"]} for p in ports]
    plate["ports"] = ports
    return plate


@pytest.mark.parametrize(
    ("ts_name", "catalog"),
    [("FACEPLATES", FACEPLATES), ("REAR_FACEPLATES", REAR_FACEPLATES)],
    ids=["front", "rear"],
)
def test_faceplates_in_sync_with_frontend(ts_name, catalog):
    frontend = [_parse(entry) for entry in _entries(ts_name)]
    frontend_ids = [p["id"] for p in frontend]
    catalog_ids = [p["id"] for p in catalog]

    assert catalog_ids == frontend_ids, (
        f"mcp/app/faceplates.py {ts_name} is out of sync with "
        "frontend/src/rack/faceplates.ts.\n"
        f"Missing: {[i for i in frontend_ids if i not in catalog_ids]}\n"
        f"Extra: {[i for i in catalog_ids if i not in frontend_ids]}\n"
        "(order matters — it is the order the picker shows)"
    )

    by_id = {p["id"]: p for p in catalog}
    for expected in frontend:
        plate = by_id[expected["id"]]
        for field in ("label", "kind", "group", "u_height", "col_span"):
            assert plate[field] == expected[field], (
                f"Faceplate '{expected['id']}' {field}: catalog has {plate[field]!r}, "
                f"faceplates.ts has {expected[field]!r}"
            )
        assert face_of(plate) == expected["face"], (
            f"Faceplate '{expected['id']}' face: catalog has {face_of(plate)!r}, "
            f"faceplates.ts has {expected['face']!r}"
        )
        assert len(plate["ports"]) == len(expected["ports"]), (
            f"Faceplate '{expected['id']}' has {len(plate['ports'])} ports, "
            f"faceplates.ts declares {len(expected['ports'])}"
        )
        for port, want in zip(plate["ports"], expected["ports"]):
            assert port["label"] == want["label"] and port["type"] == want["type"], (
                f"Faceplate '{expected['id']}' port {port['label']}/{port['type']} "
                f"does not match {want['label']}/{want['type']}"
            )
            assert port["x"] == pytest.approx(want["x"]), f"{expected['id']} {port['label']} x"
            assert port["y"] == pytest.approx(want["y"]), f"{expected['id']} {port['label']} y"


def _ts_record(name: str) -> dict[str, str]:
    source = FRONTEND_FACEPLATES.read_text()
    match = re.search(rf"const {name}: Record<string, string> = \{{(.*?)\n\}}", source, re.S)
    assert match, f"Could not locate {name} in frontend/src/rack/faceplates.ts"
    return dict(re.findall(r"'?([\w-]+)'?:\s*'([^']+)'", match.group(1)))


def test_faceplate_suggestion_maps_in_sync():
    assert FACEPLATE_BY_DEVICE_TYPE == _ts_record("FACEPLATE_BY_DEVICE_TYPE"), (
        "mcp/app/faceplates.py FACEPLATE_BY_DEVICE_TYPE is out of sync with faceplates.ts"
    )
    assert DEVICE_TYPE_BY_FACEPLATE == _ts_record("DEVICE_TYPE_BY_FACEPLATE"), (
        "mcp/app/faceplates.py DEVICE_TYPE_BY_FACEPLATE is out of sync with faceplates.ts"
    )


def test_every_faceplate_is_reachable_by_id():
    """A plate the catalog lists but `get_faceplate` cannot return would make
    every tool that names it fail."""
    from app.faceplates import get_faceplate

    for plate in [*FACEPLATES, *REAR_FACEPLATES]:
        assert get_faceplate(plate["id"]) is plate
    assert get_faceplate("no-such-plate") is None


def test_each_catalog_holds_one_face():
    """A rear plate in the front catalog would be offered as a front panel, and
    mounted as one."""
    assert all(face_of(plate) == "front" for plate in FACEPLATES)
    assert REAR_FACEPLATES and all(face_of(plate) == "rear" for plate in REAR_FACEPLATES)


def test_default_rear_plate_in_sync():
    source = FRONTEND_FACEPLATES.read_text()
    match = re.search(r"export const DEFAULT_REAR_FACEPLATE_ID = '([^']+)'", source)
    assert match, "Could not locate DEFAULT_REAR_FACEPLATE_ID in faceplates.ts"
    assert match.group(1) == DEFAULT_REAR_FACEPLATE_ID
    assert DEFAULT_REAR_FACEPLATE_ID in [p["id"] for p in REAR_FACEPLATES]


def test_custom_plates_carry_their_face(tmp_path):
    """custom-faceplates.json passes `face` through, front by default, so each
    custom plate joins the catalog of the side it dresses."""
    import json

    from app.faceplates import _load_custom

    custom = tmp_path / "custom-faceplates.json"
    custom.write_text(json.dumps({"plates": [
        {"id": "x-front", "label": "X front", "kind": "device", "group": "Custom",
         "uHeight": 2, "colSpan": 12, "ports": []},
        {"id": "x-rear", "label": "X rear", "kind": "device", "group": "Custom", "face": "rear",
         "uHeight": 2, "colSpan": 12,
         "ports": [{"label": "lan", "type": "rj45", "x": 0.5, "y": 0.5}]},
    ]}))

    front, rear = _load_custom(custom)
    assert (front["id"], face_of(front)) == ("x-front", "front")
    assert (rear["id"], face_of(rear)) == ("x-rear", "rear")
    assert rear["ports"] == [{"label": "lan", "type": "rj45", "x": 0.5, "y": 0.5}]
    assert (rear["u_height"], rear["col_span"]) == (2, 12)
    # No file at all — the stock build — adds nothing.
    assert _load_custom(tmp_path / "absent.json") == []
