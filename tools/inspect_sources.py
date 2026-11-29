"""Read-only source profiling for CRM specifications. Never saves source workbooks."""
from pathlib import Path
from collections import Counter
from datetime import datetime, date
import hashlib
import json
import openpyxl
import sys
sys.stdout.reconfigure(encoding='utf-8')

SOURCE = Path(r"C:\Users\ACER\Downloads")
NAMES = [
    "CRM Sales 2026 - Configuration.xlsx",
    "sani's journal 2025 - 2026 - (pake ini per w35) Request Documents.xlsx",
    "Sales Deals - [PAKAI] Piutang 2026.xlsx",
    "Sales Deals - Admin 2026.xlsx",
    "Sales Deals - All Deal Client 2026.xlsx",
    "CRM Sales 2026 - Dashboard Ideation.xlsx",
    "CRM Sales 2026 - Dashboard BD.xlsx",
    "CRM Sales 2026 - All Leads.xlsx",
    "CRM Sales 2026 - Potential (1).xlsx",
]

def serial(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value)[:220]

profiles = []
for name in NAMES:
    path = SOURCE / name
    book = openpyxl.load_workbook(path, read_only=True, data_only=False)
    result = {"file": name, "bytes": path.stat().st_size,
              "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "sheets": []}
    for sheet in book:
        top, filled, formulas, errors = [], Counter(), Counter(), Counter()
        nonempty = 0
        first_formulas = {}
        for rownum, row in enumerate(sheet.iter_rows(), 1):
            cells = [c for c in row if c.value is not None]
            if not cells:
                continue
            nonempty += 1
            if rownum <= 12:
                top.append({"row": rownum, "cells": {c.coordinate: serial(c.value) for c in cells}})
            for cell in cells:
                filled[cell.column_letter] += 1
                if cell.data_type == 'f':
                    formulas[cell.column_letter] += 1
                    first_formulas.setdefault(cell.column_letter, {"cell": cell.coordinate, "formula": serial(cell.value)})
                if cell.data_type == 'e':
                    errors[str(cell.value)] += 1
        result["sheets"].append({"sheet": sheet.title, "declared_rows": sheet.max_row,
            "declared_cols": sheet.max_column, "nonempty_rows": nonempty, "top_rows": top,
            "filled_by_column": dict(filled), "formula_count": sum(formulas.values()),
            "formulas_by_column": dict(formulas), "first_formulas": first_formulas,
            "literal_errors": dict(errors)})
    book.close()
    profiles.append(result)

out = Path(".analysis")
out.mkdir(exist_ok=True)
(out / "source-profile.private.json").write_text(json.dumps(profiles, ensure_ascii=False, indent=2), encoding="utf-8")
for p in profiles:
    print(p['file'])
    for s in p['sheets']:
        print(f"  {s['sheet']}: {s['declared_rows']}x{s['declared_cols']}; nonempty={s['nonempty_rows']}; formulas={s['formula_count']}; errors={s['literal_errors']}")
        for row in s['top_rows'][:4]:
            print(json.dumps(row, ensure_ascii=False))
