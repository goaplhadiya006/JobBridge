export default function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 36" className={className} fill="none" aria-hidden="true" focusable="false">
      <circle cx="20" cy="7" r="5.5" fill="#0A5C64" />
      <path d="M3 31c1.6-8.3 7.5-13.5 17-13.5S35.4 22.7 37 31v2H3z" fill="#0E7C86" />
      <path d="M23 19.5c5.2 1.7 9.3 6 11 13.5h-8c.2-5.1-1-9.7-3-13.5Z" fill="#39A5A5" />
      <path d="M8 32c3.8-6.2 8.2-9.6 15.3-12.4" stroke="white" strokeLinecap="round" strokeWidth="2.2" />
    </svg>
  );
}
