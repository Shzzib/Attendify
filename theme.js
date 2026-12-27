(function initThemeEarly() {
  const KEY = "attendify_theme";
  let theme = localStorage.getItem(KEY);
  if (theme !== "light" && theme !== "dark") {
    theme = window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  document.documentElement.dataset.theme = theme;
})();

const ATTENDIFY_THEME_KEY = "attendify_theme";

function getTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function setTheme(theme) {
  const t = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = t;
  localStorage.setItem(ATTENDIFY_THEME_KEY, t);
  updateThemeToggleButton();
}

function toggleTheme() {
  setTheme(getTheme() === "dark" ? "light" : "dark");
}

function updateThemeToggleButton() {
  const btn = document.getElementById("themeToggle");
  if (!btn) return;
  const dark = getTheme() === "dark";
  btn.setAttribute("aria-pressed", dark ? "true" : "false");
  btn.textContent = dark ? "Light mode" : "Dark mode";
}

function wireThemeToggle() {
  const btn = document.getElementById("themeToggle");
  if (btn && !btn.dataset.wired) {
    btn.dataset.wired = "1";
    btn.addEventListener("click", toggleTheme);
  }
  updateThemeToggleButton();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", wireThemeToggle);
} else {
  wireThemeToggle();
}