import { ArrowRight, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { roleHome } from "@/utils/profile";
import LogoMark from "@/components/LogoMark";

const groups = [
  {
    title: "Explore",
    links: [
      { to: "/jobs", label: "Find jobs" },
      { to: "/internships", label: "Internships" },
      { to: "/companies", label: "Companies" },
    ],
  },
  {
    title: "JobBridge",
    links: [
      { to: "/about", label: "About us" },
      { to: "/contact", label: "Contact" },
    ],
  },
];

export default function SiteFooter({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const footerGroups = [
    ...groups,
    {
      title: user ? "Your account" : "Get started",
      links: user
        ? [{ to: roleHome(user.role), label: "Open dashboard" }]
        : [{ to: "/login", label: "Log in" }, { to: "/register", label: "Create an account" }],
    },
  ];

  if (compact) {
    return (
      <footer className="site-footer site-footer--compact mt-auto">
        <div className="site-footer__compact-inner">
          <Link to="/" className="site-footer__compact-brand" aria-label="JobBridge home">
            <LogoMark className="h-7 w-7 rounded-lg bg-white dark:bg-slate-800 p-1 transition-colors" />
            <span>Job<span>Bridge</span></span>
          </Link>
          <p>© {new Date().getFullYear()} JobBridge <span aria-hidden="true">·</span> AI-assisted jobs and internships</p>
          <nav aria-label="Footer" className="site-footer__compact-links">
            <Link to="/jobs">Jobs</Link>
            <Link to="/about">About</Link>
            <Link to="/contact">Contact</Link>
          </nav>
        </div>
      </footer>
    );
  }

  return (
    <footer className="site-footer mt-auto">
      <div className="site-footer__glow" aria-hidden="true" />
      <div className="site-footer__main">
        <div className="site-footer__brand">
          <Link to="/" className="site-footer__logo" aria-label="JobBridge home">
            <LogoMark className="h-11 w-11 rounded-xl bg-white dark:bg-slate-800 p-1.5 shadow-xs transition-colors" />
            <span>Job<span>Bridge</span></span>
          </Link>
          <p className="site-footer__description">Find jobs and internships, build your skills, and take your next career step with confidence.</p>
          <div className="site-footer__badge"><Sparkles size={15} aria-hidden /> AI-assisted career guidance</div>
          <Link to="/jobs" className="site-footer__browse">Explore open roles <ArrowRight size={15} aria-hidden /></Link>
        </div>

        {footerGroups.map((group) => (
          <nav key={group.title} aria-label={group.title} className="site-footer__nav">
            <h2>{group.title}</h2>
            <ul>
              {group.links.map((link) => (
                <li key={link.to}><Link to={link.to}>{link.label}<ArrowRight size={13} aria-hidden /></Link></li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="site-footer__bottom">
        <div className="site-footer__bottom-inner">
          <p>© {new Date().getFullYear()} JobBridge. All rights reserved.</p>
          <p>Connecting people with their next opportunity.</p>
        </div>
      </div>
    </footer>
  );
}

