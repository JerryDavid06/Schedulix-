import csv
from io import BytesIO, StringIO
from xml.sax.saxutils import escape

import pandas as pd
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph, Spacer, Table, TableStyle

from .sheet import PAGE, draw_sheet
from .weekly import time_label, weekly_pdf

FIELDS = ("Day", "Start", "End", "Course", "Activity", "Name", "Room", "Faculty", "Batch", "Size")
MIMES = {"csv": "text/csv; charset=utf-8",
         "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
         "pdf": "application/pdf"}


def safe_cell(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def export(rows, algorithm, mode, fmt, *, slots=None, audience=None, scope_id=None):
    if mode == "class" and fmt == "pdf":
        return weekly_pdf(rows, algorithm, slots, audience, scope_id)
    records = [
        [r["day"], time_label(r["start"]), time_label(r["end"]), r["course"], r["activity"],
         r["name"], r["room"], r["faculty"], r["batch"], r["size"]]
        for r in rows
    ]
    if fmt == "csv":
        stream = StringIO(newline="")
        writer = csv.writer(stream)
        writer.writerow(FIELDS)
        writer.writerows([safe_cell(value) for value in record] for record in records)
        return stream.getvalue().encode("utf-8-sig")
    out = BytesIO()
    if fmt == "xlsx":
        with pd.ExcelWriter(out, engine="openpyxl") as writer:
            pd.DataFrame([[safe_cell(v) for v in row] for row in records], columns=FIELDS).to_excel(
                writer, index=False, sheet_name="Timetable")
            sheet = writer.sheets["Timetable"]
            sheet.freeze_panes = "A2"
            sheet.auto_filter.ref = sheet.dimensions
            for column, width in zip("ABCDEFGHIJ", (16, 10, 10, 18, 24, 36, 14, 16, 14, 10)):
                sheet.column_dimensions[column].width = width
    else:
        styles = getSampleStyleSheet()
        styles["Normal"].fontSize = 8
        styles["Normal"].leading = 10
        heading = "Examination timetable" if mode == "exam" else "Weekly class timetable"
        grid = [list(FIELDS)] + [
            [Paragraph(escape(str(v)), styles["Normal"]) for v in row] for row in records
        ]
        table = Table(grid, colWidths=[65, 34, 34, 70, 99, 147, 62, 75, 70, 31])
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#943e2a")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 8),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f5ebe0")]),
        ]))
        canvas = Canvas(out, pagesize=PAGE)
        canvas.setTitle(f"SCHEDULIX {heading}")
        draw_sheet(canvas, [Paragraph("SCHEDULIX", styles["Heading2"]),
                            Paragraph(heading, styles["Title"]), Paragraph(escape(algorithm), styles["Heading3"]),
                            Spacer(1, 12), table], "SCHEDULIX  /  EXAMINATION SCHEDULE")
        canvas.save()
    return out.getvalue()
