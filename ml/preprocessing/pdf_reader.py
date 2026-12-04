"""PDF -> text. Never keeps the file or the text: callers get the text back and the bytes go out of scope."""
from __future__ import annotations

import io
from dataclasses import dataclass

from config import MAX_PDF_MB, MAX_PDF_PAGES


class PdfReadError(Exception):
    """Raised with a message that is safe to show to end users."""

    def __init__(self, message: str, code: str = "invalid_pdf"):
        super().__init__(message)
        self.message = message
        self.code = code


@dataclass
class PdfText:
    text: str
    page_count: int


def extract_pdf_text(data: bytes) -> PdfText:
    if not data:
        raise PdfReadError("The file is empty.")
    if len(data) > MAX_PDF_MB * 1024 * 1024:
        raise PdfReadError(f"The PDF is larger than {MAX_PDF_MB:g} MB.", "too_large")
    if data[:5] != b"%PDF-":
        raise PdfReadError("That file isn't a valid PDF.")

    import pdfplumber  # imported lazily so the rest of the package works without it
    from pdfminer.pdfdocument import PDFPasswordIncorrect

    try:
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            pages = pdf.pages
            if len(pages) > MAX_PDF_PAGES:
                raise PdfReadError(f"Resumes can be at most {MAX_PDF_PAGES} pages. This one has {len(pages)}.", "too_long")
            chunks = [(page.extract_text() or "") for page in pages]
            page_count = max(1, len(pages))
    except PdfReadError:
        raise
    except Exception as exc:  # pdfminer/pdfplumber raise many different exception types for broken files
        # pdfplumber wraps pdfminer errors in PdfminerException, so look at the wrapped error as well as the outer one
        inner = exc.args[0] if exc.args else None
        if isinstance(exc, PDFPasswordIncorrect) or isinstance(inner, PDFPasswordIncorrect) or "password" in str(exc).lower():
            raise PdfReadError("The PDF is password-protected. Export an unprotected copy and try again.", "encrypted") from exc
        raise PdfReadError("This PDF couldn't be read. It may be corrupted.") from exc

    return PdfText(text="\n".join(chunks), page_count=page_count)
