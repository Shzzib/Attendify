/** Bulk import of students and teachers from spreadsheets, documents, PDFs and images. */
(function () {
  const LIBS = {
    xlsx: "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js",
    pdf: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js",
    pdfWorker: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js",
    ocr: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
  };
  const loaded = {};
  function lib(name) {
    return (loaded[name] = loaded[name] || new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = LIBS[name];
      s.onload = resolve;
      s.onerror = () => { delete loaded[name]; s.remove(); reject(new Error("Couldn't download the file reader. Check your internet connection.")); };
      document.head.appendChild(s);
    }));
  }

  /* ---------- Field recognition ---------- */
  const LABELS = { name: "Name", email: "Username", password: "Password", role: "Role", roll: "Roll no", branch: "Branch", subject: "Subject" };
  const HEADERS = {
    name: ["name", "fullname", "studentname", "teachername", "facultyname", "staffname", "nameofstudent", "nameofthestudent", "nameofteacher", "nameoftheteacher", "employeename", "candidatename", "nameofcandidate"],
    first: ["firstname", "fname", "givenname"],
    last: ["lastname", "lname", "surname", "familyname"],
    email: ["username", "user", "userid", "login", "loginid", "loginname", "email", "emailid", "emailaddress", "mail", "mailid", "useremail", "account"],
    password: ["password", "pass", "pwd", "passwd", "passcode", "defaultpassword", "temppassword", "temporarypassword"],
    role: ["role", "roles", "usertype", "userrole", "accounttype", "designation", "position", "type", "category", "studentorteacher", "teacherorstudent", "studentteacher"],
    roll: ["roll", "rollno", "rollnumber", "rollnum", "rno", "regno", "regnumber", "registrationno", "registrationnumber", "registerationnumber", "enrollmentno", "enrollmentnumber", "enrolmentno", "enrolmentnumber", "admissionno", "admissionnumber", "usn", "urn", "prn", "htno", "hallticket", "hallticketno", "studentid", "idno", "idnumber"],
    branch: ["branch", "branchname", "department", "dept", "stream", "course", "program", "programme", "specialization", "specialisation", "discipline", "major"],
    subject: ["subject", "subjects", "subjectname", "subjecttaught", "teachingsubject", "coursetaught", "paper"],
  };
  const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const LOOKUP = new Map();
  Object.entries(HEADERS).forEach(([f, list]) => list.forEach((h) => LOOKUP.set(norm(h), f)));
  const fieldOf = (h) => LOOKUP.get(norm(h)) || null;
  // When two columns fit one field ("Username" and "Email"), the earlier alias wins.
  function pickColumns(cells) {
    const map = {};
    const loose = cells.findIndex((c) => /^(student|teacher)$/.test(norm(c)));
    const rank = (f, c) => HEADERS[f].indexOf(norm(c));
    cells.forEach((c, i) => {
      const f = fieldOf(c);
      if (f && (map[f] == null || rank(f, c) < rank(f, cells[map[f]]))) map[f] = i;
    });
    if (loose >= 0 && map.name == null && map.first == null) map.name = loose;
    return map;
  }

  const clean = (v) => {
    const s = String(v ?? "").replace(/\s+/g, " ").trim();
    return /^(-+|—|–|n\/?a|nil|null|none|undefined|\?+|_+|\.+)$/i.test(s) ? "" : s;
  };

  function roleOf(v) {
    const s = String(v || "").toLowerCase().trim();
    if (!s) return "";
    const st = /\b(students?|stud|pupil|learner|scholar|trainee)\b/.test(s) || s === "s";
    const te = /\b(teachers?|faculty|faculties|professor|prof|lecturer|instructor|staff|tutor|educator|hod|mentor|teaching)\b/.test(s) || s === "t";
    return st === te ? "" : st ? "student" : "teacher";
  }

  /** Maps a header row to fields, or null if it isn't a header. */
  function headerMap(cells) {
    const map = pickColumns(cells);
    const n = Object.keys(map).length;
    const hasName = map.name != null || map.first != null;
    if (!hasName || n < 2) return null;
    // A data row such as "Asha, Student, pass" also contains heading-like words.
    if (map.name != null && !fieldOf(cells[map.name])) {
      const filled = cells.filter((c) => clean(c));
      const known = filled.filter((c) => fieldOf(c));
      if (known.length < 2 || known.length < filled.length / 2 || known.some((c) => norm(c) === "pass")) return null;
      if (filled.some((c) => /\d|@/.test(c))) return null;
    }
    return map;
  }

  function recordFrom(get, map, fallbackRole, source) {
    const rec = { source, cols: new Set(Object.keys(map)) };
    Object.keys(LABELS).forEach((f) => (rec[f] = map[f] != null ? clean(get(map[f])) : ""));
    if (!rec.name && (map.first != null || map.last != null)) {
      rec.name = [map.first, map.last].filter((i) => i != null).map((i) => clean(get(i))).filter(Boolean).join(" ");
    }
    rec.rawRole = rec.role;
    if (!fallbackRole && map.name != null) fallbackRole = roleOf(String(get(map.name, true) || "").replace(/([a-z])([A-Z])/g, "$1 $2"));
    rec.role = map.role != null ? roleOf(rec.role) : fallbackRole || "";
    return rec;
  }

  const sectionRole = (cells) => {
    const filled = cells.map(clean).filter(Boolean);
    if (filled.length !== 1 || filled[0].length > 60 || /\d/.test(filled[0])) return "";
    return roleOf(filled[0]);
  };

  /** Turns rows of cells into records. */
  function recordsFromGrid(rows, context) {
    const out = [];
    let map = null, section = "", head = [];
    rows.forEach((row, i) => {
      if (!row.some((c) => clean(c))) return;
      const h = headerMap(row);
      if (h && (!map || (h.name != null ? fieldOf(row[h.name]) : true))) {
        map = h; head = row;
        // "Category" or "Type" holding values like "General" isn't a role column.
        if (h.role != null && /^(type|category|position)$/.test(norm(row[h.role]))) {
          const vals = rows.slice(i + 1).map((r) => clean(r[h.role])).filter(Boolean);
          if (vals.length && !vals.some(roleOf)) delete h.role;
        }
        return;
      }
      const sec = sectionRole(row);
      if (sec && (!map || map.role == null)) { section = sec; return; }
      if (!map) return;
      const rec = recordFrom((k, isHead) => (isHead ? head[k] : row[k]), map, section || context.role, `${context.label} row ${i + 1}`);
      if (Object.keys(LABELS).some((f) => f !== "role" && rec[f]) || rec.rawRole) out.push(rec);
    });
    return out;
  }

  /* ---------- Positioned text (PDF, OCR) ---------- */
  // items: { text, x0, x1, y, h }
  function toLines(items) {
    const lines = [];
    items.filter((it) => it.text.trim()).sort((a, b) => a.y - b.y).forEach((it) => {
      const line = lines[lines.length - 1];
      if (line && Math.abs(it.y - line.y) < Math.max(line.h, it.h) * 0.55) line.items.push(it);
      else lines.push({ y: it.y, h: it.h, items: [it] });
    });
    lines.forEach((l) => l.items.sort((a, b) => a.x0 - b.x0));
    return lines;
  }

  /** Splits multi-word items into words with estimated positions. */
  function words(line) {
    const out = [];
    line.items.forEach((it) => {
      const len = it.text.length || 1, per = (it.x1 - it.x0) / len;
      for (const m of it.text.matchAll(/\S+/g)) out.push({ text: m[0], x0: it.x0 + m.index * per, x1: it.x0 + (m.index + m.length) * per, h: it.h });
    });
    return out;
  }

  function headerColumns(line) {
    const w = words(line), cols = [];
    for (let i = 0; i < w.length; i++) {
      let took = 0;
      for (let n = Math.min(4, w.length - i); n >= 1; n--) {
        const part = w.slice(i, i + n);
        if (part.some((p, k) => k && p.x0 - part[k - 1].x1 > line.h * 1.5)) continue;
        const text = part.map((p) => p.text).join(" ");
        if (fieldOf(text) || /^(student|teacher)$/.test(norm(text))) { cols.push({ text, x0: part[0].x0, x1: part[n - 1].x1, known: true }); took = n; break; }
      }
      if (took) { i += took - 1; continue; }
      const prev = cols[cols.length - 1];
      if (prev && !prev.known && w[i].x0 - prev.x1 < line.h * 0.8) { prev.text += " " + w[i].text; prev.x1 = w[i].x1; }
      else cols.push({ text: w[i].text, x0: w[i].x0, x1: w[i].x1 });
    }
    const map = headerMap(cols.map((c) => c.text));
    return map ? { cols, map } : null;
  }

  function cellsFor(line, cols, leftAligned) {
    const cells = cols.map(() => "");
    // PDF text usually arrives one cell at a time; OCR arrives word by word.
    const w = [];
    line.items.forEach((it) => {
      const covered = cols.filter((c) => { const m = (c.x0 + c.x1) / 2; return m > it.x0 && m < it.x1; }).length;
      const parts = words({ items: [it] });
      if (covered > 1 || parts.length < 2) w.push(...parts);
      else w.push({ text: it.text.trim(), x0: it.x0, x1: it.x1, h: it.h, whole: true });
    });
    const gapBefore = (i) => (i ? w[i].x0 - w[i - 1].x1 : Infinity);
    const colAt = (x) => { let k = 0; cols.forEach((c, i) => { if (c.x0 <= x + line.h * 0.6) k = i; }); return k; };
    const off = (x) => Math.abs(x.x0 - cols[colAt(x.x0)].x0);
    const joined = (i) => !w[i].whole && !(w[i - 1] || {}).whole && gapBefore(i) < line.h * 0.6;
    // Left-aligned tables: each column begins at the left edge of its heading.
    if (leftAligned) {
      let k = 0;
      w.forEach((x, i) => {
        if (!joined(i) || off(x) < line.h * 0.4) k = colAt(x.x0);
        cells[k] = (cells[k] + " " + x.text).trim();
      });
      return cells;
    }
    // Otherwise group nearby words and give each group to the closest column.
    const groups = [];
    w.forEach((x, i) => {
      const g = groups[groups.length - 1];
      if (g && joined(i)) { g.text += " " + x.text; g.x1 = x.x1; }
      else groups.push({ ...x });
    });
    groups.forEach((g) => {
      let best = 0, score = Infinity;
      cols.forEach((c, i) => {
        const overlap = Math.min(g.x1, c.x1) - Math.max(g.x0, c.x0);
        const d = overlap > 0 ? -overlap : Math.min(Math.abs(g.x0 - c.x0), Math.abs((g.x0 + g.x1) / 2 - (c.x0 + c.x1) / 2));
        if (d < score) { score = d; best = i; }
      });
      cells[best] = (cells[best] + " " + g.text).trim();
    });
    return cells;
  }

  /** True when most cell starts on the page line up with the left edge of a heading. */
  function isLeftAligned(lines, cols) {
    let hit = 0, all = 0;
    lines.forEach((l) => l.items.forEach((it, i) => {
      if (i && it.x0 - l.items[i - 1].x1 < l.h * 0.6) return;
      all++;
      if (cols.some((c) => Math.abs(c.x0 - it.x0) < l.h * 0.5)) hit++;
    }));
    return all > 0 && hit / all > 0.6;
  }

  function recordsFromPages(pages, context) {
    const out = [];
    let head = null, section = "";
    const allText = [];
    pages.forEach((items, p) => {
      const lines = toLines(items);
      let prev = null, gap = 0;
      if (head) head.left = isLeftAligned(lines, head.cols);
      lines.forEach((line, i) => {
        const text = line.items.map((it) => it.text).join(" ");
        allText.push(text);
        const h = headerColumns(line);
        if (h && (!head || h.map.name == null || fieldOf(h.cols[h.map.name].text))) { head = h; head.left = isLeftAligned(lines.slice(i + 1), h.cols); prev = null; return; }
        const sec = sectionRole([text]);
        if (sec && (!head || head.map.role == null)) { section = sec; prev = null; return; }
        if (!head) return;
        if (/^\s*(page\s*)?\d+\s*(of|\/)\s*\d+\s*$|^\s*page\s+\d+/i.test(text)) return;
        const cells = cellsFor(line, head.cols, head.left);
        const filled = cells.filter((c) => clean(c)).length;
        const dy = prev ? line.y - prev.y : 0;
        // A tightly spaced line with only a fragment continues the row above.
        if (prev && filled && filled < prev.filled && dy < line.h * 1.8 && (!gap || dy < gap * 0.8)) {
          const parts = Object.keys(LABELS).filter((f) => head.map[f] != null && clean(cells[head.map[f]]));
          if (parts.length === filled && parts.every((f) => /^(name|branch|subject)$/.test(f) && prev.rec[f])) {
            parts.forEach((f) => (prev.rec[f] += " " + clean(cells[head.map[f]])));
            prev.y = line.y;
            return;
          }
        }
        const rec = recordFrom((k, isHead) => (isHead ? head.cols[k].text : cells[k]), head.map, section || context.role, `${context.label} page ${p + 1}, line ${i + 1}`);
        if (!Object.keys(LABELS).some((f) => f !== "role" && rec[f]) && !rec.rawRole) return;
        // Footers and notes rarely fill more than one column and have neither name nor role.
        if (filled === 1 && !rec.name && !rec.rawRole && !rec.roll) return;
        if (prev && dy > line.h) gap = gap ? Math.min(gap, dy) : dy;
        out.push(rec);
        prev = { y: line.y, rec, filled };
      });
    });
    return out.length ? out : recordsFromText(allText.join("\n"), context);
  }

  /* ---------- Plain text ---------- */
  function splitDelimited(text, d) {
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"' && !cell.trim()) { q = true; cell = ""; }
      else if (ch === d) { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (ch !== "\r") cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function recordsFromObjects(list, context) {
    const keys = [...new Set(list.flatMap((o) => Object.keys(o)))];
    const map = pickColumns(keys);
    if (map.name == null && map.first == null) return [];
    return list.map((o, i) => recordFrom((k, isHead) => (isHead ? keys[k] : o[keys[k]]), map, context.role, `${context.label} entry ${i + 1}`));
  }

  function recordsFromPairs(text, context) {
    const list = [];
    let cur = {};
    const flush = () => { if (Object.keys(cur).length) list.push(cur); cur = {}; };
    text.split(/\n/).forEach((line) => {
      if (!line.trim()) return flush();
      line.split(/\s*[,;|\t]\s*(?=[A-Za-z .]{2,25}\s*[:=])/).forEach((part) => {
        const m = part.match(/^\s*[-*•\d.)]*\s*([A-Za-z][A-Za-z ._/]{1,25}?)\s*[:=]\s*(.*)$/);
        const f = m && fieldOf(m[1]);
        if (!f) return;
        if (f in cur) flush();
        cur[f] = m[2];
      });
    });
    flush();
    return list.some((o) => Object.keys(o).length > 1) ? recordsFromObjects(list, context) : [];
  }

  function recordsFromText(text, context) {
    text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    const pairs = recordsFromPairs(text, context);
    const sample = text.split("\n").slice(0, 30);
    for (const d of ["\t", ",", ";", "|"]) {
      if (!sample.some((l) => l.includes(d) && headerMap(l.split(d)))) continue;
      const rows = splitDelimited(text, d).filter((r) => !r.every((c) => /^[\s:-]*$/.test(c)) || r.every((c) => !c.trim()));
      const recs = recordsFromGrid(rows, context);
      if (recs.length) return recs;
    }
    if (pairs.length) return pairs;
    // Columns aligned with spaces.
    const lines = text.split("\n");
    const items = lines.flatMap((l, y) => [...l.matchAll(/\S+(?: \S+)*/g)].map((m) => ({ text: m[0], x0: m.index, x1: m.index + m[0].length, y: y * 2, h: 1 })));
    if (!context.noLayout && lines.some((l) => /\S {2,}\S/.test(l.trim()))) return recordsFromPages([items], { ...context, noLayout: true });
    return [];
  }

  /* ---------- File readers ---------- */
  async function readWorkbook(buf, context) {
    await lib("xlsx");
    const wb = XLSX.read(buf, { type: "array" });
    return wb.SheetNames.flatMap((n) => {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: "", blankrows: true });
      return recordsFromGrid(rows, { label: n, role: roleOf(n) || context.role });
    });
  }

  function readJson(text, context) {
    const data = JSON.parse(text);
    const out = [];
    const walk = (v, role) => {
      if (Array.isArray(v)) {
        const objs = v.filter((o) => o && typeof o === "object" && !Array.isArray(o));
        if (objs.length) out.push(...recordsFromObjects(objs, { ...context, role }));
        else if (v.every(Array.isArray)) out.push(...recordsFromGrid(v, { ...context, role }));
      } else if (v && typeof v === "object") {
        if (Object.keys(v).some((k) => fieldOf(k) === "name")) out.push(...recordsFromObjects([v], { ...context, role }));
        else Object.entries(v).forEach(([k, c]) => walk(c, roleOf(k) || role));
      }
    };
    walk(data, context.role);
    return out;
  }

  function readMarkup(text, context, xml) {
    const doc = new DOMParser().parseFromString(text, xml ? "application/xml" : "text/html");
    const tables = [...doc.querySelectorAll("table")];
    if (tables.length) return tables.flatMap((t) => recordsFromGrid([...t.rows].map((r) => [...r.cells].map((c) => c.textContent)), context));
    if (xml) {
      const objs = [...doc.querySelectorAll("*")].filter((n) => [...n.children].some((c) => fieldOf(c.localName) === "name"))
        .map((n) => Object.fromEntries([...n.children].map((c) => [c.localName, c.textContent])));
      return recordsFromObjects(objs, context);
    }
    doc.querySelectorAll("script,style").forEach((n) => n.remove());
    doc.querySelectorAll("p,div,br,li").forEach((n) => n.append("\n"));
    return recordsFromText(doc.body.textContent, context);
  }

  async function readZipped(buf, context) {
    await lib("xlsx");
    const zip = XLSX.CFB.read(new Uint8Array(buf), { type: "array" });
    const entry = (p) => { const e = XLSX.CFB.find(zip, p); return e && e.content ? new TextDecoder().decode(e.content) : null; };
    const docx = entry("/word/document.xml");
    const odt = !docx && (entry("/mimetype") || "").includes("opendocument.text") ? entry("/content.xml") : null;
    if (!docx && !odt) return readWorkbook(buf, context);
    const doc = new DOMParser().parseFromString(docx || odt, "application/xml");
    const all = (n, t) => [...n.getElementsByTagNameNS("*", t)];
    const [T, R, C, P] = docx ? ["tbl", "tr", "tc", "p"] : ["table", "table-row", "table-cell", "p"];
    const text = (n) => [...n.childNodes].map((c) => {
      if (c.nodeType === 3) return docx ? "" : c.textContent;
      if (c.localName === "t") return c.textContent;
      if (c.localName === "tabs") return "";
      if (c.localName === "tab") return "\t";
      if (/^(br|line-break|s)$/.test(c.localName)) return " ";
      return text(c);
    }).join("");
    const out = [];
    let loose = [], section = "";
    const flush = () => { if (loose.length) out.push(...recordsFromText(loose.join("\n"), { ...context, role: section || context.role })); loose = []; };
    const walk = (n) => [...n.children].forEach((c) => {
      if (c.localName === T) {
        flush();
        const rows = all(c, R).map((r) => [...r.children].filter((x) => x.localName === C).map((x) => all(x, P).map(text).join(" ")));
        out.push(...recordsFromGrid(rows, { ...context, role: section || context.role }));
      } else if (c.localName === P || c.localName === "h") {
        const t = text(c);
        const sec = !/[:=,\t]/.test(t) && sectionRole([t]);
        if (sec) { flush(); section = sec; } else loose.push(t);
      } else walk(c);
    });
    walk(doc.documentElement);
    flush();
    return out;
  }

  async function enlarge(img) {
    if (!(img instanceof Blob)) return img;
    let bmp;
    try { bmp = await createImageBitmap(img); } catch (e) { throw new Error("This image format can't be read. Save it as PNG or JPG and try again."); }
    const k = Math.max(1, Math.min(2.5, 2600 / Math.max(bmp.width, bmp.height)));
    if (k === 1) return img;
    const c = document.createElement("canvas");
    c.width = bmp.width * k; c.height = bmp.height * k;
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  }

  async function ocrPages(images, progress) {
    await lib("ocr");
    progress("Reading text from the image…");
    const worker = await Tesseract.createWorker("eng");
    try {
      const pages = [];
      for (let i = 0; i < images.length; i++) {
        if (images.length > 1) progress(`Reading scanned page ${i + 1} of ${images.length}…`);
        const { data } = await worker.recognize(await enlarge(images[i]));
        const found = (data.words || []).filter((w) => !/^[|_\[\]{}]+$/.test(w.text));
        // Use one typical text height so short words like "an" don't skew the layout.
        const hs = found.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
        const h = Math.max(8, hs[Math.floor(hs.length * 0.7)] || 0);
        pages.push(found.map((w) => ({ text: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y: (w.bbox.y0 + w.bbox.y1) / 2, h })));
      }
      return pages;
    } finally { await worker.terminate(); }
  }

  async function readPdf(buf, context, progress) {
    await lib("pdf");
    pdfjsLib.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const pages = [], scans = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const { items } = await page.getTextContent();
      const list = items.filter((it) => it.str && it.str.trim()).map((it) => ({ text: it.str, x0: it.transform[4], x1: it.transform[4] + it.width, y: -it.transform[5], h: it.height || Math.abs(it.transform[3]) || 10 }));
      if (list.length) pages.push(list);
      else if (scans.length < 10) {
        const vp = page.getViewport({ scale: 2.5 });
        const c = document.createElement("canvas");
        c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
        scans.push(c);
      }
    }
    if (!pages.length && scans.length) return recordsFromPages(await ocrPages(scans, progress), context);
    return recordsFromPages(pages, context);
  }

  async function readFile(name, buf, type, progress) {
    const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || "";
    const base = name.replace(/\.[a-z0-9]+$/i, "").replace(/[_\-.]+/g, " ");
    const context = { label: name, role: base.trim().length > 1 ? roleOf(base) : "" };
    const b = new Uint8Array(buf.slice(0, 8));
    const sig = String.fromCharCode(...b);
    if (sig.startsWith("%PDF")) return readPdf(buf, context, progress);
    if (sig.startsWith("PK")) return readZipped(buf, context);
    if ((type || "").startsWith("image/") || /^(png|jpe?g|webp|bmp|gif)$/.test(ext)) return recordsFromPages(await ocrPages([new Blob([buf], { type })], progress), context);
    if (ext === "doc" || ext === "ppt" || ext === "pptx") throw new Error(`.${ext} files can't be read. Save it as .docx, .xlsx or PDF and try again.`);
    if (b[0] === 0xd0 && b[1] === 0xcf) return readWorkbook(buf, context);
    const text = new TextDecoder().decode(buf);
    if (text.slice(0, 2000).includes("\u0000")) return readWorkbook(buf, context);
    if (text.startsWith("{\\rtf")) {
      const plain = text.replace(/\\\r?\n/g, "\\par ").replace(/\r?\n/g, "")
        .replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|\*\\[a-z]+)(?:[^{}]|\{[^{}]*\})*\}/g, "")
        .replace(/\\cell\b ?/g, "\t").replace(/\\tab\b ?/g, "\t").replace(/\\(?:lastrow|row|par|line)\b ?/g, "\n")
        .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\[a-z]+-?\d* ?|[{}]/gi, "");
      return recordsFromText(plain, context);
    }
    const t = text.trim();
    if (ext === "json" || /^[\[{]/.test(t)) { try { return readJson(t, context); } catch (e) { if (ext === "json") throw new Error("This JSON file isn't valid."); } }
    if (ext === "xml" || t.startsWith("<?xml")) return /<Workbook/i.test(t.slice(0, 2000)) ? readWorkbook(buf, context) : readMarkup(t, context, true);
    if (/^html?$/.test(ext) || /<table[\s>]/i.test(t)) return readMarkup(t, context, false);
    return recordsFromText(text, context);
  }

  async function readLink(link, progress) {
    let u;
    try { u = new URL(link.trim()); } catch (e) { throw new Error("Paste a valid Google Sheets or Google Docs link."); }
    const m = u.hostname === "docs.google.com" && u.pathname.match(/^\/(spreadsheets|document)\/d\/((?:e\/)?[\w-]+)/);
    const drive = u.hostname === "drive.google.com" && (u.pathname.match(/\/d\/([\w-]+)/) || [])[1];
    if (!m && !drive) throw new Error("Paste a Google Sheets, Google Docs or Google Drive link.");
    const kind = drive ? "drive" : m[1] === "document" ? "doc" : "sheet";
    const id = drive || m[2];
    const name = kind === "doc" ? "Google Doc" : kind === "drive" ? "Google Drive file" : "Google Sheet";
    const grab = async (url) => {
      const r = await fetch(url, url.startsWith(API_BASE) ? { headers: authHeaders() } : {});
      if (!r.ok || (r.headers.get("content-type") || "").includes("text/html")) throw new Error("unavailable");
      return r.arrayBuffer();
    };
    const tries = [];
    if (kind === "sheet") {
      tries.push(id.startsWith("e/") ? `https://docs.google.com/spreadsheets/d/${id}/pub?output=xlsx` : `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`);
    }
    tries.push(SYNC_API.replace(/demo-sync$/, "google-import") + `?kind=${kind}&id=${encodeURIComponent(id)}`);
    if (kind === "sheet" && !id.startsWith("e/")) {
      const gid = (link.match(/gid=(\d+)/) || [])[1];
      tries.push(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=1${gid ? "&gid=" + gid : ""}`);
    }
    for (const url of tries) {
      let buf;
      try { buf = await grab(url); } catch (e) { continue; }
      return readFile(name, buf, "", progress);
    }
    throw new Error("Couldn't open that link. Set sharing to \"Anyone with the link can view\", or download the file and upload it here.");
  }

  /* ---------- Validation ---------- */
  const fieldsFor = (role) => ["name", "email", "password", ...(role === "student" ? ["roll", "branch"] : ["subject"])];

  function directory() {
    const users = readDB().users;
    return {
      names: new Set(users.map((u) => u.email.toLowerCase())),
      rolls: new Set(users.filter((u) => u.role === "student" && u.roll).map((u) => u.roll.toLowerCase())),
    };
  }
  const remember = (dir, r) => { dir.names.add(r.email.toLowerCase()); if (r.role === "student" && r.roll) dir.rolls.add(r.roll.toLowerCase()); };

  function problems(rec, dir) {
    const out = {};
    fieldsFor(rec.role).forEach((f) => { if (!rec[f]) out[f] = `${LABELS[f]} is missing`; });
    if (rec.email && dir.names.has(rec.email.toLowerCase())) out.email = "This username is already taken";
    if (rec.role === "student" && rec.roll && dir.rolls.has(rec.roll.toLowerCase())) out.roll = "This roll number is already used";
    return out;
  }

  function makeUsername(rec, dir) {
    const base = (rec.role === "student" && rec.roll ? rec.roll : rec.name).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "") || rec.role;
    let u = base, n = 1;
    while (dir.names.has(u)) u = base + ++n;
    return u;
  }

  function sortRecords(records) {
    const dir = directory();
    const res = { ready: [], pending: [], rejected: [], generated: 0, defaulted: 0 };
    records.forEach((r) => {
      if (!r.name || !r.role) {
        res.rejected.push({ ...r, why: !r.name && !r.role ? "Name and role missing" : !r.name ? "Name missing" : r.rawRole ? `Unknown role "${r.rawRole}"` : "Role missing" });
        return;
      }
      if (!r.cols.has("password")) { r.password = "pass"; res.defaulted++; }
      if (!r.cols.has("email")) { r.email = makeUsername(r, dir); r.auto = true; res.generated++; }
      if (Object.keys(problems(r, dir)).length) {
        if (r.auto) dir.names.add(r.email);
        res.pending.push(r);
      } else { remember(dir, r); res.ready.push(r); }
    });
    return res;
  }

  /* ---------- UI ---------- */
  const esc = FX.esc;
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  function who(list) {
    const s = list.filter((r) => r.role === "student").length, t = list.length - s;
    return [s && plural(s, "student"), t && plural(t, "teacher")].filter(Boolean).join(" and ") || "0 users";
  }
  const entries = (n) => `${n} ${n === 1 ? "entry" : "entries"}`;

  function summary(title, lines, rejected, actions) {
    return new Promise((resolve) => {
      const details = rejected.length ? `<details class="imp-details"><summary>See skipped entries</summary><ul>${rejected.map((r) => `<li><b>${esc(r.name || r.roll || r.email || "Unnamed")}</b> — ${esc(r.why)} <small>${esc(r.source)}</small></li>`).join("")}</ul></details>` : "";
      const m = FX.modal(`<div class="modal-card imp-card"><h2>${esc(title)}</h2><ul class="imp-sum">${lines.filter(Boolean).map(([k, t]) => `<li class="${k}">${FX.icon(k === "ok" ? "checkc" : k === "warn" ? "alert" : k === "bad" ? "x" : "info")}<span>${esc(t)}</span></li>`).join("")}</ul>${details}<div class="modal-actions">${actions.map(([id, label, sec]) => `<button type="button" data-a="${id}" class="${sec ? "secondary" : ""}">${esc(label)}</button>`).join("")}</div></div>`, { onClose: resolve, sticky: actions.length > 1 });
      m.card.querySelectorAll("[data-a]").forEach((b) => (b.onclick = () => m.close(b.dataset.a)));
      m.card.querySelector(".modal-actions button:last-child").focus();
    });
  }

  /** Prefilled create-user form. Resolves to "added", "skip" or "stop". */
  function editOne(rec, i, total) {
    return new Promise((resolve) => {
      const first = problems(rec, directory());
      const m = FX.modal(`<form class="modal-card imp-card imp-form" novalidate>
        <p class="eyebrow">Entry ${i + 1} of ${total} · ${esc(rec.source)}</p>
        <div class="meter"><i style="--w:${(i / total) * 100}%"></i></div>
        <h2>Create user</h2>
        <p class="notice">We filled in what was in your file. Complete the highlighted details.</p>
        <div class="imp-grid">
          ${fieldsFor(rec.role).map((f) => `<label class="${f === "subject" ? "wide" : ""}">${LABELS[f]}<input name="${f}" autocomplete="off" value="${esc(rec[f])}"><small></small></label>${f === "name" ? `<label>Role<input value="${rec.role === "student" ? "Student" : "Teacher"}" disabled></label>` : ""}`).join("")}
        </div>
        <div class="modal-actions"><button type="button" class="secondary" data-skip>Skip</button><button type="submit">Create user</button></div>
        ${total - i > 1 ? `<button type="button" class="link btn-sm" data-stop>Skip all ${total - i} remaining</button>` : ""}
      </form>`, { onClose: (v) => resolve(v || "stop"), sticky: true });
      const form = m.card;
      const inputs = [...form.querySelectorAll("input[name]")];
      const read = () => Object.fromEntries(inputs.map((x) => [x.name, x.value.trim()]));
      const show = (errs) => inputs.forEach((x) => {
        x.closest("label").classList.toggle("bad", !!errs[x.name]);
        x.nextElementSibling.textContent = errs[x.name] || "";
      });
      show(first);
      inputs.forEach((x) => x.addEventListener("input", () => {
        if (x.value.trim()) { x.closest("label").classList.remove("bad"); x.nextElementSibling.textContent = ""; }
      }));
      const submitBtn = form.querySelector('[type="submit"]');
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (submitBtn.disabled) return;
        const data = { ...rec, ...read() };
        const errs = problems(data, directory());
        if (Object.keys(errs).length) { show(errs); form.elements.namedItem(Object.keys(errs)[0]).focus(); return; }
        submitBtn.disabled = true;
        try {
          await createUser(data);
          m.close("added");
        } catch (err) {
          submitBtn.disabled = false;
          show({ email: err.message });
        }
      };
      form.querySelector("[data-skip]").onclick = () => m.close("skip");
      const stop = form.querySelector("[data-stop]");
      if (stop) stop.onclick = () => m.close("stop");
      (form.elements.namedItem(Object.keys(first)[0]) || inputs[0]).focus();
    });
  }

  function mount(host, onChange) {
    host.innerHTML = `
      <h3>${FX.icon("users")}Add many users from a file</h3>
      <p class="notice">Upload a list and Attendify creates the accounts for you. Each row needs a <b>name</b> and a <b>role</b> (student or teacher). If other details are missing, you can fill them in one by one.</p>
      <label class="imp-drop" tabindex="0" role="button">
        <input type="file" hidden>
        <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 21h16"/></svg>
        <strong>Drop a file here or click to choose</strong>
        <span>Excel, CSV, PDF, Word, Google Sheets export, JSON, text or an image</span>
      </label>
      <form class="imp-link"><input type="url" placeholder="Or paste a shared Google Sheets link" aria-label="Google Sheets link"><button type="submit" class="secondary">Import</button></form>
      <div class="imp-foot"><span id="impStatus" role="status"></span><button type="button" class="link btn-sm" data-template>${FX.icon("download")}Download sample file</button></div>`;
    const drop = host.querySelector(".imp-drop"), file = drop.querySelector("input"), status = host.querySelector("#impStatus"), linkForm = host.querySelector("form");
    let busy = false;
    const say = (t, err) => { status.textContent = t; status.classList.toggle("err", !!err); };

    async function run(read) {
      if (busy) return;
      busy = true;
      host.classList.add("busy");
      say("Reading your file…");
      try {
        const records = await read((t) => say(t));
        if (!records.length) throw new Error("No users found. Make sure the file has column headings like Name, Role, Roll No and Branch.");
        const res = sortRecords(records);
        if (res.ready.length) say(`Creating ${plural(res.ready.length, "account")}…`);
        await createUsersBulk(res.ready);
        onChange();
        say("");
        const n = res.rejected.length;
        const missing = res.rejected.every((r) => r.why === "Name missing") ? "name" : res.rejected.every((r) => r.name) ? "role" : "name or role";
        const rejectedLine = n && ["bad", `${entries(n)} skipped: ${missing} not provided`];
        const hint = n === records.length && records.every((r) => !r.cols.has("role")) && ["info", 'Add a "Role" column with Student or Teacher for each person.'];
        const dup = res.pending.some((r) => Object.values(problems(r, directory())).some((t) => t.includes("already")));
        const extra = [
          hint,
          res.generated && ["info", "No username column found, so usernames were created automatically."],
          res.defaulted && ["info", 'No password column found, so the password is "pass".'],
        ];
        const added = [...res.ready], left = [];
        if (res.pending.length) {
          const go = await summary("File imported", [
            ["ok", `${who(res.ready)} added successfully`],
            ["warn", `${who(res.pending)} ${res.pending.length === 1 ? "has" : "have"} ${dup ? "missing or duplicate" : "missing"} details to enter manually`],
            rejectedLine, ...extra,
          ], res.rejected, [["later", "Skip these", true], ["go", "Enter details"]]);
          let stopped = go !== "go";
          for (let i = 0; i < res.pending.length; i++) {
            const r = stopped ? "stop" : await editOne(res.pending[i], i, res.pending.length);
            if (r === "stop") stopped = true;
            (r === "added" ? added : left).push(res.pending[i]);
          }
          onChange();
        }
        const final = `${who(added)} added successfully`;
        say(final + ".");
        await summary("Import complete", [
          ["ok", final],
          left.length && ["warn", `${who(left)} not added because details weren't provided`],
          rejectedLine,
          ...(res.pending.length ? [] : extra),
        ], res.rejected, [["done", "Done"]]);
      } catch (e) {
        say(e.message || "Couldn't read that file.", true);
      } finally {
        busy = false;
        host.classList.remove("busy");
        file.value = "";
      }
    }
    const take = (f) => {
      if (!f) return;
      if (f.size > 20e6) return say("That file is larger than 20 MB.", true);
      run(async (p) => readFile(f.name, await f.arrayBuffer(), f.type, p));
    };
    file.onchange = () => take(file.files[0]);
    drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } };
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
    drop.ondragleave = () => drop.classList.remove("over");
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); take(e.dataTransfer.files[0]); };
    linkForm.onsubmit = (e) => { e.preventDefault(); const v = linkForm.querySelector("input").value; run((p) => readLink(v, p)); };
    host.querySelector("[data-template]").onclick = () => downloadCSV("attendify-users-sample.csv", [
      ["Name", "Role", "Username", "Password", "Roll No", "Branch", "Subject"],
      ["Asha Verma", "Student", "asha.verma", "pass", "2026CS101", "CSE", ""],
      ["Rohan Das", "Teacher", "rohan.das", "pass", "", "", "Mathematics"],
    ]);
  }

  window.UserImport = { mount };
})();
