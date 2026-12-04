import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, CheckCircle2, FileText, GraduationCap, Search, Sparkles, Target, Users } from "lucide-react";
import SeoMetadata from "@/components/SeoMetadata";

const features = [
  { icon: FileText, title: "Resume analyzer", text: "Upload a PDF resume and get a score, the skills found, strengths, weaknesses and concrete suggestions." },
  { icon: Sparkles, title: "AI job matching", text: "Every job shows how well you fit: matching skills, missing skills, and how the score was calculated." },
  { icon: Target, title: "Skill gap analysis", text: "See which skills open jobs ask for that you don't list yet, in a sensible order to learn them." },
  { icon: BarChart3, title: "Honest numbers", text: "Scores come from a separate machine learning service and are computed from your data, never invented." },
];

export default function About() {
  return (
    <>
    <SeoMetadata title="About JobBridge" description="Learn how JobBridge connects job seekers, recruiters, and useful career tools." />
    <div className="about-page mx-auto max-w-6xl px-4 py-7 sm:py-10">
      <section className="about-hero">
        <div className="about-hero__copy">
          <p className="about-eyebrow"><Users aria-hidden="true" /> About JobBridge</p>
          <h1>A clearer path from skills to opportunity.</h1>
          <p>We bring job seekers, students, and recruiters together, with practical tools that help people understand roles, strengths, and what to do next.</p>
          <div className="about-hero__actions"><Link to="/jobs" className="btn-primary">Explore open jobs <ArrowRight aria-hidden="true" /></Link><Link to="/contact" className="about-text-link">Talk to our team <ArrowRight aria-hidden="true" /></Link></div>
        </div>
        <aside className="about-hero__journey" aria-label="The JobBridge journey">
          <p>Your journey, supported</p>
          <div><span><Search aria-hidden="true" /></span><section><h2>Discover</h2><p>Explore roles that fit your goals.</p></section></div>
          <div><span><Target aria-hidden="true" /></span><section><h2>Understand</h2><p>See where your skills line up.</p></section></div>
          <div><span><GraduationCap aria-hidden="true" /></span><section><h2>Grow</h2><p>Choose a practical next step.</p></section></div>
        </aside>
      </section>

      <section className="about-section about-tools">
        <div className="about-section__heading"><p className="about-eyebrow">Tools for the journey</p><h2>Useful guidance, from first search to next skill.</h2><p>JobBridge helps turn job information into clear next steps for candidates and recruiters.</p></div>
        <ul className="about-feature-grid">
        {features.map(({ icon: Icon, title, text }) => (
          <li key={title} className="about-feature-card">
            <span className="about-feature-card__icon"><Icon aria-hidden="true" /></span>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
        </ul>
      </section>

      <section className="about-principles" aria-label="How JobBridge works">
        <article><span>01</span><div><h3>See the fit</h3><p>Understand which skills line up with a role and what may be missing.</p></div></article>
        <article><span>02</span><div><h3>Choose your next step</h3><p>Use resume feedback and skill insights to guide your career planning.</p></div></article>
        <article><span>03</span><div><h3>Keep people in control</h3><p>AI offers guidance; candidates and recruiters make the decisions.</p></div></article>
      </section>

      <section className="about-trust">
        <span className="about-trust__icon"><CheckCircle2 aria-hidden="true" /></span>
        <div><p className="about-eyebrow">Transparent by design</p><h2>What AI can &mdash; and can&rsquo;t &mdash; tell you</h2><p>Match and resume scores are indicators based on skills, experience, and text found in a resume and job. They don't predict hiring decisions, and unusual resume layouts may be read less accurately. Recruiters always make the final call.</p></div>
        <Link to="/contact" aria-label="Contact JobBridge"><ArrowRight aria-hidden="true" /></Link>
      </section>
    </div>
    </>
  );
}
