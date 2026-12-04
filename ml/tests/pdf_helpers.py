"""Builds real PDFs for tests (needs reportlab, a dev-only dependency)."""
import io


def make_pdf(text: str, pages: int = 1, password: str | None = None) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    from reportlab.lib import pdfencrypt

    buf = io.BytesIO()
    enc = pdfencrypt.StandardEncryption(password, canPrint=0) if password else None
    c = canvas.Canvas(buf, pagesize=A4, encrypt=enc)
    for _ in range(pages):
        y = 800
        c.setFont("Helvetica", 10)
        for line in text.split("\n"):
            c.drawString(40, y, line.replace("•", "-")[:110])  # core fonts have no bullet glyph
            y -= 13
            if y < 40:
                break
        c.showPage()
    c.save()
    return buf.getvalue()
