import pdf from "pdf-parse";
import { ApiError } from "../utils/ApiError";

export const MAX_PAGES = 15;
const MIN_WORDS_FOR_TEXT = 50;
const PARSE_TIMEOUT_MS = 15000;

export interface PdfInfo {
  pageCount: number;
  wordCount: number;
  hasText: boolean;
}

export const hasPdfSignature = (buf: Buffer) =>
  buf.length > 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-";

export async function inspectPdf(upload: Buffer): Promise<PdfInfo> {
  let timer: NodeJS.Timeout | undefined;

  try {
    const work = pdf(Buffer.from(upload), { max: MAX_PAGES + 1 });

    const result = await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("PDF parse timeout")), PARSE_TIMEOUT_MS);
      }),
    ]);

    const pageCount = result.numpages;

    if (pageCount > MAX_PAGES) {
      throw ApiError.badRequest(
        `Resumes can be at most ${MAX_PAGES} pages. This one has ${pageCount}.`
      );
    }

    const wordCount = (result.text.match(/\S+/g) ?? []).length;

    return {
      pageCount: Math.max(1, pageCount),
      wordCount,
      hasText: wordCount >= MIN_WORDS_FOR_TEXT,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;

    throw ApiError.badRequest(
      "This PDF couldn't be read. It may be corrupted or password-protected. Export it again and retry."
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
