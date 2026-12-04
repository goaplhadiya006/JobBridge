import { useEffect } from "react";

interface Props {
  title: string;
  description: string;
  indexable?: boolean;
}

function setMeta(name: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.name = name;
    document.head.append(element);
  }
  element.content = content;
}

/** Route metadata for public pages. Private routes keep the HTML default of noindex. */
export default function SeoMetadata({ title, description, indexable = true }: Props) {
  useEffect(() => {
    document.title = title;
    setMeta("description", description);
    setMeta("robots", indexable ? "index,follow" : "noindex,nofollow");

    const configuredOrigin = import.meta.env.VITE_SITE_URL?.trim();
    const origin = configuredOrigin ? new URL(configuredOrigin).origin : window.location.origin;
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = new URL(window.location.pathname, `${origin}/`).toString();

    return () => {
      document.head.querySelector('link[rel="canonical"]')?.remove();
      setMeta("robots", "noindex,nofollow");
      setMeta("description", "JobBridge: find jobs and internships, with AI resume analysis and skill matching.");
      document.title = "JobBridge";
    };
  }, [title, description, indexable]);

  return null;
}
