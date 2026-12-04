import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, BriefcaseBusiness, CheckCircle2, Mail, MessageCircle, UserRound } from "lucide-react";
import { z } from "zod";
import { Link, useLocation } from "react-router-dom";
import Field from "@/components/Field";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage } from "@/services/api";
import { sendContactRequest } from "@/services/adminService";
import SeoMetadata from "@/components/SeoMetadata";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().min(1, "Enter your email").email("Enter a valid email address").max(200),
  subject: z.string().trim().min(3, "Enter a subject").max(150),
  message: z.string().trim().min(10, "Write at least 10 characters").max(4000, "Keep it under 4000 characters"),
});
type Form = z.infer<typeof schema>;

export default function Contact() {
  const { user } = useAuth();
  const location = useLocation();
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState("");
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { name: user?.name ?? "", email: user?.email ?? "", subject: "", message: "" },
  });

  async function onSubmit(v: Form) {
    setServerError("");
    try { await sendContactRequest(v); setSent(true); reset({ ...v, subject: "", message: "" }); }
    catch (e) { setServerError(errorMessage(e)); }
  }

  return (
    <>
      <SeoMetadata title="Contact JobBridge" description="Contact the JobBridge team for help with job listings, applications, or your account." />
      <section className="contact-page">
        <div className="contact-page__inner">
          <header className="contact-page__intro">
            <p className="contact-page__eyebrow"><MessageCircle aria-hidden="true" /> We&apos;re here to help</p>
            <h1>Let&apos;s talk.</h1>
            <p>Questions, feedback, or need a hand with your account? Send us a note and our team will get back to you by email.</p>
          </header>
          <div className="contact-page__layout">
            <div className="contact-page__form-panel">
              <div className="contact-page__form-heading"><span><Mail aria-hidden="true" /></span><div><h2>Send us a message</h2><p>Fill in the details and we&apos;ll take it from there.</p></div></div>
              {sent && <p role="status" className="contact-page__success"><CheckCircle2 aria-hidden="true" /> Thanks for getting in touch. We&apos;ll reply to the email address you gave.</p>}
              {!user ? (
                <div className="contact-page__login-prompt">
                  <p>Please log in to send a message to the JobBridge team.</p>
                  <Link to="/login" state={{ from: location.pathname }} className="contact-page__submit">Log in to continue <ArrowRight aria-hidden="true" /></Link>
                  <p className="contact-page__privacy">After logging in, return here to send your message.</p>
                </div>
              ) : (
              <form onSubmit={handleSubmit(onSubmit)} noValidate className="contact-page__form">
                {serverError && <p role="alert" className="contact-page__error">{serverError}</p>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Your name" htmlFor="c-name" error={errors.name?.message}><input id="c-name" autoComplete="name" className="input" placeholder="Your name" {...register("name")} /></Field>
                  <Field label="Email address" htmlFor="c-email" error={errors.email?.message}><input id="c-email" type="email" autoComplete="email" className="input" placeholder="you@example.com" {...register("email")} /></Field>
                </div>
                <Field label="Subject" htmlFor="c-subject" error={errors.subject?.message}><input id="c-subject" className="input" placeholder="What can we help with?" {...register("subject")} /></Field>
                <Field label="Message" htmlFor="c-message" error={errors.message?.message}><textarea id="c-message" rows={5} className="input" placeholder="Add a few details so we can help you faster..." {...register("message")} /></Field>
                <button type="submit" className="contact-page__submit" disabled={isSubmitting}>
                  {isSubmitting ? "Sending..." : <>Send message <ArrowRight aria-hidden="true" /></>}
                </button>
                <p className="contact-page__privacy">Please don&apos;t include passwords or other sensitive information.</p>
              </form>
              )}
            </div>
            <aside className="contact-page__aside">
              <p className="contact-page__aside-kicker">How can we help?</p>
              <h2>Point us in the right direction.</h2>
              <p>Choose a subject that best describes your message. It helps us route your question to the right person.</p>
              <ul>
                <li><span><UserRound aria-hidden="true" /></span><div><strong>Account &amp; profile</strong><small>Sign-in, settings, or profile help</small></div></li>
                <li><span><BriefcaseBusiness aria-hidden="true" /></span><div><strong>Jobs &amp; applications</strong><small>Listings, applications, or hiring</small></div></li>
                <li><span><MessageCircle aria-hidden="true" /></span><div><strong>Feedback &amp; other</strong><small>Ideas, questions, or anything else</small></div></li>
              </ul>
              <div className="contact-page__aside-note"><Mail aria-hidden="true" /><span>We&apos;ll respond to the email address you include in your message.</span></div>
            </aside>
          </div>
        </div>
      </section>
    </>
  );
}
