#!/usr/bin/env python3
"""把 docs/物品清单.xlsx 导出为 temp/xlsx_dump.json（仅标准库，确定性输出）。

设计源只读；产物被 .gitignore 忽略，构建与测试不得依赖它。
"""

from __future__ import annotations

import json
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
XLSX = ROOT / "docs" / "物品清单.xlsx"
OUTPUT = ROOT / "temp" / "xlsx_dump.json"

NS_MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
NS_REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
NS_PKG_REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"

CELL_REF = re.compile(r"^([A-Z]+)(\d+)$")


def column_index(letters: str) -> int:
    value = 0
    for char in letters:
        value = value * 26 + (ord(char) - ord("A") + 1)
    return value - 1


def read_xml(archive: zipfile.ZipFile, name: str) -> ET.Element:
    return ET.fromstring(archive.read(name))


def shared_strings(archive: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in archive.namelist():
        return []
    root = read_xml(archive, "xl/sharedStrings.xml")
    values: list[str] = []
    for item in root.findall(f"{NS_MAIN}si"):
        values.append("".join(node.text or "" for node in item.iter(f"{NS_MAIN}t")))
    return values


def sheet_targets(archive: zipfile.ZipFile) -> list[tuple[str, str]]:
    workbook = read_xml(archive, "xl/workbook.xml")
    rels = read_xml(archive, "xl/_rels/workbook.xml.rels")
    rel_map = {
        rel.attrib["Id"]: rel.attrib["Target"]
        for rel in rels.findall(f"{NS_PKG_REL}Relationship")
    }
    result: list[tuple[str, str]] = []
    sheets = workbook.find(f"{NS_MAIN}sheets")
    if sheets is None:
        return []
    for sheet in sheets:
        name = sheet.attrib["name"]
        rel_id = sheet.attrib[f"{NS_REL}id"]
        target = rel_map[rel_id]
        if target.startswith("/"):
            target = target[1:]
        elif not target.startswith("xl/"):
            target = "xl/" + target
        result.append((name, target))
    return result


def cell_text(cell: ET.Element, strings: list[str]) -> str:
    kind = cell.attrib.get("t")
    if kind == "inlineStr":
        return "".join(node.text or "" for node in cell.iter(f"{NS_MAIN}t"))
    if kind == "s":
        value = cell.find(f"{NS_MAIN}v")
        index = int(value.text) if value is not None and value.text is not None else -1
        return strings[index] if 0 <= index < len(strings) else ""
    value = cell.find(f"{NS_MAIN}v")
    if value is None or value.text is None:
        return ""
    return value.text


def read_sheet(archive: zipfile.ZipFile, target: str, strings: list[str]) -> list[list[str]]:
    root = read_xml(archive, target)
    data = root.find(f"{NS_MAIN}sheetData")
    if data is None:
        return []
    rows: list[list[str]] = []
    for row in data.findall(f"{NS_MAIN}row"):
        values: list[str] = []
        for cell in row.findall(f"{NS_MAIN}c"):
            match = CELL_REF.match(cell.attrib.get("r", ""))
            if not match:
                continue
            index = column_index(match.group(1))
            while len(values) < index:
                values.append("")
            values.append(cell_text(cell, strings))
        rows.append(values)
    return rows


def main() -> int:
    if not XLSX.exists():
        print(f"缺少设计源：{XLSX}", file=sys.stderr)
        return 1
    with zipfile.ZipFile(XLSX) as archive:
        strings = shared_strings(archive)
        dump = {
            name: read_sheet(archive, target, strings)
            for name, target in sheet_targets(archive)
        }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(dump, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"wrote {OUTPUT.relative_to(ROOT)} ({len(dump)} sheets)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())