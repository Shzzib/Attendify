/** Shared icons, motion and feedback for every Attendify page. */
(function () {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    grid: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3h-3zM21 14v.01M21 21h-3M21 17.5V21"/>',
    scan: '<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M17 4.5a4 4 0 0 1 0 7M22 21v-1a6 6 0 0 0-3.5-5.4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    book: '<path d="M4 19V5a2 2 0 0 1 2-2h14v18H6a2 2 0 0 1-2-2zm0 0a2 2 0 0 1 2-2h14M9 7h6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    checkc: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    alert: '<path d="M12 3 2 20h20zM12 10v4M12 17v.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
    face: '<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M9 10v1M15 10v1M9.5 15a3.5 3.5 0 0 0 5 0"/>',
    live: '<circle cx="12" cy="12" r="2"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 8v4l3 2"/>',
    settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    camera: '<path d="M3 8a2 2 0 0 1 2-2h2l2-3h6l2 3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/>',
    coffee: '<path d="M17 8h1a4 4 0 0 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM7 2v2M11 2v2"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    play: '<path d="M7 4v16l13-8z"/>',
  };
  const icon = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${P[n] || P.grid}</svg>`;
  const LOGO = '<span class="brand-logo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/><path d="m8 12.5 3 3 5-6"/></svg></span>';

  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function hydrate(root = document) {
    root.querySelectorAll("i[data-i]").forEach((n) => (n.outerHTML = icon(n.dataset.i)));
    root.querySelectorAll(".brand").forEach((b) => {
      if (!b.querySelector(".brand-logo")) b.insertAdjacentHTML("afterbegin", LOGO);
    });
  }

  /* Toasts */
  function toast(msg, type = "success", life = 3800) {
    let host = document.querySelector(".toasts");
    if (!host) {
      host = document.createElement("div");
      host.className = "toasts";
      host.setAttribute("role", "status");
      document.body.appendChild(host);
    }
    const t = document.createElement("div");
    t.className = "toast " + type;
    t.style.setProperty("--life", life + "ms");
    t.innerHTML = `<span class="t-ico">${icon(type === "error" ? "alert" : type === "info" ? "info" : "check")}</span><span>${esc(msg)}</span>`;
    host.appendChild(t);
    while (host.children.length > 4) host.firstChild.remove();
    const close = () => {
      if (t.classList.contains("out")) return;
      t.classList.add("out");
      setTimeout(() => t.remove(), 350);
    };
    t.onclick = close;
    setTimeout(close, life);
  }

  /* Modals */
  function modal(html, { onClose, cls = "", sticky = false } = {}) {
    const prev = document.activeElement;
    const back = document.createElement("div");
    back.className = "modal-backdrop is-open " + cls;
    back.innerHTML = html;
    const card = back.firstElementChild;
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    let closed = false;
    const close = (val) => {
      if (closed) return;
      closed = true;
      back.remove();
      document.removeEventListener("keydown", key, true);
      if (prev && prev.focus && document.contains(prev)) prev.focus({ preventScroll: true });
      if (onClose) onClose(val);
    };
    const key = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (!sticky) close();
      }
    };
    document.addEventListener("keydown", key, true);
    back.addEventListener("click", (e) => {
      if (e.target === back && !sticky) close();
    });
    document.body.appendChild(back);
    return { back, card, close };
  }

  function confirmDialog(message, { title = "Are you sure?", ok = "Confirm", danger = false } = {}) {
    return new Promise((resolve) => {
      const m = modal(
        `<div class="modal-card"><h2>${esc(title)}</h2><p class="notice">${esc(message)}</p>
        <div class="modal-actions"><button type="button" class="secondary" data-no>Cancel</button><button type="button" class="${danger ? "danger" : ""}" data-yes>${esc(ok)}</button></div></div>`,
        { onClose: (v) => resolve(v === true) }
      );
      m.card.querySelector("[data-no]").onclick = () => m.close(false);
      const yes = m.card.querySelector("[data-yes]");
      yes.onclick = () => m.close(true);
      yes.focus();
    });
  }

  function result({ title, message, ok = true }) {
    const m = modal(
      `<div class="modal-card"><div class="result-mark ${ok ? "" : "warn"}"><svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="25"/><path d="${ok ? "m17 29 8 8 15-17" : "M28 16v14M28 39v.5"}"/></svg></div>
      <h2>${esc(title)}</h2><p class="notice">${esc(message)}</p><div class="modal-actions"><button type="button">Done</button></div></div>`
    );
    const b = m.card.querySelector("button");
    b.onclick = () => m.close();
    b.focus();
    if (ok) confetti();
  }

  function confetti(count = 140) {
    if (reduced) return;
    const c = document.createElement("canvas");
    c.className = "confetti";
    c.width = innerWidth;
    c.height = innerHeight;
    document.body.appendChild(c);
    const ctx = c.getContext("2d");
    const colors = ["#3b82f6", "#60a5fa", "#bfdbfe", "#38bdf8", "#818cf8", "#ffffff"];
    const parts = Array.from({ length: count }, () => ({
      x: c.width / 2, y: c.height * 0.45,
      vx: (Math.random() - 0.5) * 18, vy: -Math.random() * 16 - 3,
      s: 5 + Math.random() * 7, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      col: colors[(Math.random() * colors.length) | 0],
    }));
    const start = performance.now();
    (function frame(now) {
      const t = now - start;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1600) / 800);
      parts.forEach((p) => {
        p.vy += 0.38; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.col; ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.6); ctx.restore();
      });
      if (t < 2400) requestAnimationFrame(frame); else c.remove();
    })(start);
  }

  function replay(el, cls, ms = 700) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(el["_t" + cls]);
    el["_t" + cls] = setTimeout(() => el.classList.remove(cls), ms);
  }

  function countUp(el, dur = 1000) {
    const raw = el.textContent.trim();
    const m = raw.match(/^(\d+)(%?)$/);
    if (!m || reduced) return;
    const end = Number(m[1]);
    if (!end) return;
    const t0 = performance.now();
    (function step(now) {
      const k = Math.min(1, Math.max(0, (now - t0) / dur));
      el.textContent = Math.round(end * (1 - Math.pow(1 - k, 4))) + m[2];
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  /** Play entrance animations once inside a container. */
  function enter(host) {
    if (!host || reduced) return;
    host.querySelectorAll(".stat-card, .dash-panel, .spot, .tl-item, .class-card, .bar-fill, tbody tr, .timetable-cell--filled").forEach((n, i) => {
      const sib = n.parentElement ? Array.prototype.indexOf.call(n.parentElement.children, n) : i;
      n.style.setProperty("--i", Math.min(n.matches(".timetable-cell") ? i : sib, 16));
    });
    replay(host, "anim", 2200);
    host.querySelectorAll(".stat-card strong, .ring-val b").forEach((n) => countUp(n));
  }

  /** Replace innerHTML only when it changed, so polling never resets hover or animation. */
  function patch(host, html) {
    if (!host || host._html === html) return false;
    host._html = html;
    host.innerHTML = html;
    return true;
  }

  /* Sliding indicator for nav and segmented controls */
  function indicator(group) {
    if (!group || group._ind) return;
    const ind = document.createElement("span");
    ind.className = "nav-ind";
    ind.setAttribute("aria-hidden", "true");
    group.prepend(ind);
    group._ind = ind;
    const place = () => {
      const a = group.querySelector("button.is-active");
      if (!a || !a.offsetWidth) return;
      // Re-adding an existing class still fires a mutation and would loop forever.
      if (!group.classList.contains("has-ind")) group.classList.add("has-ind");
      ind.style.width = a.offsetWidth + "px";
      ind.style.height = a.offsetHeight + "px";
      ind.style.transform = `translate(${a.offsetLeft}px, ${a.offsetTop}px)`;
    };
    new MutationObserver(place).observe(group, { subtree: true, attributes: true, attributeFilter: ["class"] });
    new ResizeObserver(place).observe(group);
    if (document.fonts) document.fonts.ready.then(place);
    place();
  }

  /* Command palette */
  let extraCommands = () => [];
  function openPalette() {
    if (document.querySelector(".cmdk")) return;
    const cmds = [
      ...[...document.querySelectorAll(".side-nav button")].filter((b) => b.offsetParent).map((b) => ({
        label: "Go to " + b.textContent.trim(), hint: "Navigate", icon: b.dataset.icon || "arrow", run: () => b.click(),
      })),
      ...extraCommands(),
      { label: "Toggle theme", hint: "Appearance", icon: "moon", run: () => setTimeout(toggleTheme, 50) },
    ];
    if (typeof logout === "function") cmds.push({ label: "Log out", hint: "Account", icon: "logout", run: () => logout() });
    const m = modal(`<div class="cmdk"><div class="cmdk-in">${icon("search")}<input placeholder="Search pages and actions…" aria-label="Search commands"><kbd>Esc</kbd></div><div class="cmdk-list"></div></div>`, { cls: "cmdk-back" });
    const input = m.card.querySelector("input");
    const list = m.card.querySelector(".cmdk-list");
    let shown = [], sel = 0;
    const run = (c) => { m.close(); if (c) c.run(); };
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      shown = cmds.filter((c) => (q ? (c.label + " " + (c.hint || "")).toLowerCase().includes(q) : !c.searchOnly)).slice(0, 30);
      sel = Math.min(sel, Math.max(0, shown.length - 1));
      list.innerHTML = shown.map((c, i) => `<button type="button" data-k="${i}" class="${i === sel ? "sel" : ""}">${icon(c.icon)}<span>${esc(c.label)}</span><small>${esc(c.hint || "")}</small></button>`).join("") || '<div class="empty">Nothing matches that search.</div>';
    };
    const mark = () => {
      [...list.children].forEach((b, i) => b.classList.toggle("sel", i === sel));
      if (list.children[sel]) list.children[sel].scrollIntoView({ block: "nearest" });
    };
    input.oninput = () => { sel = 0; draw(); };
    input.onkeydown = (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); mark(); }
      if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
      if (e.key === "Enter") { e.preventDefault(); if (shown[sel]) run(shown[sel]); }
    };
    list.onclick = (e) => { const b = e.target.closest("[data-k]"); if (b) run(shown[b.dataset.k]); };
    draw();
    input.focus();
  }

  /* Themed dropdowns. The native <select> stays in place and keeps holding the value. */
  let openMenu = null;
  let menuSeq = 0;

  function closeMenu(refocus) {
    if (!openMenu) return;
    const m = openMenu;
    openMenu = null;
    m.menu.remove();
    m.trigger.setAttribute("aria-expanded", "false");
    m.trigger.removeAttribute("aria-activedescendant");
    m.trigger.classList.remove("is-open");
    if (refocus && m.trigger.isConnected) m.trigger.focus({ preventScroll: true });
  }

  function showMenu(sel, trigger, sync) {
    closeMenu();
    const id = "dd" + ++menuSeq;
    const menu = document.createElement("div");
    menu.className = "dd-menu";
    const searchable = sel.options.length > 12;
    menu.innerHTML = (searchable ? `<div class="dd-search">${icon("search")}<input type="text" placeholder="Search…" aria-label="Search options"></div>` : "") +
      `<div class="dd-list" role="listbox" id="${id}"></div>`;
    const list = menu.querySelector(".dd-list");
    const search = menu.querySelector("input");
    let rows = [], active = -1, typed = "", typedAt = 0;

    const mark = (i, scroll = true) => {
      active = i;
      rows.forEach((r, k) => r.node.classList.toggle("active", k === i));
      const r = rows[i];
      if (!r) return;
      (search || trigger).setAttribute("aria-activedescendant", r.node.id);
      if (!scroll) return;
      const top = r.node.offsetTop, bottom = top + r.node.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top - 6;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 6;
    };
    const step = (dir) => {
      for (let i = active + dir; i >= 0 && i < rows.length; i += dir) if (!rows[i].opt.disabled) return mark(i);
    };
    const draw = () => {
      const q = search ? search.value.trim().toLowerCase() : "";
      list.innerHTML = "";
      rows = [...sel.options].filter((o) => !q || o.text.toLowerCase().includes(q)).sort((a, b) => a.disabled - b.disabled).map((opt, k) => {
        const node = document.createElement("div");
        const on = opt.index === sel.selectedIndex;
        node.className = "dd-opt" + (on ? " on" : "") + (opt.disabled ? " off" : "");
        node.id = `${id}-${k}`;
        node.setAttribute("role", "option");
        node.setAttribute("aria-selected", on);
        if (opt.disabled) node.setAttribute("aria-disabled", "true");
        const [main, ...rest] = opt.text.split(" — ");
        node.innerHTML = `<span>${esc(main)}</span>${rest.length ? `<small>${esc(rest.join(" — "))}</small>` : on ? icon("check") : ""}`;
        node.onclick = () => choose(k);
        node.onpointermove = (e) => { if (e.pointerType === "mouse" && !opt.disabled && active !== k) mark(k, false); };
        list.appendChild(node);
        return { opt, node };
      });
      if (!rows.length) list.innerHTML = '<div class="dd-empty">No matches</div>';
      active = -1;
      const cur = rows.findIndex((r) => r.opt.index === sel.selectedIndex && !r.opt.disabled);
      if (cur >= 0 && !q) mark(cur); else step(1);
    };
    function choose(i) {
      const r = rows[i];
      if (!r || r.opt.disabled) return;
      closeMenu(true);
      if (sel.selectedIndex === r.opt.index) return;
      sel.selectedIndex = r.opt.index;
      sync();
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const onKey = (e) => {
      const k = e.key;
      if (k === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
      else if (k === "Tab") closeMenu(true);
      else if (k === "ArrowDown" || k === "ArrowUp") { e.preventDefault(); step(k === "ArrowDown" ? 1 : -1); }
      else if (!search && (k === "Home" || k === "End")) { e.preventDefault(); active = k === "Home" ? -1 : rows.length; step(k === "Home" ? 1 : -1); }
      else if (k === "Enter" || (k === " " && !search)) { e.preventDefault(); e.stopPropagation(); choose(active); }
      else if (!search && k.length === 1 && !e.metaKey && !e.ctrlKey) {
        typed = (Date.now() - typedAt < 700 ? typed : "") + k.toLowerCase();
        typedAt = Date.now();
        const i = rows.findIndex((r) => !r.opt.disabled && r.opt.text.toLowerCase().startsWith(typed));
        if (i >= 0) mark(i);
      }
    };

    // Keep focus on the trigger and stop page-level handlers from treating this as an outside click.
    menu.addEventListener("mousedown", (e) => { if (e.target !== search) e.preventDefault(); });
    menu.addEventListener("click", (e) => e.stopPropagation());
    if (search) { search.oninput = draw; search.onkeydown = onKey; }
    document.body.appendChild(menu);
    openMenu = { sel, trigger, menu, onKey, draw };
    trigger.setAttribute("aria-expanded", "true");
    trigger.setAttribute("aria-controls", id);
    trigger.classList.add("is-open");

    const r = trigger.getBoundingClientRect();
    const below = innerHeight - r.bottom - 14, above = r.top - 14;
    const width = Math.min(Math.max(r.width, 200), innerWidth - 16);
    menu.style.width = width + "px";
    menu.style.left = Math.max(8, Math.min(r.left, innerWidth - width - 8)) + "px";
    draw();
    const up = below < Math.min(menu.offsetHeight, 260) && above > below;
    menu.style.maxHeight = Math.max(120, Math.min(320, up ? above : below)) + "px";
    if (up) { menu.classList.add("up"); menu.style.bottom = innerHeight - r.top + 6 + "px"; }
    else menu.style.top = r.bottom + 6 + "px";
    mark(active);
    if (search && finePointer) search.focus({ preventScroll: true });
  }

  function enhanceSelect(sel) {
    if (sel._dd || sel.multiple || sel.classList.contains("hidden")) return;
    sel._dd = true;
    const trigger = document.createElement("div");
    trigger.className = "dd";
    trigger.tabIndex = 0;
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    const label = sel.closest("label") || (sel.previousElementSibling?.tagName === "LABEL" ? sel.previousElementSibling : null);
    const name = sel.getAttribute("aria-label") || (label && [...label.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim());
    if (name) trigger.setAttribute("aria-label", name);
    trigger.innerHTML = `<span class="dd-val"></span>${icon("down")}`;
    const val = trigger.firstChild;
    const sync = () => {
      const text = sel.selectedOptions[0]?.text || "Select…";
      if (val.textContent !== text) val.textContent = text;
      trigger.classList.toggle("off", sel.disabled);
    };
    ["value", "selectedIndex"].forEach((prop) => {
      const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
      Object.defineProperty(sel, prop, { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, v); sync(); } });
    });
    new MutationObserver(() => { sync(); if (openMenu && openMenu.sel === sel) openMenu.draw(); })
      .observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    sel.addEventListener("change", sync);
    sel.classList.add("dd-native");
    sel.tabIndex = -1;
    sel.setAttribute("aria-hidden", "true");
    sel.after(trigger);
    const toggle = () => {
      if (sel.disabled) return;
      if (openMenu && openMenu.sel === sel) closeMenu(true);
      else { trigger.focus({ preventScroll: true }); showMenu(sel, trigger, sync); }
    };
    trigger.addEventListener("click", (e) => { e.preventDefault(); toggle(); });
    if (label && !label.contains(sel)) label.addEventListener("click", () => trigger.focus());
    trigger.addEventListener("keydown", (e) => {
      if (openMenu && openMenu.sel === sel) return openMenu.onKey(e);
      if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); toggle(); }
    });
    sync();
  }

  function initDropdowns() {
    const scan = (root) => root.querySelectorAll("select").forEach(enhanceSelect);
    scan(document);
    new MutationObserver((muts) => {
      if (openMenu && !openMenu.sel.isConnected) closeMenu();
      muts.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) n.tagName === "SELECT" ? enhanceSelect(n) : scan(n); }));
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener("pointerdown", (e) => {
      if (openMenu && !openMenu.menu.contains(e.target) && !openMenu.trigger.contains(e.target)) closeMenu();
    }, true);
    document.addEventListener("scroll", (e) => {
      if (openMenu && !(e.target instanceof Node && openMenu.menu.contains(e.target))) closeMenu();
    }, true);
    let w = innerWidth;
    window.addEventListener("resize", () => { if (innerWidth !== w) closeMenu(); w = innerWidth; });
  }

  function init() {
    const amb = document.createElement("div");
    amb.className = "ambient";
    amb.setAttribute("aria-hidden", "true");
    amb.innerHTML = "<i></i><i></i>";
    document.body.prepend(amb);
    hydrate();
    initDropdowns();
    document.querySelectorAll(".side-nav, .seg, .admin-subnav").forEach(indicator);
    document.querySelectorAll("[data-cmdk]").forEach((b) => {
      b.addEventListener("click", openPalette);
      const k = b.querySelector("kbd");
      if (k && !/Mac|iPhone|iPad/.test(navigator.platform)) k.textContent = "Ctrl K";
    });
    if (document.querySelector("[data-cmdk]")) {
      document.addEventListener("keydown", (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); }
      });
    }
    document.querySelectorAll("[data-reveal]").forEach((n, i) => {
      n.style.setProperty("--i", i);
      n.classList.add("reveal-in");
      setTimeout(() => n.classList.remove("reveal-in"), 1400);
    });

    document.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("button, .btn");
      if (!b || b.disabled || reduced || b.closest(".seg, .admin-subnav, .cmdk")) return;
      const r = b.getBoundingClientRect();
      const d = Math.max(r.width, r.height) * 2.2;
      const s = document.createElement("span");
      s.className = "ripple";
      s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
      b.appendChild(s);
      setTimeout(() => s.remove(), 650);
    });

    document.addEventListener("click", (e) => {
      const img = e.target.closest("img.thumb");
      if (!img) return;
      const m = modal('<div><img alt="Verification photo"></div>', { cls: "lightbox" });
      m.card.querySelector("img").src = img.src;
      m.card.onclick = () => m.close();
    });

    if (finePointer && !reduced) {
      document.addEventListener("pointermove", (e) => {
        const c = e.target.closest && e.target.closest(".stat-card, [data-spot]");
        if (!c) return;
        const r = c.getBoundingClientRect();
        c.style.setProperty("--mx", e.clientX - r.left + "px");
        c.style.setProperty("--my", e.clientY - r.top + "px");
      }, { passive: true });
      document.querySelectorAll("[data-magnetic]").forEach((b) => {
        b.addEventListener("pointermove", (e) => {
          const r = b.getBoundingClientRect();
          b.style.translate = `${(e.clientX - r.left - r.width / 2) * 0.18}px ${(e.clientY - r.top - r.height / 2) * 0.3}px`;
        });
        b.addEventListener("pointerleave", () => (b.style.translate = ""));
      });
    }
  }

  window.FX = { icon, esc, hydrate, toast, modal, confirm: confirmDialog, result, confetti, replay, countUp, enter, patch, indicator, reduced, finePointer, commands: (fn) => (extraCommands = fn) };
  init();
})();
