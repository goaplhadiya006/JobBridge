import { describe, expect, it } from "vitest";
import { PDFParse } from "pdf-parse";
import { createResumePdf, resumePdfFilename } from "../../frontend/src/utils/resumePdf";
import { blankContent } from "./helpers/resumeBuilder";
import { RESUME_SECTIONS } from "../src/models/ResumeBuilderVersion";

describe("Resume Builder PDF download", () => {
  it("generates a readable multi-page PDF with resume text and a safe download filename", async () => {
    const content = blankContent();
    content.contact.fullName = "Asha Candidate";
    content.contact.email = "asha@example.com";
    content.summary = "A data analyst who builds clear reports from business data.";
    content.skills = ["SQL", "Python", "Data visualization"];
    content.experience = [{ id: "job-1", company: "Example Systems", title: "Data Analyst", location: "Remote", startDate: "2022", endDate: "2025", bullets: Array.from({ length: 75 }, (_, i) => `Prepared a verified weekly report for department ${i + 1} using SQL and Python.`) }];

    const pdf = createResumePdf({ name: "Asha / Data Resume", template: "modern", content, sectionOrder: [...RESUME_SECTIONS] });
    const bytes = new Uint8Array(pdf.output("arraybuffer"));
    expect(Buffer.from(bytes).subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(resumePdfFilename("Asha / Data Resume")).toBe("Asha - Data Resume.pdf");

    const parser = new PDFParse({ data: bytes });
    try {
      const info = await parser.getInfo();
      const extracted = await parser.getText();
      expect(info.total).toBeGreaterThan(1);
      expect(extracted.text).toContain("Asha Candidate");
      expect(extracted.text).toContain("Data Analyst");
      expect(extracted.text).toContain("department 75");
    } finally { await parser.destroy(); }
  });
});
