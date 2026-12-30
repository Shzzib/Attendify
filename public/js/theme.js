(function initThemeEarly() {
  const KEY = "attendify_theme";
  let theme = null;
  try {
    theme = localStorage.getItem(KEY);
  } catch (e) {}
  if (theme !== "light" && theme !== "dark") {
    theme = "dark";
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
  try {
    localStorage.setItem(ATTENDIFY_THEME_KEY, t);
  } catch (e) {}
  updateThemeToggleButton();
  window.dispatchEvent(new CustomEvent("attendify:theme", { detail: t }));
}

function toggleTheme(event) {
  const next = getTheme() === "dark" ? "light" : "dark";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduce) {
    setTheme(next);
    return;
  }
  const btn = document.getElementById("themeToggle");
  const r = btn ? btn.getBoundingClientRect() : null;
  const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r ? r.top + r.height / 2 : 0;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.classList.add("theme-switching");
  const vt = document.startViewTransition(() => setTheme(next));
  vt.ready
    .then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 650, easing: "cubic-bezier(.65,0,.35,1)", pseudoElement: "::view-transition-new(root)" }
      );
    })
    .catch(() => {});
  vt.finished.finally(() => root.classList.remove("theme-switching"));
}

function updateThemeToggleButton() {
  const btn = document.getElementById("themeToggle");
  if (!btn) return;
  const dark = getTheme() === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  btn.setAttribute("aria-pressed", dark ? "true" : "false");
  btn.setAttribute("aria-label", label);
  btn.title = label;
  if (!btn.querySelector(".theme-icon")) {
    btn.classList.add("theme-toggle");
    btn.innerHTML =
      '<svg class="theme-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">' +
      '<mask id="themeMoonMask"><rect width="24" height="24" fill="#fff"/><circle class="theme-bite" cx="17" cy="7" r="7" fill="#000"/></mask>' +
      '<circle class="theme-core" cx="12" cy="12" r="5" fill="currentColor" mask="url(#themeMoonMask)"/>' +
      '<g class="theme-rays" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
      '<path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6 6 6M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4"/></g></svg>' +
      '<span class="theme-label"></span>';
  }
  btn.querySelector(".theme-label").textContent = dark ? "Light mode" : "Dark mode";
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
