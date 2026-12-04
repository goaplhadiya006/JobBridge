/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "rgb(var(--color-paper) / <alpha-value>)",
        ink: {
          DEFAULT: "rgb(var(--color-ink) / <alpha-value>)",
          soft: "rgb(var(--color-ink-soft) / <alpha-value>)",
        },
        bridge: {
          DEFAULT: "#0E7C86",
          dark: "#0A5C64",
          tint: "rgb(var(--color-bridge-tint) / <alpha-value>)",
        },
        signal: "#E0A100",
        line: "rgb(var(--color-line) / <alpha-value>)",
        surface: {
          DEFAULT: "var(--surface-background)",
          raised: "var(--surface-raised)",
          muted: "var(--surface-muted)",
          sidebar: "var(--surface-sidebar)",
        },
        page: "var(--page-background)",
      },
      fontFamily: {
        sans: [
          "var(--font-ui)",
          '"Schibsted Grotesk"',
          '"Noto Sans Gujarati"',
          '"Nirmala UI"',
          '"Gujarati Sangam MN"',
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};
