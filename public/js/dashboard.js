/** Shared UI: profile hero, stat cards, charts, session PIN modal */
(function () {
  const escapeHtml = FX.esc;
  const icon = FX.icon;

  function userInitials(name) {
    const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    const last = parts[parts.length - 1];
    if (/^\d+$/.test(last)) return last.slice(-3);
    return (parts[0][0] + last[0]).toUpperCase();
  }

  const HUES = [195, 210, 222, 235, 250, 268];
  function hue(key) {
    let h = 7;
    for (const ch of String(key || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return HUES[h % HUES.length];
  }
  const avatar = (name) => `<span class="av" style="--h:${hue(name)}" aria-hidden="true">${escapeHtml(userInitials(name))}</span>`;
  const who = (name) => `<span class="who">${avatar(name)}<span>${escapeHtml(name)}</span></span>`;

  function guessIcon(label) {
    const l = String(label).toLowerCase();
    if (l.includes("face")) return "face";
    if (l.includes("live")) return "live";
    if (l.includes("attend")) return "chart";
    if (l.includes("present") || l.includes("submitted")) return "checkc";
    if (l.includes("session") || l.includes("month")) return "history";
    if (l.includes("period")) return "clock";
    if (l.includes("teacher")) return "user";
    if (l.includes("student")) return "users";
    if (l.includes("geo")) return "pin";
    return "book";
  }

  function statCardsHtml(items) {
    return `<div class="stat-cards">${items
      .map((x) => {
        const inner = `<div class="stat-icon">${icon(x.icon || guessIcon(x.label))}</div><div class="stat-card-inner"><strong>${escapeHtml(x.value)}</strong><span>${escapeHtml(x.label)}</span></div>`;
        const panelId = x.panelId || (x.action ? `${x.action}ListPanel` : "");
        if (x.action && panelId) {
          return `<div class="stat-card stat-card--clickable" role="button" tabindex="0" data-stat-panel="${escapeHtml(panelId)}" aria-expanded="false">${inner}</div>`;
        }
        return `<div class="stat-card">${inner}</div>`;
      })
      .join("")}</div>`;
  }

  function studentTeachersTableHtml(teachers) {
    const rows = teachers.map((t) => `<tr><td>${who(t.name)}</td><td>${escapeHtml(t.subject || "")}</td><td>${escapeHtml(t.email)}</td></tr>`).join("");
    return `<div class="table-wrap table-wrap--tall"><table class="data-table"><thead><tr><th>Name</th><th>Subject</th><th>Username</th></tr></thead><tbody>${rows || '<tr><td colspan="3" class="notice">No teachers assigned to your periods yet.</td></tr>'}</tbody></table></div>`;
  }

  function teacherStudentsTableHtml(students) {
    const rows = students.map((s) => `<tr><td>${who(s.name)}</td><td>${escapeHtml(s.roll || "")}</td><td>${escapeHtml(s.email)}</td></tr>`).join("");
    return `<div class="table-wrap table-wrap--tall"><table class="data-table"><thead><tr><th>Name</th><th>Roll</th><th>Username</th></tr></thead><tbody>${rows || '<tr><td colspan="3" class="notice">No students enrolled in your periods.</td></tr>'}</tbody></table></div>`;
  }

  const toneFor = (v) => (v == null ? "" : v < 60 ? "low" : v < 75 ? "mid" : "");
  const colorFor = (v) => (v < 60 ? "var(--danger)" : v < 75 ? "var(--warning)" : "var(--success)");
  function ring(value, caption = "attendance") {
    const v = value == null ? 0 : Math.max(0, Math.min(100, value));
    return `<div class="ring ${toneFor(value)}" style="--v:${v}"><svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/>${v ? '<circle class="fill" cx="60" cy="60" r="52" pathLength="100"/>' : ""}</svg><div class="ring-val"><b>${value == null ? "—" : value + "%"}</b><small>${escapeHtml(caption)}</small></div></div>`;
  }
  const legend = (items) => `<div class="legend">${items.map(([l, v, c]) => `<div style="--c:${c}">${escapeHtml(l)}<b>${escapeHtml(v)}</b></div>`).join("")}</div>`;
  function bars(items, max) {
    const top = max || Math.max(1, ...items.map((i) => i.value));
    return `<div class="bars">${items
      .map((i) => `<div class="bar ${i.today ? "today" : ""}" tabindex="0" aria-label="${escapeHtml(i.label)}: ${escapeHtml(i.tip ?? i.value)}"><div class="bar-col"><div class="bar-fill" style="--h:${Math.round((i.value / top) * 100)}%"><span class="bar-tip">${escapeHtml(i.tip ?? i.value)}</span></div></div><small>${escapeHtml(i.label)}</small></div>`)
      .join("")}</div>`;
  }
  const empty = (ic, title, text = "") => `<div class="empty"><span class="empty-ico">${icon(ic)}</span><strong>${escapeHtml(title)}</strong>${text ? `<span>${escapeHtml(text)}</span>` : ""}</div>`;
  function statusBadge(status) {
    if (!status) return '<span class="badge">No mark</span>';
    const cls = isPresentStatus(status) ? "badge-present" : isAbsentStatus(status) ? "badge-absent" : status === "pending_review" ? "badge-pending" : "";
    return `<span class="badge ${cls}">${escapeHtml(attendanceLabel(status))}</span>`;
  }

  /** Where the clock sits relative to a slot today. */
  function slotPhase(start, end) {
    const d = new Date();
    const s = parseTimeToMinutes(start), e = parseTimeToMinutes(end), n = d.getHours() * 60 + d.getMinutes();
    if (s == null || e == null) return { phase: "", pct: 0 };
    if (n < s) return { phase: "next", pct: 0 };
    if (n > e) return { phase: "past", pct: 100 };
    return { phase: "now", pct: Math.round(((n - s) / Math.max(1, e - s)) * 100) };
  }
  function countdownText(hhmm) {
    const t = parseTimeToMinutes(hhmm);
    if (t == null) return "";
    const d = new Date();
    const left = Math.max(0, t * 60 - (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()));
    const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
    const p = (x) => String(x).padStart(2, "0");
    return h ? `${h}h ${p(m)}m` : `${p(m)}:${p(s)}`;
  }
  const countdown = (hhmm, label) => (hhmm ? `<div class="spot-count"><span data-count="${escapeHtml(hhmm)}">${countdownText(hhmm)}</span><small>${escapeHtml(label)}</small></div>` : "");
  const clockText = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  setInterval(() => {
    const set = (n, t) => { if (n.textContent !== t) n.textContent = t; };
    document.querySelectorAll("[data-clock]").forEach((n) => set(n, clockText()));
    document.querySelectorAll("[data-count]").forEach((n) => set(n, countdownText(n.dataset.count)));
  }, 1000);

  function renderUserHero(container, user, opts = {}) {
    if (!container || !user) return;
    const role = opts.role || user.role || "user";
    const roleLabel = opts.roleLabel || (role === "admin" ? "Administrator" : role === "teacher" ? "Teacher" : "Student");
    const h = new Date().getHours();
    const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    const date = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
    const html = `
      <div class="user-hero-inner">
        <div class="user-hero-avatar" aria-hidden="true">${escapeHtml(userInitials(user.name))}</div>
        <div class="user-hero-body">
          <p class="user-hero-greet">${greet}</p>
          <div class="user-hero-title">
            <h2>${escapeHtml(user.name)}</h2>
            <span class="badge user-hero-role">${escapeHtml(roleLabel)}</span>
            ${opts.badgeHtml || ""}
          </div>
          <div class="user-hero-metas">
            ${(opts.metaLines || []).map((line) => `<p class="user-hero-meta">${line}</p>`).join("")}
            <p class="user-hero-meta"><strong>Username</strong> ${escapeHtml(user.email)}</p>
          </div>
        </div>
        <div class="user-hero-side"><span class="user-hero-clock" data-clock>@@CLOCK@@</span><span class="user-hero-date">${escapeHtml(date)}</span>${opts.syncHtml || ""}</div>
      </div>`;
    if (container._html === html) return;
    container.classList.add("user-hero");
    container._html = html;
    container.innerHTML = html.replace("@@CLOCK@@", clockText());
  }

  /** Stable render for polled regions; keeps expanded stat panels open. */
  function render(host, html) {
    const stable = html.replace(/(<span data-count="[^"]*">)[^<]*/g, "$1");
    if (!host || host._html === stable) return false;
    const open = [...host.querySelectorAll('[data-stat-panel][aria-expanded="true"]')].map((c) => c.dataset.statPanel);
    const first = host._html === undefined;
    host._html = stable;
    host.innerHTML = html;
    wireStatCardPanels(host);
    open.forEach((id) => {
      const panel = document.getElementById(id), card = host.querySelector(`[data-stat-panel="${id}"]`);
      if (panel && card) { panel.classList.remove("hidden"); card.setAttribute("aria-expanded", "true"); }
    });
    if (first) FX.enter(host);
    return true;
  }

  function promptSessionCode(sessionId) {
    return new Promise((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "modal-backdrop is-open";
      backdrop.setAttribute("role", "presentation");
      const card = document.createElement("div");
      card.className = "modal-card";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-labelledby", "pinModalTitle");
      card.innerHTML = `
        <h2 id="pinModalTitle">Session code</h2>
        <p class="notice">Enter the 4-digit code shown on the teacher screen.</p>
        <div class="pin-inputs" id="pinInputs"></div>
        <p id="pinModalErr" class="notice pin-modal-err" hidden></p>
        <div class="modal-actions">
          <button type="button" class="secondary" id="pinCancel">Cancel</button>
          <button type="button" id="pinConfirm">Continue</button>
        </div>`;
      backdrop.appendChild(card);
      document.body.appendChild(backdrop);

      // One real input drives all four boxes, so each Backspace removes one digit on every keyboard.
      const host = card.querySelector("#pinInputs");
      host.classList.add("pin-single");
      host.innerHTML = '<span class="pin-digit" aria-hidden="true"></span>'.repeat(4) +
        '<input class="pin-field" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" enterkeyhint="done" aria-label="4-digit session code">';
      const boxes = [...host.querySelectorAll(".pin-digit")];
      const field = host.querySelector(".pin-field");

      const errEl = card.querySelector("#pinModalErr");
      let done = false;
      const toEnd = () => field.setSelectionRange(field.value.length, field.value.length);
      function paint(v) {
        const code = v.replace(/\D/g, "").slice(0, 4);
        if (field.value !== code) field.value = code;
        boxes.forEach((box, i) => {
          const ch = code[i] || "";
          if (box.textContent !== ch) box.textContent = ch;
          box.classList.toggle("filled", !!ch);
          box.classList.toggle("current", i === Math.min(code.length, 3));
        });
      }
      paint("");

      function close(result) {
        if (done) return;
        done = true;
        backdrop.remove();
        document.removeEventListener("keydown", onKey);
        resolve(result);
      }
      function showErr(msg) {
        errEl.hidden = !msg;
        errEl.textContent = msg || "";
        errEl.style.color = msg ? "var(--danger)" : "";
        if (msg) FX.replay(card, "shake", 500);
      }
      let checking = false;
      async function submit() {
        if (checking) return;
        const code = field.value;
        if (code.length !== 4) { field.focus(); return showErr("Enter all 4 digits."); }
        checking = true;
        let problem = "";
        try { if (!(await validateSessionCode(sessionId, code))) problem = "Incorrect code. Try again."; }
        catch (e) { problem = e.message; }
        checking = false;
        if (done) return;
        if (problem) {
          showErr(problem);
          paint("");
          field.focus();
          return;
        }
        showErr("");
        close(code);
      }

      field.addEventListener("input", () => { showErr(""); paint(field.value); });
      field.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); submit(); }
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home"].includes(e.key)) e.preventDefault();
      });
      ["focus", "click", "pointerup"].forEach((t) => field.addEventListener(t, () => setTimeout(toEnd)));
      field.addEventListener("paste", (e) => {
        const text = (e.clipboardData.getData("text") || "").replace(/\D/g, "");
        e.preventDefault();
        if (!text) return;
        showErr("");
        paint(text.length >= 4 ? text : field.value + text);
      });

      function onKey(e) { if (e.key === "Escape") close(null); }
      document.addEventListener("keydown", onKey);
      card.querySelector("#pinCancel").onclick = () => close(null);
      card.querySelector("#pinConfirm").onclick = submit;
      backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(null); });
      field.focus();
    });
  }

  function wireStatCardPanels(container) {
    if (!container) return;
    container.querySelectorAll(".stat-card--clickable[data-stat-panel]").forEach((card) => {
      const toggle = () => {
        const panel = document.getElementById(card.dataset.statPanel);
        if (!panel) return;
        panel.classList.toggle("hidden");
        const expanded = !panel.classList.contains("hidden");
        card.setAttribute("aria-expanded", expanded ? "true" : "false");
        if (expanded) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      card.addEventListener("click", toggle);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
      });
    });
  }

  window.AttendifyUI = {
    esc: escapeHtml, icon, hue, avatar, who, ring, legend, bars, empty, statusBadge, colorFor, slotPhase, countdown, render,
    userInitials, statCardsHtml, teacherStudentsTableHtml, studentTeachersTableHtml, wireStatCardPanels, renderUserHero, promptSessionCode,
  };
})();
