import { PDFParse } from "pdf-parse";
import { ApiError } from "../utils/ApiError";

export const MAX_PAGES = 15;
const MIN_WORDS_FOR_TEXT = 50; // fewer than this almost always means a scanned / image-only PDF
const PARSE_TIMEOUT_MS = 15000;

export interface PdfInfo { pageCount: number; wordCount: number; hasText: boolean }

/** Every real PDF starts with the %PDF- header. The declared MIME type and file extension are client-controlled, so check the bytes. */
export const hasPdfSignature = (buf: Buffer) => buf.length > 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-";

/**
 * Opens the PDF, counts pages and words, and reports whether it has selectable text.
 * The extracted text is discarded here on purpose: Phase 6's ML service re-extracts it from the stored file,
 * so no raw resume text is kept in the database.
 */
export async function inspectPdf(upload: Buffer): Promise<PdfInfo> {
  // The parser takes ownership of (and may detach) the bytes it is given, so give it its own copy.
  const parser = new PDFParse({ data: new Uint8Array(upload) });
  let timer: NodeJS.Timeout | undefined;
  try {
    const work = (async () => {
      const { total } = await parser.getInfo();
      if (total > MAX_PAGES) throw ApiError.badRequest(`Resumes can be at most ${MAX_PAGES} pages. This one has ${total}.`);
      const { text } = await parser.getText();
      const wordCount = (text.match(/\S+/g) ?? []).length;
      return { pageCount: Math.max(1, total), wordCount, hasText: wordCount >= MIN_WORDS_FOR_TEXT };
    })();
    work.catch(() => undefined); // if the timeout wins, don't leave the late rejection unhandled
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), PARSE_TIMEOUT_MS); }),
    ]);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw ApiError.badRequest("This PDF couldn't be read. It may be corrupted or password-protected. Export it again and retry.");
  } finally {
    if (timer) clearTimeout(timer);
    await parser.destroy().catch(() => undefined);
  }
}
