/** Interactive previews for the landing and sign-in pages. Sample data only. */
(function () {
  const $ = (id) => document.getElementById(id);
  const { icon, reduced } = FX;
  const rnd = (n) => Math.floor(Math.random() * n);
  const code4 = () => String(1000 + rnd(9000));

  /* Decorative QR that morphs between patterns */
  function makeQr(canvas) {
    const ctx = canvas.getContext("2d"), N = 25, cell = canvas.width / N;
    const finder = (x, y) => {
      for (const [fx, fy] of [[0, 0], [N - 7, 0], [0, N - 7]]) {
        const a = x - fx, b = y - fy;
        if (a >= -1 && a <= 7 && b >= -1 && b <= 7) {
          if (a < 0 || b < 0 || a > 6 || b > 6) return 0;
          return a === 0 || a === 6 || b === 0 || b === 6 || (a > 1 && a < 5 && b > 1 && b < 5) ? 1 : 0;
        }
      }
      return -1;
    };
    const gen = () => Array.from({ length: N * N }, (_, i) => { const f = finder(i % N, (i / N) | 0); return f < 0 ? (Math.random() > 0.52 ? 1 : 0) : f; });
    let cur = gen().map(() => 0), target = gen(), raf;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#0a1226";
      cur.forEach((v, i) => {
        if (v < 0.03) return;
        const s = cell * v * 0.94, x = (i % N) * cell + (cell - s) / 2, y = ((i / N) | 0) * cell + (cell - s) / 2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, s, s, s * 0.28); else ctx.rect(x, y, s, s);
        ctx.fill();
      });
    };
    const morph = () => {
      target = gen();
      if (reduced) { cur = target.slice(); return draw(); }
      const from = cur.slice(), t0 = performance.now();
      cancelAnimationFrame(raf);
      const step = (now) => {
        const t = now - t0;
        cur = from.map((f, i) => { const k = Math.min(1, Math.max(0, (t - ((i % N) + ((i / N) | 0)) * 12) / 350)); return f + (target[i] - f) * k; });
        draw();
        if (t < 1000) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    morph();
    return morph;
  }

  /* Dot field that ripples away from the pointer */
  function field(canvas) {
    const ctx = canvas.getContext("2d"), host = canvas.parentElement;
    let w, h, dots = [], visible = true;
    const m = { x: -999, y: -999 }, waves = [];
    const size = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = host.clientWidth; h = host.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const gap = w < 700 ? 34 : 30;
      dots = [];
      for (let x = gap / 2; x < w; x += gap) for (let y = gap / 2; y < h; y += gap) dots.push({ x, y, ox: 0, oy: 0 });
      if (reduced) frame(0);
    };
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    host.addEventListener("pointermove", (e) => Object.assign(m, pos(e)));
    host.addEventListener("pointerleave", () => { m.x = m.y = -999; });
    host.addEventListener("pointerdown", (e) => waves.push({ ...pos(e), t: performance.now() }));
    new IntersectionObserver(([en]) => (visible = en.isIntersecting)).observe(host);
    function frame(t) {
      ctx.clearRect(0, 0, w, h);
      const dark = document.documentElement.dataset.theme === "dark" || host.classList.contains("login-art");
      const base = dark ? "170,200,255" : "20,40,90", hot = dark ? "96,165,250" : "37,99,235";
      for (let i = waves.length - 1; i >= 0; i--) if (t - waves[i].t > 1800) waves.splice(i, 1);
      for (const d of dots) {
        const dx = d.x - m.x, dy = d.y - m.y, dist = Math.hypot(dx, dy) || 1;
        let f = Math.max(0, 1 - dist / 170);
        for (const wv of waves) {
          const age = (t - wv.t) / 1800, r = age * 900, wd = Math.hypot(d.x - wv.x, d.y - wv.y);
          f = Math.max(f, Math.max(0, 1 - Math.abs(wd - r) / 70) * (1 - age));
        }
        d.ox += ((dx / dist) * f * 22 - d.ox) * 0.15;
        d.oy += ((dy / dist) * f * 22 - d.oy) * 0.15;
        const amb = (Math.sin(d.x * 0.012 + t * 0.001) + Math.cos(d.y * 0.015 + t * 0.0008)) * 0.25 + 0.5;
        ctx.fillStyle = f > 0.05 ? `rgba(${hot},${0.25 + f * 0.7})` : `rgba(${base},${0.06 + amb * 0.16})`;
        ctx.beginPath(); ctx.arc(d.x + d.ox, d.y + d.oy, 1.2 + f * 2.4, 0, 7); ctx.fill();
      }
    }
    size();
    addEventListener("resize", size);
    if (!reduced) (function loop(t) { if (visible) frame(t); requestAnimationFrame(loop); })(0);
  }
  if ($("field")) field($("field"));

  /* Hero stage */
  const stage = $("stage");
  if (stage) {
    const inner = stage.querySelector(".stage-in");
    if (FX.finePointer && !reduced) {
      const host = stage.closest("header, .login-art");
      host.addEventListener("pointermove", (e) => {
        const r = stage.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) / innerWidth, y = (e.clientY - r.top - r.height / 2) / innerHeight;
        inner.style.setProperty("--ry", (x * 26).toFixed(1) + "deg");
        inner.style.setProperty("--rx", (-y * 20).toFixed(1) + "deg");
      });
      host.addEventListener("pointerleave", () => { inner.style.removeProperty("--rx"); inner.style.removeProperty("--ry"); });
    }
    const morph = makeQr($("heroQr"));
    $("heroCode").innerHTML = [...code4()].map((c) => `<b>${c}</b>`).join("");
    let t0 = performance.now();
    setInterval(() => {
      let el = (performance.now() - t0) / 1000;
      if (el >= 10) { t0 = performance.now(); el = 0; morph(); }
      $("heroTimer").style.strokeDashoffset = el * 10;
      $("heroSecs").textContent = Math.ceil(10 - el);
    }, 100);
    const names = ["Aarav Shah", "Diya Rao", "Kabir Das", "Isha Jain", "Rohan Gupta", "Meher Kaur", "Neel Joshi", "Tara Bose", "Yash Verma", "Zoya Ali"];
    const hues = [210, 235, 195, 260, 222];
    let n = 18, k = 0;
    const tick = () => {
      n = n >= 40 ? 18 : n + 1;
      const name = names[k++ % names.length];
      $("heroCount").textContent = n;
      $("heroMeter").style.setProperty("--w", (n / 40) * 100 + "%");
      const feed = $("heroFeed");
      feed.insertAdjacentHTML("afterbegin", `<div><span class="av" style="--h:${hues[k % 5]}">${name.split(" ").map((s) => s[0]).join("")}</span>${name}${icon("checkc")}</div>`);
      while (feed.children.length > 2) feed.lastChild.remove();
    };
    tick(); tick();
    if (!reduced) setInterval(tick, 1800);
  }

  if (!$("marquee")) return;

  /* Split headline */
  const h1 = document.querySelector(".split");
  let wi = 0;
  [...h1.childNodes].forEach((node) => {
    if (node.nodeType !== 3) return;
    const frag = document.createDocumentFragment();
    node.textContent.split(/(\s+)/).forEach((part) => {
      if (!part.trim()) return frag.append(part);
      const o = document.createElement("span"); o.className = "w";
      o.innerHTML = `<span style="--i:${wi++}">${part}</span>`;
      frag.append(o);
    });
    node.replaceWith(frag);
  });

  const words = ["Rotating QR", "Geofencing", "Face match", "Live roster", "Weekly timetables", "Substitute cover", "CSV reports"];
  $("marquee").innerHTML = [...words, ...words, ...words, ...words].map((w) => `<span>${w}</span>`).join("");

  const nav = document.querySelector(".lnav"), bar = document.querySelector(".scroll-bar");
  const onScroll = () => {
    nav.classList.toggle("stuck", scrollY > 30);
    bar.style.setProperty("--p", scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  const io = new IntersectionObserver((ents) => ents.forEach((en) => {
    if (!en.isIntersecting) return;
    const el = en.target;
    el.classList.add("in"); io.unobserve(el);
    const num = el.querySelector("[data-num]");
    if (num && !reduced) {
      const end = +num.dataset.num, suf = num.dataset.suf || "", start = end ? 0 : 99, t0 = performance.now();
      (function s(now) { const k = Math.min(1, Math.max(0, (now - t0) / 1400)); num.textContent = Math.round(start + (end - start) * (1 - (1 - k) ** 3)) + suf; if (k < 1) requestAnimationFrame(s); })(t0);
    }
    if (el.contains($("slots"))) roll();
  }), { threshold: 0.12 });
  document.querySelectorAll("[data-in]").forEach((el) => {
    if (el.parentElement.matches(".bento, .facts")) el.style.setProperty("--d", [...el.parentElement.children].indexOf(el) * 0.08 + "s");
    io.observe(el);
  });

  /* Bento toys */
  const tileMorph = makeQr($("tileQr"));
  $("tileQrBtn").onclick = tileMorph;

  const radar = $("radar"), me = radar.querySelector(".me"), rTile = radar.closest(".tile"), rText = $("radarText"), rDefault = rText.textContent;
  rTile.addEventListener("pointermove", (e) => {
    const r = radar.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const meters = Math.round((Math.hypot(x - r.width / 2, y - r.height / 2) / (r.width / 2)) * 150);
    me.style.left = x + "px"; me.style.top = y + "px";
    radar.classList.toggle("out", meters > 150);
    rText.textContent = meters > 150 ? `${meters} m away. Too far to check in.` : `${meters} m from class. You're good to go.`;
  });
  rTile.addEventListener("pointerleave", () => { me.style.left = me.style.top = ""; radar.classList.remove("out"); rText.textContent = rDefault; });

  const eyes = document.querySelector("#facebox .eyes");
  addEventListener("pointermove", (e) => {
    const r = $("facebox").getBoundingClientRect();
    const a = Math.atan2(e.clientY - r.top - 90, e.clientX - r.left - 95);
    eyes.style.transform = `translate(${Math.cos(a) * 5}px, ${Math.sin(a) * 4}px)`;
  }, { passive: true });

  $("slots").innerHTML = [0, 1, 2, 3].map((i) => `<div class="slot"><div style="--i:${i}">${[...Array(20)].map((_, d) => `<b>${d % 10}</b>`).join("")}</div></div>`).join("");
  function roll() { [...$("slots").querySelectorAll(".slot div")].forEach((d) => (d.style.transform = `translateY(-${(10 + rnd(10)) * 78}px)`)); }
  $("slots").onclick = roll;

  const heat = $("heat");
  heat.innerHTML = "<i></i>".repeat(84);
  const shade = (c) => c.style.setProperty("--o", [0, 0.25, 0.5, 0.8, 1][rnd(5)]);
  [...heat.children].forEach(shade);
  if (!reduced) setInterval(() => shade(heat.children[rnd(84)]), 250);

  /* Try-it phone */
  const screen = $("screen"), steps = [...$("trySteps").children];
  let pin = code4(), timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const faceSvg = $("facebox").innerHTML;
  function go(i) {
    timers.forEach(clearTimeout); timers = [];
    steps.forEach((s, j) => { s.classList.toggle("on", j === i || (i === 4 && j === 3 && innerWidth <= 640)); s.classList.toggle("done", j < i); s.querySelector("b").innerHTML = j < i ? icon("check") : j + 1; });
    if (i === 0) {
      pin = code4();
      screen.innerHTML = `<span class="badge badge-present badge-live">Physics · 10:40</span><div class="scan-frame"><canvas width="200" height="200"></canvas></div><h3>Scan to check in</h3><p class="notice">Hold steady over the code.</p><button class="btn-full">Scan code</button>`;
      makeQr(screen.querySelector("canvas"));
      const b = screen.querySelector("button");
      b.onclick = () => { b.disabled = true; b.innerHTML = '<span class="spinner"></span> Validating'; later(() => go(1), 1000); };
    } else if (i === 1) {
      screen.innerHTML = `<h3>Session code</h3><p class="notice">The board shows</p><div class="hint-code">${pin}</div><div class="pin-inputs">${[1, 2, 3, 4].map((d) => `<input class="pin-digit" inputmode="numeric" maxlength="1" aria-label="Demo digit ${d}">`).join("")}</div><p class="notice" id="tryErr">Type it in, or let us fill it.</p><button class="btn-full">Fill it for me</button>`;
      const ins = [...screen.querySelectorAll("input")];
      const set = (inp, v) => { inp.value = v; inp.classList.toggle("filled", !!v); };
      const check = () => {
        const v = ins.map((x) => x.value).join("");
        if (v.length < 4) return;
        if (v === pin) { $("tryErr").textContent = "Code accepted"; later(() => go(2), 600); }
        else { $("tryErr").textContent = `Not quite. Try ${pin}.`; FX.replay(screen.querySelector(".pin-inputs"), "shake", 500); ins.forEach((x) => set(x, "")); ins[0].focus(); }
      };
      ins.forEach((inp, j) => {
        inp.oninput = () => { set(inp, inp.value.replace(/\D/g, "")); if (inp.value && ins[j + 1]) ins[j + 1].focus(); check(); };
        inp.onkeydown = (e) => { if (e.key === "Backspace" && !inp.value && ins[j - 1]) { e.preventDefault(); set(ins[j - 1], ""); ins[j - 1].focus(); } };
      });
      const b = screen.querySelector("button");
      b.onclick = () => { b.disabled = true; ins.forEach((x, j) => later(() => { set(x, pin[j]); check(); }, j * 180)); };
    } else if (i === 2) {
      screen.innerHTML = `<div class="radar out"><span></span><span></span><span></span><em class="sweep"></em><b class="me" style="left:105%;top:-5%;transition:all 1.6s cubic-bezier(.22,1,.36,1)"></b></div><h3>Finding you…</h3><p class="notice" id="tryGeo">Checking the class area.</p><button class="btn-full" disabled>Continue</button>`;
      const r = screen.querySelector(".radar"), dot = r.querySelector(".me"), b = screen.querySelector("button");
      later(() => { dot.style.left = "58%"; dot.style.top = "44%"; }, 200);
      later(() => { r.classList.remove("out"); screen.querySelector("h3").textContent = "You're here"; $("tryGeo").textContent = "32 m from class, inside the 150 m limit."; b.disabled = false; }, 1500);
      b.onclick = () => go(3);
    } else if (i === 3) {
      screen.innerHTML = `<div class="facebox">${faceSvg}</div><h3>Look at the camera</h3><p class="notice" id="tryFace">Comparing with your enrolled face.</p><button class="btn-full">Verify</button>`;
      const b = screen.querySelector("button");
      b.onclick = () => { b.disabled = true; b.innerHTML = '<span class="spinner"></span> Verifying'; later(() => go(4), 1300); };
    } else {
      screen.innerHTML = `<div class="result-mark"><svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="25"/><path d="m17 29 8 8 15-17"/></svg></div><h3>You're present</h3><p class="notice">Physics · marked at 10:42. Your teacher can see it now.</p><button class="btn-full secondary">Run it again</button>`;
      screen.querySelector("button").onclick = () => go(0);
      FX.confetti(110);
    }
  }
  go(0);

  /* Roles */
  const stat = (v, l, ic) => `<div class="stat-card"><div class="stat-icon">${icon(ic)}</div><div class="stat-card-inner"><strong>${v}</strong><span>${l}</span></div></div>`;
  const tl = (t, a, b, badge, cls, h, live) => `<li class="tl-item ${live ? "is-live" : ""}" style="--h:${h}"><div class="tl-time">${t}</div><div class="tl-main"><strong>${a}</strong><span class="sub">${b}</span></div><span class="badge ${cls}">${badge}</span></li>`;
  const roles = [
    ["Set up the whole campus.", ["Create teacher and student accounts", "Drag teachers onto a weekly timetable", "Assign a substitute for a single day", "Export attendance reports as CSV"],
      `<div class="stat-cards">${stat(5, "Classes", "book")}${stat(50, "Students", "users")}${stat("92%", "Attendance", "chart")}</div><div class="bars" style="height:150px">${[70, 90, 60, 100, 80].map((v, i) => `<div class="bar"><div class="bar-col"><div class="bar-fill" style="--h:${v}%"></div></div><small>${DAYN(i)}</small></div>`).join("")}</div>`],
    ["Run class from one screen.", ["Start a session when your period goes live", "Project the QR and code full screen", "Watch students arrive in real time", "Review unclear matches and submit"],
      `<ul class="timeline">${tl("09:00", "Class 1", "18 of 20 present", "Done", "")}${tl("10:40", "Class 3", "Session in progress", "Live", "badge-present badge-live", 90, 1)}${tl("13:10", "Class 2", "Covering for a colleague", "Cover", "badge-pending", 255)}</ul>`],
    ["Know where you stand.", ["See today's classes and what's next", "Check in with two quick steps", "Browse a colour-coded week", "Track your attendance percentage"],
      `<div class="ring-wrap" style="justify-content:center"><div class="ring" style="--v:88"><svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/><circle class="fill" cx="60" cy="60" r="52" pathLength="100"/></svg><div class="ring-val"><b>88%</b><small>attendance</small></div></div><div class="legend"><div style="--c:var(--success)">Present<b>44</b></div><div style="--c:var(--danger)">Absent<b>6</b></div><div style="--c:var(--warning)">In review<b>1</b></div></div></div>`],
  ];
  function DAYN(i) { return ["Mon", "Tue", "Wed", "Thu", "Fri"][i]; }
  const showRole = (i) => {
    const [t, list, mock] = roles[i];
    $("roleBody").innerHTML = `<div><h3>${t}</h3><ul class="checks">${list.map((l) => `<li>${icon("check")}${l}</li>`).join("")}</ul></div><div class="mock"><div class="mock-top"><i></i><i></i><i></i></div>${mock}</div>`;
    $("roleSeg").querySelectorAll("button").forEach((b, j) => b.classList.toggle("is-active", i === j));
    FX.enter($("roleBody").querySelector(".mock"));
  };
  $("roleSeg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) showRole(+b.dataset.r); });
  showRole(0);
})();
