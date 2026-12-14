"""Fit a timetable to one physical PDF page without dropping rows."""
from reportlab.lib import colors
from reportlab.lib.pagesizes import A3, A4, landscape

PAGE = landscape(A4)
MARGIN = 25
CONTENT_WIDTH = PAGE[0] - 2 * MARGIN
MIN_SCALE = .82


def draw_sheet(canvas, flowables, footer):
    sizes = [item.wrapOn(canvas, CONTENT_WIDTH, 1_000_000) for item in flowables]
    content_height = sum(height for _, height in sizes)
    top, bottom = 24, 40
    page_width, page_height = PAGE
    if content_height * MIN_SCALE + top + bottom > page_height:
        page_width, page_height = landscape(A3)
        page_height = max(page_height, content_height * MIN_SCALE + top + bottom)
    scale = min(1, (page_height - top - bottom) / max(1, content_height))
    canvas.setPageSize((page_width, page_height))
    canvas.saveState()
    canvas.translate((page_width - CONTENT_WIDTH * scale) / 2, page_height - top)
    canvas.scale(scale, scale)
    y = 0
    for item, (width, height) in zip(flowables, sizes):
        y -= height
        item.drawOn(canvas, (CONTENT_WIDTH - width) / 2, y)
    canvas.restoreState()

    canvas.setStrokeColor(colors.HexColor("#59473E"))
    canvas.setLineWidth(.4)
    canvas.line(MARGIN, 29, page_width - MARGIN, 29)
    canvas.setFillColor(colors.HexColor("#645850"))
    canvas.setFont("Helvetica", 8)
    canvas.drawString(MARGIN, 17, footer)
    canvas.drawRightString(page_width - MARGIN, 17, f"PAGE {canvas.getPageNumber()}")
    canvas.showPage()
