import { jsPDF } from "jspdf";
import type { BuilderContent, BuilderSection, BuilderTemplate } from "../services/resumeBuilderService";

export interface ResumePdfInput { name: string; template: BuilderTemplate; content: BuilderContent; sectionOrder: BuilderSection[] }

/** Generates a selectable-text, single-column PDF locally in the browser. It never uploads resume data. */
export function createResumePdf(input: ResumePdfInput): jsPDF {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 18;
  const width = pageWidth - margin * 2;
  const lineHeight = 5.1;
  let y = margin;
  const modern = input.template === "modern";
  const minimal = input.template === "minimal";
  const accent = modern ? [15, 127, 137] as const : minimal ? [70, 79, 88] as const : [20, 82, 103] as const;
  const bodyFont = minimal ? "times" : "helvetica";

  const ensureRoom = (height: number) => {
    if (y + height > pageHeight - margin) { pdf.addPage(); y = margin; }
  };
  const write = (value: string, size = 10, bold = false, indent = 0, color: readonly [number, number, number] = [34, 47, 58]) => {
    if (!value.trim()) return;
    pdf.setFont(bodyFont, bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
    const lines = pdf.splitTextToSize(value, width - indent) as string[];
    for (const line of lines) {
      ensureRoom(lineHeight);
      pdf.text(line, margin + indent, y);
      y += lineHeight;
    }
  };
  const sectionHeading = (title: string) => {
    y += 5;
    ensureRoom(12);
    pdf.setFont(bodyFont, "bold"); pdf.setFontSize(11); pdf.setTextColor(accent[0], accent[1], accent[2]);
    pdf.text(title.toUpperCase(), margin, y);
    y += 2;
    const rule = minimal ? [190, 198, 205] : accent;
    pdf.setDrawColor(rule[0], rule[1], rule[2]); pdf.setLineWidth(minimal ? 0.2 : 0.35);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 5;
  };
  const writeBullets = (items: string[]) => items.filter((item) => item.trim()).forEach((item) => write(`- ${item}`, 9.5, false, 3));

  const content = input.content;
  const contact = content.contact;
  pdf.setFont(bodyFont, "bold"); pdf.setFontSize(22); pdf.setTextColor(17, 44, 60);
  const nameLines = pdf.splitTextToSize(content.contact.fullName || input.name || "Resume", width) as string[];
  nameLines.forEach((line) => { ensureRoom(10); pdf.text(line, margin, y); y += 9; });
  const contactLine = [contact.email, contact.phone, contact.location, contact.linkedin, contact.website].filter(Boolean).join(" | ");
  if (contactLine) write(contactLine, 8.5, false, 0, [79, 98, 111]);
  y += 2;
  pdf.setDrawColor(accent[0], accent[1], accent[2]); pdf.setLineWidth(modern ? 0.8 : 0.4); pdf.line(margin, y, pageWidth - margin, y); y += 2;

  for (const section of input.sectionOrder) {
    if (section === "summary" && content.summary.trim()) {
      sectionHeading("Professional summary"); write(content.summary, 10);
    }
    if (section === "skills" && content.skills.length) {
      sectionHeading("Skills"); write(content.skills.join(" | "), 9.5);
    }
    if (section === "experience" && content.experience.length) {
      sectionHeading("Experience");
      for (const item of content.experience) {
        write(item.title || item.company, 10.5, true);
        const company = [item.company, item.location].filter(Boolean).join(" | ");
        if (company) write(company, 9.5);
        const dates = [item.startDate, item.endDate].filter(Boolean).join(" - ");
        if (dates) write(dates, 9, false, 0, [86, 101, 113]);
        writeBullets(item.bullets);
        y += 2;
      }
    }
    if (section === "education" && content.education.length) {
      sectionHeading("Education");
      for (const item of content.education) {
        write([item.degree, item.field].filter(Boolean).join(" | ") || item.institution, 10.5, true);
        if (item.institution) write(item.institution, 9.5);
        const dates = [item.startDate, item.endDate].filter(Boolean).join(" - ");
        if (dates) write(dates, 9, false, 0, [86, 101, 113]);
        if (item.details) write(item.details, 9.5);
        y += 2;
      }
    }
    if (section === "projects" && content.projects.length) {
      sectionHeading("Projects");
      for (const item of content.projects) {
        write(item.name, 10.5, true);
        if (item.technologies) write(item.technologies, 9.5);
        if (item.link) write(item.link, 9, false, 0, accent);
        writeBullets(item.bullets);
        y += 2;
      }
    }
    if (section === "certifications" && content.certifications.length) {
      sectionHeading("Certifications");
      for (const item of content.certifications) {
        write(item.name, 10.5, true);
        const issuerDate = [item.issuer, item.date].filter(Boolean).join(" | ");
        if (issuerDate) write(issuerDate, 9.5);
        if (item.link) write(item.link, 9, false, 0, accent);
        y += 2;
      }
    }
  }
  return pdf;
}

export function resumePdfFilename(name: string): string {
  const safe = name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/\s+/g, " ").slice(0, 80);
  return `${safe || "Resume"}.pdf`;
}
