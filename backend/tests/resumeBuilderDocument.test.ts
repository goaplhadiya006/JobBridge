import { describe, expect, it } from "vitest";
import { renderResumeDocument } from "../src/services/resumeBuilderDocument";
import { blankContent } from "./helpers/resumeBuilder";

describe("resume builder printable document", () => {
  it("renders selected layout and ordered sections as printable responsive HTML", () => {
    const content = blankContent();
    content.contact.fullName = "Asha Example";
    content.summary = "Builds useful systems";
    content.skills = ["TypeScript", "React"];
    const html = renderResumeDocument({ name: "Version 1", template: "modern", content, sectionOrder: ["skills", "summary", "experience", "education", "projects", "certifications"] });
    expect(html).toContain("@media print");
    expect(html).toContain("@media(max-width:600px)");
    expect(html.indexOf("<h2>Skills</h2>")).toBeLessThan(html.indexOf("<h2>Professional summary</h2>"));
    expect(html).toContain("class=\"resume modern\"");
  });

  it("escapes user-provided content and omits empty sections", () => {
    const content = blankContent();
    content.contact.fullName = "<img src=x onerror=alert(1)>";
    content.summary = "<script>alert('x')</script>";
    const html = renderResumeDocument({ name: "Resume", template: "classic", content, sectionOrder: ["summary", "skills", "experience", "education", "projects", "certifications"] });
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<h2>Skills</h2>");
  });
});
