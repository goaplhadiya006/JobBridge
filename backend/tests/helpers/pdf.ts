/** Builds a small but valid single-page PDF containing the given lines of text (no dependencies, correct xref offsets). */
export function makePdf(lines: string[], pages = 1): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, "\\$&");
  const objs: string[] = [];
  const pageIds: number[] = [];
  objs.push("<< /Type /Catalog /Pages 2 0 R >>"); // 1
  objs.push(""); // 2 filled below
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"); // 3
  for (let p = 0; p < pages; p++) {
    const stream = `BT /F1 11 Tf 40 780 Td 14 TL ${lines.map((l) => `(${esc(l)}) Tj T*`).join(" ")} ET`;
    const contentId = objs.length + 2;
    pageIds.push(objs.length + 1);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  objs[1] = `<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(" ")}] /Count ${pages} >>`;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

const WORDS = "Python developer with experience building REST APIs using Express and MongoDB, data analysis with pandas and NumPy, and deploying services with Docker on AWS".split(" ");
/** A resume-like PDF with plenty of selectable text. `seed` makes each file's bytes (and hash) unique. */
export const resumePdf = (seed = "a") => makePdf([`Candidate ${seed}`, ...Array.from({ length: 6 }, () => WORDS.join(" "))]);
