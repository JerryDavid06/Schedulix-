"""Print a full week per student batch or staff member."""
from collections import defaultdict
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph, Spacer, Table, TableStyle

from backend.core.schedule import WEEKDAYS
from .sheet import CONTENT_WIDTH, PAGE, draw_sheet

ORANGE = colors.HexColor("#FA5B2E")
INK = colors.HexColor("#251B16")
GRID = colors.HexColor("#59473E")
PAPER = colors.HexColor("#FFF9EF")
FREE = colors.HexColor("#F4EFE8")
CLOSED = colors.HexColor("#EAE6DF")
MUTED = colors.HexColor("#645850")


def time_label(minutes):
    return f"{minutes//60:02}:{minutes%60:02}"


def grouped_rows(rows, audience):
    groups = defaultdict(list)
    for row in rows:
        if row[audience]:
            groups[row[audience]].append(row)
    return sorted(groups.items())


def weekly_pdf(rows, algorithm, slots, audience=None, scope_id=None):
    # Older saved runs have no slot snapshot. Their occupied windows still render.
    windows = {(s["day"], s["start"]): s["end"] for s in (slots or rows)}
    starts = sorted({start for _, start in windows} | {row["start"] for row in rows})
    sections = ([(audience, scope_id, rows)] if audience else [
        (kind, key, group) for kind in ("batch", "faculty") for key, group in grouped_rows(rows, kind)
    ])
    out = BytesIO()
    canvas = Canvas(out, pagesize=PAGE)
    canvas.setTitle("SCHEDULIX Weekly Class Timetable")

    def style(name, size, leading, font="Helvetica", color=INK, **options):
        return ParagraphStyle(name, fontName=font, fontSize=size, leading=leading, textColor=color, **options)

    brand = style("Brand", 9, 11, font="Helvetica-Bold")
    heading = style("Heading", 22, 26, font="Helvetica-Bold")
    detail = style("Detail", 9, 12, color=MUTED)
    header = style("Day", 10, 12, font="Helvetica-Bold", alignment=TA_CENTER)
    clock = style("Clock", 9, 12, font="Helvetica-Bold", alignment=TA_CENTER)
    cell = style("Class", 8.8, 11)
    empty = style("Empty", 8, 10, color=MUTED, alignment=TA_CENTER)

    def para(value, appearance):
        return Paragraph(escape(value), appearance)

    for kind, key, group in sections:
        label = "Student batch" if kind == "batch" else "Staff member"
        story = [para("SCHEDULIX  /  WEEKLY CLASS TIMETABLE", brand), Spacer(1, 5),
                  para(f"{label} {key}", heading), Spacer(1, 4),
                  para(f"{algorithm}  |  {len(group)} sessions  |  Monday to Sunday", detail), Spacer(1, 12)]
        items = defaultdict(list)
        for row in group:
            items[row["day"]].append(row)
        grid = [[para(label, header) for label in ("TIME", *WEEKDAYS)]]
        rules = [("BACKGROUND", (0, 0), (-1, 0), ORANGE),
                 ("BACKGROUND", (0, 1), (0, -1), ORANGE),
                 ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                 ("LEFTPADDING", (0, 0), (-1, -1), 6),
                 ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                 ("TOPPADDING", (0, 0), (-1, -1), 8),
                 ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]
        previous_end = None
        for start in starts:
            ends = {end for (_, time), end in windows.items() if time == start}
            if previous_end is not None and start - previous_end >= 25:
                line = len(grid)
                grid.append([para(f"{time_label(previous_end)} - {time_label(start)}", clock),
                             para("BREAK BETWEEN SCHEDULING WINDOWS", header), *[""] * 6])
                rules += [("SPAN", (1, line), (-1, line)), ("BACKGROUND", (1, line), (-1, line), ORANGE)]
            label = time_label(start)
            if len(ends) == 1:
                label += " - " + time_label(next(iter(ends)))
            line = len(grid)
            period = [para(label, clock)]
            for column, day in enumerate(WEEKDAYS, start=1):
                entries = [row for row in items[day] if row["start"] <= start < row["end"]]
                if entries:
                    blocks = []
                    for row in entries:
                        other = f"Staff {row['faculty']}" if kind == "batch" else f"Batch {row['batch']}"
                        subtitle = f"{row['course']}  |  Room {row['room']}"
                        hours = f"{time_label(row['start'])} - {time_label(row['end'])}"
                        prefix = "Continued: " if row["start"] < start else ""
                        blocks.append(Paragraph(f"<b>{prefix}{escape(row['name'])}</b><br/>"
                                                f"{escape(subtitle)}<br/>{escape(other)}<br/>{hours}", cell))
                    period.append(blocks)
                    background = PAPER
                elif (day, start) in windows:
                    period.append(para("Free", empty))
                    background = FREE
                else:
                    period.append(para("No slot", empty))
                    background = CLOSED
                rules.append(("BACKGROUND", (column, line), (column, line), background))
            grid.append(period)
            if ends:
                previous_end = max(previous_end or 0, max(ends))

        rules.append(("GRID", (0, 0), (-1, -1), .65, GRID))
        time_width = 87
        table = Table(grid, colWidths=[time_width, *((CONTENT_WIDTH - time_width) / 7,) * 7])
        table.setStyle(TableStyle(rules))
        story += [table, Spacer(1, 8), para("Free = no assignment in this period. No slot = no period configured.", detail)]
        draw_sheet(canvas, story, "SCHEDULIX  /  WEEKLY SCHEDULE")
    canvas.save()
    return out.getvalue()
