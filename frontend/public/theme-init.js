try {
  const savedTheme = window.localStorage.getItem("jobbridge_theme");
  const darkTheme = savedTheme === "dark" || (
    savedTheme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches
  );
  document.documentElement.classList.toggle("dark", darkTheme);
  document.documentElement.dataset.theme = darkTheme ? "dark" : "light";
  document.documentElement.style.colorScheme = darkTheme ? "dark" : "light";
} catch {
  // ThemeProvider applies the selected or system theme after startup if storage is blocked.
}
