// Runs before the first paint, so a dark page never flashes white.
(() => {
  const theme = localStorage.getItem("theme") ?? "light";
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = theme === "auto" ? (dark ? "dark" : "light") : theme;
})();
