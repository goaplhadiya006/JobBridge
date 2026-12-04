import nodemailer, { Transporter } from "nodemailer";
import { emailEnabled, env, missingSmtpSettings } from "../config/env";
import type { ApplicationStatus } from "../models/Application";

/**
 * Email through Nodemailer. When SMTP_HOST is not set every function is a quiet no-op (the portal works without email), and a failed
 * send is logged and swallowed: email must never fail the request that triggered it. Callers should not await these in request paths
 * (use `void sendX(...)`), so a slow mail server can't slow the response.
 */
let transporter: Transporter | null = null;
function getTransporter(): Transporter | null {
  if (!emailEnabled) return null;
  if (!transporter) {
    const port = env.SMTP_PORT ?? 587;
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST, port, secure: port === 465, requireTLS: port === 587,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000,
    });
  }
  return transporter;
}

const from = () => env.SMTP_FROM ?? (env.SMTP_USER?.includes("@") ? `JobBridge <${env.SMTP_USER}>` : "JobBridge <no-reply@jobbridge.local>");
const clientBase = () => env.CLIENT_URL.split(",")[0].trim().replace(/\/$/, "");
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** Header values must not contain line breaks (header injection). */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

interface Mail { to: string; subject: string; text: string; button?: { label: string; url: string }; footerLink?: { label: string; url: string } }

function html(m: Mail): string {
  const paragraphs = m.text.split("\n\n").map((p) => `<p style="margin:0 0 14px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
  const button = m.button ? `<p style="margin:20px 0"><a href="${escapeHtml(m.button.url)}" style="background:#0E7C86;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">${escapeHtml(m.button.label)}</a></p>` : "";
  const footerLink = m.footerLink ? `<p style="font-size:12px;color:#4A5B68"><a href="${escapeHtml(m.footerLink.url)}">${escapeHtml(m.footerLink.label)}</a></p>` : "";
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#12202B;max-width:540px">${paragraphs}${button}<hr style="border:none;border-top:1px solid #D5DEE3;margin:24px 0"><p style="font-size:12px;color:#4A5B68">JobBridge</p>${footerLink}</div>`;
}

export async function sendMail(m: Mail): Promise<boolean> {
  const t = getTransporter();
  if (!t) return false;
  try {
    const links = [m.button && `${m.button.label}: ${m.button.url}`, m.footerLink && `${m.footerLink.label}: ${m.footerLink.url}`].filter(Boolean).join("\n");
    const text = links ? `${m.text}\n\n${links}` : m.text;
    await t.sendMail({ from: from(), to: m.to, subject: oneLine(m.subject), text, html: html(m) });
    return true;
  } catch (err) {
    console.error("Email failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

export const sendPasswordResetEmail = async (to: string, resetUrl: string): Promise<void> => {
  if (!emailEnabled) {
    // Local development convenience: show the link in the server console. Never in production, where links are secrets.
    if (env.NODE_ENV !== "production") console.log(`[dev] Password reset link for ${to}: ${resetUrl}`);
    else console.warn("Email is not configured; password reset email was not sent.");
    return;
  }
  await sendMail({ to, subject: "Reset your JobBridge password", text: `We received a request to reset your JobBridge password. The link works for one hour. If this wasn't you, ignore this email and your password stays the same.\n\nIf the button doesn't open, copy this link into your browser:\n${resetUrl}`, button: { label: "Choose a new password", url: resetUrl } });
};

/** Verification links carry the bearer token in the URL fragment, so it is not sent to frontend/API access logs. */
export const sendVerificationEmail = async (to: string, name: string, token: string): Promise<boolean> => {
  if (!emailEnabled) {
    if (env.NODE_ENV !== "test") console.warn(`Email verification could not be sent because SMTP is not configured. Missing required setting(s): ${missingSmtpSettings.join(", ")}.`);
    return false;
  }
  const url = `${clientBase()}/verify-email#token=${encodeURIComponent(token)}`;
  try {
    return await sendMail({
      to,
      subject: "Verify your JobBridge email address",
      text: `Hi ${name},\n\nThanks for creating a JobBridge account. Verify your email address within 24 hours to sign in. If you did not create this account, you can ignore this email.`,
      button: { label: "Verify email address", url },
    });
  } catch (err) {
    console.error("Verification email could not be sent:", err instanceof Error ? err.message : "unknown error");
    return false;
  }
};

export const sendWelcomeEmail = (to: string, name: string, role: "job_seeker" | "recruiter" | "admin") =>
  sendMail({
    to, subject: "Welcome to JobBridge",
    text: role === "recruiter"
      ? `Hi ${name},\n\nWelcome to JobBridge. Create your company profile, then post your first job or internship.`
      : `Hi ${name},\n\nWelcome to JobBridge. Upload your resume to get an AI resume score, see how well you match each role and find out which skills to add next.`,
    button: { label: role === "recruiter" ? "Set up your company" : "Go to your dashboard", url: `${clientBase()}${role === "recruiter" ? "/recruiter/dashboard" : "/dashboard"}` },
  });

export const sendApplicationConfirmation = (to: string, name: string, jobTitle: string, company: string) =>
  sendMail({ to, subject: `Application received: ${jobTitle}`, text: `Hi ${name},\n\nYour application for ${jobTitle} at ${company} was submitted. You'll get an email when its status changes.`, button: { label: "Track your applications", url: `${clientBase()}/dashboard/applications` } });

export const sendNewApplicationEmail = (to: string, recruiterName: string, candidate: string, jobTitle: string, applicationId: string, score?: number) =>
  sendMail({ to, subject: `New application for ${jobTitle}`, text: `Hi ${recruiterName},\n\n${candidate} applied for ${jobTitle}${score !== undefined ? ` (AI match ${score}%)` : ""}.`, button: { label: "Review the application", url: `${clientBase()}/recruiter/applications/${applicationId}` } });

export const sendApplicationReminderEmail = (to: string, name: string, jobTitle: string) =>
  sendMail({ to, subject: `Follow up: ${jobTitle}`, text: `Hi ${name},\n\nThis is your reminder to follow up on your application for ${jobTitle}.`, button: { label: "View your applications", url: `${clientBase()}/dashboard/applications` } });

export const sendInterviewEmail = (to: string, name: string, jobTitle: string, startAt: Date, timezone: string, instructions: string, reminder = false, route = "/dashboard/applications") => {
  const when = new Intl.DateTimeFormat("en", { dateStyle: "full", timeStyle: "short", timeZone: timezone }).format(startAt);
  return sendMail({ to, subject: `${reminder ? "Reminder: " : "Interview "}${jobTitle}`, text: `Hi ${name},\n\n${reminder ? "Your scheduled interview is coming up:" : "Your interview is scheduled for:"}\n${when} (${timezone})\n\n${instructions || "Review the job and prepare questions for your interview."}`, button: { label: "View interview details", url: `${clientBase()}${route}` } });
};

const STATUS_COPY: Partial<Record<ApplicationStatus, { subject: string; line: (job: string) => string }>> = {
  shortlisted: { subject: "You've been shortlisted", line: (j) => `Good news: you were shortlisted for ${j}. The recruiter may contact you soon.` },
  interview: { subject: "Interview stage", line: (j) => `You've moved to the interview stage for ${j}. Keep an eye on your email and notifications for details.` },
  selected: { subject: "You've been selected", line: (j) => `Congratulations! You were selected for ${j}.` },
  rejected: { subject: "Update on your application", line: (j) => `Thank you for applying. Your application for ${j} was not taken forward this time.` },
};
/** Only meaningful status changes send an email; "applied" and "under review" stay in-app to avoid noise. */
export const sendStatusEmail = (to: string, name: string, jobTitle: string, status: ApplicationStatus) => {
  const c = STATUS_COPY[status];
  if (!c) return Promise.resolve(false);
  return sendMail({ to, subject: `${c.subject}: ${jobTitle}`, text: `Hi ${name},\n\n${c.line(jobTitle)}`, button: { label: "View your applications", url: `${clientBase()}/dashboard/applications` } });
};

export const sendJobAlertDigestEmail = (to: string, name: string, frequency: "daily" | "weekly", jobs: { title: string; company: string; location: string; url: string }[], unsubscribeUrl: string) => {
  const list = jobs.map((job) => `• ${job.title} at ${job.company} — ${job.location}\n  ${job.url}`).join("\n\n");
  return sendMail({
    to, subject: `Your ${frequency} JobBridge job alerts`,
    text: `Hi ${name},\n\nHere ${jobs.length === 1 ? "is a job" : "are jobs"} matching your saved alert${jobs.length === 1 ? "" : "s"}:\n\n${list}\n\nYou can change this alert in your dashboard.`,
    button: { label: "Manage job alerts", url: `${clientBase()}/dashboard/job-alerts` },
    footerLink: { label: "Unsubscribe from this email alert", url: unsubscribeUrl },
  });
};
