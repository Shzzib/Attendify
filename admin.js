/* Attendify admin hub UI */
(function () {
  const el = (id) => document.getElementById(id);
  let newClassGeo = { lat: null, lng: null };
  let wizGeo = { lat: null, lng: null };
  let dragTeacherId = null;
  let drawerContext = null;
  let cellPopoverCtx = null;

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/"/g, "&quot;");
  }

  function teachersOptionsHtml(includeEmpty) {
    const teachers = getUsersByRole("teacher");
    const opts = teachers.map(
      (t) => `<option value="${t.id}">${escapeHtml(t.name)} (${escapeHtml(t.email)})</option>`
    );
    return (includeEmpty ? '<option value="">—</option>' : "") + opts.join("");
  }

  function setActiveTab(tabId) {
    document.querySelectorAll(".admin-tabs button").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.tab === tabId);
    });
    document.querySelectorAll(".admin-tab-panel").forEach((p) => {
      p.classList.toggle("hidden", p.id !== `panel-${tabId}`);
    });
  }

  function setPeopleSegment(seg) {
    document.querySelectorAll(".admin-subnav button").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.people === seg);
    });
    el("people-teachers").classList.toggle("hidden", seg !== "teachers");
    el("people-students").classList.toggle("hidden", seg !== "students");
    el("people-add").classList.toggle("hidden", seg !== "add");
  }

  function openDrawer(title, subtitle, html) {
    el("drawerTitle").textContent = title;
    el("drawerSubtitle").textContent = subtitle || "";
    el("drawerBody").innerHTML = html;
    el("drawerBackdrop").classList.add("is-open");
    el("adminDrawer").classList.add("is-open");
    el("drawerBackdrop").setAttribute("aria-hidden", "false");
    el("adminDrawer").setAttribute("aria-hidden", "false");
  }

  function closeDrawer() {
    el("drawerBackdrop").classList.remove("is-open");
    el("adminDrawer").classList.remove("is-open");
    el("drawerBackdrop").setAttribute("aria-hidden", "true");
    el("adminDrawer").setAttribute("aria-hidden", "true");
    drawerContext = null;
    hideCellPopover();
    if (location.hash.startsWith("#class=")) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }

  function hideCellPopover() {
    cellPopoverCtx = null;
    const pop = el("cellPopover");
    pop.classList.add("hidden");
    pop.innerHTML = "";
    pop.style.visibility = "";
    pop.style.top = "";
    pop.style.left = "";
    pop.style.maxHeight = "";
  }

  /** Keep assign popover fully on-screen (flip above cell if needed). */
  function positionCellPopover(pop, anchorRect) {
    const margin = 8;
    pop.classList.remove("hidden");
    pop.style.visibility = "hidden";
    pop.style.left = "0px";
    pop.style.top = "0px";
    pop.style.maxHeight = `${Math.max(120, window.innerHeight - margin * 2)}px`;

    const popW = pop.offsetWidth;
    const popH = pop.offsetHeight;

    let top = anchorRect.bottom + margin;
    if (top + popH > window.innerHeight - margin) {
      const above = anchorRect.top - popH - margin;
      top = above >= margin ? above : window.innerHeight - popH - margin;
    }
    top = Math.max(margin, Math.min(top, window.innerHeight - popH - margin));

    let left = anchorRect.left;
    if (left + popW > window.innerWidth - margin) {
      left = window.innerWidth - popW - margin;
    }
    left = Math.max(margin, left);

    pop.style.top = `${Math.round(top)}px`;
    pop.style.left = `${Math.round(left)}px`;
    pop.style.visibility = "visible";
  }

  function statCardsHtml(items) {
    return `<div class="stat-cards">${items
      .map(
        (x) =>
          `<div class="stat-card"><strong>${escapeHtml(x.value)}</strong><span>${escapeHtml(x.label)}</span></div>`
      )
      .join("")}</div>`;
  }

  function teacherPaletteHtml() {
    const teachers = getUsersByRole("teacher");
    if (!teachers.length) return '<p class="notice">Add teachers under People → Add user.</p>';
    return `<div class="teacher-palette" id="teacherPalette">${teachers
      .map(
        (t) =>
          `<div class="teacher-chip" draggable="true" data-teacher-id="${t.id}"><strong>${escapeHtml(t.name)}</strong><span>${escapeHtml(t.subject || "Teacher")}</span></div>`
      )
      .join("")}</div><p class="notice">Drag a teacher onto a period cell, or click a cell to assign teacher, subject, and period times (for demos).</p>`;
  }

  function renderEditableTimetable(classId, container) {
    const dayHeaders = TIMETABLE_DAYS.map((d) => DAY_SHORT[d]);
    let rows = "";
    SCHOOL_PERIODS.forEach((period) => {
      let cells = `<td class="period-label">P${period.index}<br>${period.start}–${period.end}</td>`;
      TIMETABLE_DAYS.forEach((day) => {
        const slot = findSlotForTimetableCell(classId, day, period.index);
        const filled = !!slot;
        const t = slot ? getUserById(slot.teacherId) : null;
        const subj = slot ? slotDisplaySubject(slot) : "";
        const ns = slot ? normalizeSlot(slot) : null;
        const timeLine =
          filled && ns && ns.startTime && ns.endTime
            ? `<span class="timetable-cell-time">${escapeHtml(ns.startTime)}–${escapeHtml(ns.endTime)}</span>`
            : "";
        const inner = filled
          ? `<div class="timetable-cell-inner"><strong>${escapeHtml(t ? t.name : "—")}</strong><em>${escapeHtml(subj)}</em>${timeLine}</div>`
          : `<span class="muted" style="color:var(--muted);font-size:11px;">+ assign</span>`;
        cells += `<td class="timetable-cell${filled ? " timetable-cell--filled" : ""}" data-class-id="${classId}" data-day="${day}" data-period="${period.index}" tabindex="0">${inner}</td>`;
      });
      rows += `<tr>${cells}</tr>`;
    });
    container.innerHTML = `<div class="timetable-scroll"><table class="timetable-grid"><thead><tr><th></th>${dayHeaders
      .map((h) => `<th>${h}</th>`)
      .join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
    wireTeacherPalette();
    wireTimetableCells(container, classId, true);
  }

  function renderReadonlyTimetableForTeacher(teacherId, container) {
    const slots = getSlotsByTeacher(teacherId);
    renderReadonlyTimetableFromSlots(slots, container, (slot) => {
      const c = getClassById(slot.classId);
      return { title: c ? c.name : "Class", sub: slotDisplaySubject(slot) };
    });
  }

  function renderReadonlyTimetableForStudent(studentId, container) {
    const slots = getSlotsByStudent(studentId);
    renderReadonlyTimetableFromSlots(slots, container, (slot) => {
      const t = getUserById(slot.teacherId);
      return { title: t ? t.name : "Teacher", sub: slotDisplaySubject(slot) };
    });
  }

  function renderReadonlyTimetableFromSlots(slots, container, labelFn) {
    const dayHeaders = TIMETABLE_DAYS.map((d) => DAY_SHORT[d]);
    let rows = "";
    SCHOOL_PERIODS.forEach((period) => {
      let cells = `<td class="period-label">P${period.index}<br>${period.start}–${period.end}</td>`;
      TIMETABLE_DAYS.forEach((day) => {
        let inner = "";
        const slot = slots.find((s) => {
          const ns = normalizeSlot(s);
          if (ns.dayOfWeek !== day) return false;
          if (ns.startTime === period.start) return true;
          const sm = parseTimeToMinutes(ns.startTime);
          const ps = parseTimeToMinutes(period.start);
          const pe = parseTimeToMinutes(period.end);
          return sm != null && ps != null && pe != null && sm >= ps && sm < pe;
        });
        if (slot) {
          const lab = labelFn(slot);
          inner = `<div class="timetable-cell-inner"><strong>${escapeHtml(lab.title)}</strong><em>${escapeHtml(lab.sub)}</em></div>`;
        }
        cells += `<td class="timetable-cell timetable-cell--readonly${slot ? " timetable-cell--filled" : ""}">${inner}</td>`;
      });
      rows += `<tr>${cells}</tr>`;
    });
    container.innerHTML = `<div class="timetable-scroll"><table class="timetable-grid"><thead><tr><th></th>${dayHeaders
      .map((h) => `<th>${h}</th>`)
      .join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function wireTeacherPalette() {
    document.querySelectorAll(".teacher-chip").forEach((chip) => {
      chip.addEventListener("dragstart", (e) => {
        dragTeacherId = chip.dataset.teacherId;
        e.dataTransfer.setData("text/plain", dragTeacherId);
        e.dataTransfer.effectAllowed = "copy";
      });
      chip.addEventListener("dragend", () => {
        dragTeacherId = null;
      });
    });
  }

  function assignCell(classId, day, period, teacherId, subject, timeOverrides) {
    try {
      assignSlotAtPeriod(classId, day, period, teacherId, subject, timeOverrides);
      refreshAll();
      if (drawerContext && drawerContext.type === "class" && drawerContext.id === classId) {
        openClassDetail(classId);
      }
    } catch (err) {
      alert(err.message || String(err));
    }
  }

  function showCellPopover(target, classId, day, period) {
    const slot = findSlotForTimetableCell(classId, day, period);
    const teachers = getUsersByRole("teacher");
    const rect = target.getBoundingClientRect();
    const pop = el("cellPopover");
    const dayName = DAY_SHORT[day];
    const periodMeta = getPeriodByIndex(period);
    const ns = slot ? normalizeSlot(slot) : null;
    const startDefault = ns?.startTime || periodMeta?.start || "09:00";
    const endDefault = ns?.endTime || periodMeta?.end || "09:45";
    const periodHint = periodMeta
      ? `Times apply to this class only. Default for P${periodMeta.index}: ${periodMeta.start}–${periodMeta.end}`
      : "Set start/end for this class slot.";
    pop.innerHTML = `
      <strong>${dayName} · Period ${period}</strong>
      <p class="notice cell-popover-period">${escapeHtml(periodHint)}</p>
      <div class="cell-popover-time-row">
        <label>Start<input id="popStart" type="time" value="${escapeHtml(startDefault)}"></label>
        <label>End<input id="popEnd" type="time" value="${escapeHtml(endDefault)}"></label>
      </div>
      <button type="button" id="popResetTimes" class="secondary cell-popover-reset">Reset to period default</button>
      <label>Teacher<select id="popTeacher">${teachers
        .map(
          (t) =>
            `<option value="${t.id}"${slot && slot.teacherId === t.id ? " selected" : ""}>${escapeHtml(t.name)}</option>`
        )
        .join("")}</select></label>
      <label>Subject (optional)<input id="popSubject" type="text" placeholder="Defaults to teacher subject" value="${slot ? escapeHtml(slot.subject || "") : ""}"></label>
      <div class="cell-popover-actions">
        <button type="button" id="popSave">Save</button>
        <button type="button" id="popClear" class="secondary">Clear</button>
        <button type="button" id="popCancel" class="secondary">Cancel</button>
      </div>`;
    positionCellPopover(pop, rect);
    cellPopoverCtx = { classId, day, period, periodMeta };
    if (periodMeta) {
      el("popResetTimes").onclick = () => {
        el("popStart").value = periodMeta.start;
        el("popEnd").value = periodMeta.end;
      };
    } else {
      el("popResetTimes").classList.add("hidden");
    }
    el("popSave").onclick = () => {
      const tid = el("popTeacher").value;
      const subj = el("popSubject").value.trim();
      const startTime = el("popStart").value;
      const endTime = el("popEnd").value;
      if (!tid) return;
      if (!startTime || !endTime) {
        alert("Start and end times are required");
        return;
      }
      assignCell(classId, day, period, tid, subj || undefined, { startTime, endTime });
      hideCellPopover();
    };
    el("popClear").onclick = () => {
      try {
        clearSlotAtPeriod(classId, day, period);
        refreshAll();
        if (drawerContext && drawerContext.type === "class") openClassDetail(classId);
      } catch (err) {
        alert(err.message);
      }
      hideCellPopover();
    };
    el("popCancel").onclick = hideCellPopover;
  }

  function wireTimetableCells(container, classId, editable) {
    if (!editable) return;
    container.querySelectorAll(".timetable-cell[data-period]").forEach((cell) => {
      cell.addEventListener("dragover", (e) => {
        e.preventDefault();
        cell.classList.add("is-drop-target");
      });
      cell.addEventListener("dragleave", () => cell.classList.remove("is-drop-target"));
      cell.addEventListener("drop", (e) => {
        e.preventDefault();
        cell.classList.remove("is-drop-target");
        const tid = e.dataTransfer.getData("text/plain") || dragTeacherId;
        if (!tid) return;
        assignCell(
          cell.dataset.classId,
          Number(cell.dataset.day),
          Number(cell.dataset.period),
          tid
        );
      });
      cell.addEventListener("click", (e) => {
        e.stopPropagation();
        showCellPopover(
          cell,
          cell.dataset.classId,
          Number(cell.dataset.day),
          Number(cell.dataset.period)
        );
      });
    });
  }

  function openClassDetail(classId) {
    drawerContext = { type: "class", id: classId };
    const c = getClassById(classId);
    if (!c) return;
    const owner = c.ownerTeacherId ? getUserById(c.ownerTeacherId) : null;
    const roster = getClassRoster(classId);
    const slotCount = getSlotsByClass(classId).length;
    const allStudents = getUsersByRole("student");
    const rosterIds = new Set(roster.map((s) => s.id));
    const addOptions = allStudents
      .filter((s) => !rosterIds.has(s.id))
      .map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.email)})</option>`)
      .join("");

    const rosterRows = roster
      .map(
        (s) =>
          `<tr><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.roll || "")}</td><td>${escapeHtml(s.email)}</td><td><button type="button" class="secondary btn-roster-remove" data-student-id="${s.id}">Remove</button></td></tr>`
      )
      .join("");

    const html = `
      ${statCardsHtml([
        { label: "Students", value: roster.length },
        { label: "Periods / week", value: slotCount },
        { label: "Geofence", value: c.geoLat != null ? `${Math.round(c.geoRadiusMeters || 150)}m` : "Not set" },
      ])}
      <h3>Geofence</h3>
      <p class="notice" id="detailGeoStatus">Location: ${c.geoLat != null ? `${c.geoLat.toFixed(5)}, ${c.geoLng.toFixed(5)}` : "not set"}</p>
      <button type="button" class="secondary" id="detailUseLoc">Use my location</button>
      <h3 style="margin-top:var(--space-5);">Students</h3>
      <div class="row">
        <div class="col grow"><label>Add students</label><select id="rosterAddSelect" multiple size="4">${addOptions}</select></div>
        <div class="col" style="align-self:flex-end;"><button type="button" id="rosterAddBtn">Add selected</button></div>
      </div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Name</th><th>Roll</th><th>Username</th><th></th></tr></thead><tbody>${rosterRows || '<tr><td colspan="4" class="notice">No students yet.</td></tr>'}</tbody></table></div>
      <h3 style="margin-top:var(--space-5);">Weekly timetable</h3>
      ${teacherPaletteHtml()}
      <div id="classTimetableHost"></div>`;

    openDrawer(c.name, owner ? `Homeroom: ${owner.name}` : "No homeroom teacher set", html);
    location.hash = `class=${classId}`;

    const host = el("classTimetableHost");
    renderEditableTimetable(classId, host);

    el("detailUseLoc").addEventListener("click", () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          updateClassGeo(classId, {
            geoLat: pos.coords.latitude,
            geoLng: pos.coords.longitude,
            geoRadiusMeters: c.geoRadiusMeters || 150,
          });
          openClassDetail(classId);
          refreshAll();
        },
        () => alert("Location denied.")
      );
    });

    el("rosterAddBtn").addEventListener("click", () => {
      const sel = el("rosterAddSelect");
      const ids = Array.from(sel.selectedOptions).map((o) => o.value);
      ids.forEach((sid) => enrollStudentInClass(classId, sid));
      openClassDetail(classId);
      refreshAll();
    });

    document.querySelectorAll(".btn-roster-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!confirm("Remove this student from the class and all its periods?")) return;
        unenrollStudentFromClass(classId, btn.dataset.studentId);
        openClassDetail(classId);
        refreshAll();
      });
    });
  }

  function openTeacherDetail(teacherId) {
    drawerContext = { type: "teacher", id: teacherId };
    const t = getUserById(teacherId);
    if (!t) return;
    const dash = getTeacherDashboard(teacherId);
    const sessionRows = dash.recentSessions
      .map((sess) => {
        const slot = getDB().slots.find((s) => s.id === sess.slotId);
        const cls = slot ? getClassById(slot.classId) : null;
        const attn = getDB().attendance.filter((a) => a.sessionId === sess.id);
        const present = attn.filter((a) => isPresentStatus(a.status)).length;
        const absent = attn.filter((a) => isAbsentStatus(a.status)).length;
        return `<tr><td>${escapeHtml(sess.date)}</td><td>${escapeHtml(cls ? cls.name : "")}</td><td>${escapeHtml(slot ? slot.label : "")}</td><td>${present} present</td><td>${absent} absent</td></tr>`;
      })
      .join("");

    const html = `
      ${statCardsHtml([
        { label: "Classes", value: dash.classCount },
        { label: "Periods", value: dash.slotCount },
        { label: "Students", value: dash.studentCount },
        { label: "Sessions submitted", value: dash.sessionsSubmitted },
        { label: "This month", value: dash.sessionsThisMonth },
        {
          label: "Attendance rate",
          value: dash.attendanceRate != null ? `${dash.attendanceRate}%` : "—",
        },
      ])}
      <h3>Weekly timetable</h3>
      <div id="teacherTimetableHost"></div>
      <h3 style="margin-top:var(--space-5);">Recent sessions</h3>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Class</th><th>Period</th><th>Present</th><th>Absent</th></tr></thead><tbody>${sessionRows || '<tr><td colspan="5">No submitted sessions yet.</td></tr>'}</tbody></table></div>`;

    openDrawer(t.name, `${t.email} · ${t.subject || "Teacher"}`, html);
    renderReadonlyTimetableForTeacher(teacherId, el("teacherTimetableHost"));
  }

  function openStudentDetail(studentId) {
    drawerContext = { type: "student", id: studentId };
    const s = getUserById(studentId);
    if (!s) return;
    const dash = getStudentDashboard(studentId);
    const recent = dash.recentAttendance
      .map((a) => {
        const cls = getClassById(a.classId);
        return `<tr><td>${escapeHtml(a.date)}</td><td>${escapeHtml(cls ? cls.name : "")}</td><td>${reportStatusBadge(a)}</td><td>${a.verifiedBy || ""}</td></tr>`;
      })
      .join("");

    const html = `
      ${statCardsHtml([
        { label: "Classes", value: dash.classCount },
        { label: "Periods", value: dash.slotCount },
        {
          label: "Attendance",
          value: dash.attendanceRate != null ? `${dash.attendanceRate}%` : "—",
        },
        { label: "Marked", value: dash.attendanceMarked },
        { label: "Present", value: dash.attendancePresent },
      ])}
      <p class="notice">Face: ${s.faceDescriptor && s.faceDescriptor.length ? "Enrolled" : "Pending (first login)"}</p>
      <h3>Weekly timetable</h3>
      <div id="studentTimetableHost"></div>
      <h3 style="margin-top:var(--space-5);">Recent attendance</h3>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Class</th><th>Status</th><th>Verified</th></tr></thead><tbody>${recent || '<tr><td colspan="4">No records yet.</td></tr>'}</tbody></table></div>`;

    openDrawer(s.name, `${s.roll || ""} · ${s.branch || ""} · ${s.email}`, html);
    renderReadonlyTimetableForStudent(studentId, el("studentTimetableHost"));
  }

  function reportStatusBadge(rec) {
    if (!rec) return '<span class="badge badge-absent">Absent</span>';
    if (isPresentStatus(rec.status))
      return `<span class="badge badge-present">${attendanceLabel(rec.status)}</span>`;
    if (rec.status === "pending_review")
      return '<span class="badge badge-pending">Pending</span>';
    return `<span class="badge badge-absent">${attendanceLabel(rec.status)}</span>`;
  }

  function renderClassesList() {
    const q = (el("classSearch").value || "").trim().toLowerCase();
    const rows = getDB()
      .classes.filter((c) => !q || c.name.toLowerCase().includes(q))
      .map((c) => {
        const owner = c.ownerTeacherId ? getUserById(c.ownerTeacherId) : null;
        const slots = getSlotsByClass(c.id).length;
        const roster = getClassRosterIds(c.id).length;
        return `<tr class="row-clickable" data-class-id="${c.id}"><td>${escapeHtml(c.name)}</td><td>${escapeHtml(owner ? owner.name : "—")}</td><td>${slots}</td><td>${roster}</td><td>${c.geoLat != null ? `${Math.round(c.geoRadiusMeters || 150)}m` : "—"}</td><td><button type="button" class="secondary btn-view-class" data-class-id="${c.id}">View</button></td></tr>`;
      })
      .join("");
    const tbody = document.querySelector("#classesListTable tbody");
    tbody.innerHTML = rows || '<tr><td colspan="6">No classes yet.</td></tr>';
    tbody.querySelectorAll(".btn-view-class, tr.row-clickable").forEach((node) => {
      const tr = node.closest("tr");
      const open = () => openClassDetail(tr.dataset.classId);
      if (node.classList.contains("btn-view-class")) {
        node.addEventListener("click", (e) => {
          e.stopPropagation();
          openClassDetail(node.dataset.classId);
        });
      } else {
        tr.addEventListener("click", (e) => {
          if (e.target.closest("button")) return;
          open();
        });
      }
    });
  }

  function refreshOptions() {
    el("newClassTeacher").innerHTML = teachersOptionsHtml(true);
    el("wizTeacher").innerHTML = teachersOptionsHtml(false);
    el("wizStudents").innerHTML = getUsersByRole("student")
      .map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.email)})</option>`)
      .join("");
    el("reportSlot").innerHTML = getDB()
      .slots.map((s) => {
        const c = getClassById(s.classId);
        const t = getUserById(s.teacherId);
        return `<option value="${s.id}">${escapeHtml(c ? c.name : "")} • ${escapeHtml(s.label)} • ${escapeHtml(t ? t.name : "")}</option>`;
      })
      .join("");

    const teachers = getUsersByRole("teacher");
    document.querySelector("#teachersTable tbody").innerHTML = teachers
      .map((t) => {
        const dash = getTeacherDashboard(t.id);
        return `<tr class="row-clickable" data-teacher-id="${t.id}"><td>${escapeHtml(t.name)}</td><td>${escapeHtml(t.email)}</td><td>${escapeHtml(t.subject || "")}</td><td>${dash.classCount}</td><td>${dash.studentCount}</td></tr>`;
      })
      .join("");

    document.querySelector("#studentsTable tbody").innerHTML = getUsersByRole("student")
      .map((s) => {
        const dash = getStudentDashboard(s.id);
        const rate = dash.attendanceRate != null ? `${dash.attendanceRate}%` : "—";
        return `<tr class="row-clickable" data-student-id="${s.id}"><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.email)}</td><td>${escapeHtml(s.roll || "")}</td><td>${s.faceDescriptor && s.faceDescriptor.length ? "Yes" : "Pending"}</td><td>${rate}</td></tr>`;
      })
      .join("");

    document.querySelector("#teachersTable tbody").querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => openTeacherDetail(tr.dataset.teacherId));
    });
    document.querySelector("#studentsTable tbody").querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => openStudentDetail(tr.dataset.studentId));
    });

    renderClassesList();
  }

  function refreshAll() {
    refreshOptions();
  }

  function parseHash() {
    const h = location.hash.replace(/^#/, "");
    const m = h.match(/^class=(.+)$/);
    if (m) openClassDetail(m[1]);
  }

  document.querySelectorAll(".admin-tabs button").forEach((btn) => {
    btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
  });
  document.querySelectorAll(".admin-subnav button").forEach((btn) => {
    btn.addEventListener("click", () => setPeopleSegment(btn.dataset.people));
  });

  el("drawerClose").addEventListener("click", closeDrawer);
  el("drawerBackdrop").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideCellPopover();
      closeDrawer();
    }
  });
  document.addEventListener("click", (e) => {
    const pop = el("cellPopover");
    if (!pop.classList.contains("hidden") && !pop.contains(e.target)) {
      const cell = e.target.closest(".timetable-cell[data-period]");
      if (!cell) hideCellPopover();
    }
  });

  el("classSearch").addEventListener("input", renderClassesList);
  el("refreshClassesBtn").addEventListener("click", refreshAll);

  el("newClassUseLoc").addEventListener("click", () => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        newClassGeo.lat = pos.coords.latitude;
        newClassGeo.lng = pos.coords.longitude;
        el("newClassGeoStatus").textContent = `Geofence: ${newClassGeo.lat.toFixed(5)}, ${newClassGeo.lng.toFixed(5)}`;
      },
      () => {
        el("newClassGeoStatus").textContent = "Location denied.";
      }
    );
  });

  el("newClassBtn").addEventListener("click", () => {
    const name = el("newClassName").value.trim();
    if (!name) {
      el("newClassMsg").textContent = "Enter a class name.";
      return;
    }
    const ownerId = el("newClassTeacher").value || null;
    try {
      const c = createClass(name, {
        geoLat: newClassGeo.lat,
        geoLng: newClassGeo.lng,
        geoRadiusMeters: parseInt(el("newClassRadius").value, 10) || 150,
        ownerTeacherId: ownerId,
      });
      el("newClassMsg").textContent = `Created "${c.name}". Open it to build the timetable.`;
      el("newClassName").value = "";
      refreshAll();
      openClassDetail(c.id);
      location.hash = `class=${c.id}`;
    } catch (e) {
      el("newClassMsg").textContent = e.message;
    }
  });

  el("wizUseLoc").addEventListener("click", () => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        wizGeo.lat = pos.coords.latitude;
        wizGeo.lng = pos.coords.longitude;
        el("wizGeoStatus").textContent = `Location: ${wizGeo.lat.toFixed(5)}, ${wizGeo.lng.toFixed(5)}`;
      },
      () => {
        el("wizGeoStatus").textContent = "Location denied.";
      }
    );
  });

  el("wizSelectAllStudents").addEventListener("click", () => {
    Array.from(el("wizStudents").options).forEach((o) => {
      o.selected = true;
    });
  });
  el("wizClearStudents").addEventListener("click", () => {
    Array.from(el("wizStudents").options).forEach((o) => {
      o.selected = false;
    });
  });

  el("createClassWizardBtn").addEventListener("click", () => {
    const studentIds = Array.from(el("wizStudents").selectedOptions).map((o) => o.value);
    try {
      const r = createClassWithSchedule({
        name: el("wizClassName").value.trim(),
        geoLat: wizGeo.lat,
        geoLng: wizGeo.lng,
        geoRadiusMeters: parseInt(el("wizClassRadius").value, 10) || 150,
        teacherId: el("wizTeacher").value,
        dayOfWeek: el("wizDay").value,
        startTime: el("wizStart").value,
        endTime: el("wizEnd").value,
        studentIds,
      });
      el("wizMsg").textContent = `Created "${r.class.name}" with slot ${r.slot.label}` +
        (studentIds.length ? ` — ${studentIds.length} student(s) enrolled.` : "");
      refreshAll();
      openClassDetail(r.class.id);
    } catch (e) {
      el("wizMsg").textContent = e.message;
    }
  });

  el("uRole").addEventListener("change", () => {
    const r = el("uRole").value;
    el("uStudent").style.display = r === "student" ? "block" : "none";
    el("uTeacher").style.display = r === "teacher" ? "block" : "none";
  });
  el("uRole").dispatchEvent(new Event("change"));

  el("createUserBtn").addEventListener("click", () => {
    const name = el("uName").value.trim();
    const email = el("uEmail").value.trim();
    const pass = el("uPass").value.trim() || "pass";
    const role = el("uRole").value;
    const roll = el("uRoll").value.trim();
    const branch = el("uBranch").value.trim();
    const subject = el("uSubject").value.trim();
    if (!name || !email) {
      el("adminMsg").textContent = "Fill name and username";
      return;
    }
    try {
      createUser({ name, email, password: pass, role, roll, branch, subject });
      el("adminMsg").textContent = "User created.";
      refreshAll();
    } catch (e) {
      el("adminMsg").textContent = e.message;
    }
  });

  el("loadDemoBtn").addEventListener("click", () => {
    const r = runSeedDemoData(false);
    el("demoMsg").textContent = r.message;
    if (r.ok) refreshAll();
  });

  el("reloadDemoBtn").addEventListener("click", () => {
    if (
      !confirm(
        "Replace all teachers, students, classes, slots, sessions, and attendance with demo data?"
      )
    )
      return;
    const r = runSeedDemoData(true);
    el("demoMsg").textContent = r.message;
    refreshAll();
  });

  el("runReport").addEventListener("click", () => {
    const slotId = el("reportSlot").value;
    const date = el("reportDate").value || todayISO();
    const sessions = getDB().sessions.filter((s) => s.slotId === slotId && s.date === date);
    const sessionIds = new Set(sessions.map((s) => s.id));
    const enrolledIds = getDB()
      .slotEnrollments.filter((e) => e.slotId === slotId)
      .map((e) => e.studentId);
    const students = getDB().users.filter(
      (u) => u.role === "student" && enrolledIds.includes(u.id)
    );
    const attn = getAttendanceForSlotDate(slotId, date).filter(
      (a) => sessionIds.has(a.sessionId) || sessionIds.size === 0
    );
    el("reportBody").innerHTML = students
      .map((s) => {
        const rec = attn
          .filter((a) => a.studentId === s.id)
          .sort((a, b) => b.timestamp - a.timestamp)[0];
        return `<tr><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.roll || "")}</td><td>${reportStatusBadge(rec)}</td><td>${rec ? rec.verifiedBy || "" : ""}</td><td>${rec ? new Date(rec.timestamp).toLocaleTimeString() : ""}</td></tr>`;
      })
      .join("");
  });

  el("exportCsv").addEventListener("click", () => {
    const slotId = el("reportSlot").value;
    const date = el("reportDate").value || todayISO();
    const rows = [["Name", "Roll", "Branch", "Status", "VerifiedBy", "FaceScore", "Time"]];
    const enrolledIds = getDB()
      .slotEnrollments.filter((e) => e.slotId === slotId)
      .map((e) => e.studentId);
    const students = getDB().users.filter(
      (u) => u.role === "student" && enrolledIds.includes(u.id)
    );
    const attn = getAttendanceForSlotDate(slotId, date);
    students.forEach((s) => {
      const rec = attn
        .filter((a) => a.studentId === s.id)
        .sort((a, b) => b.timestamp - a.timestamp)[0];
      rows.push([
        s.name,
        s.roll || "",
        s.branch || "",
        rec ? attendanceLabel(rec.status) : "Absent",
        rec ? rec.verifiedBy || "" : "",
        rec ? rec.faceMatchScore ?? "" : "",
        rec ? new Date(rec.timestamp).toLocaleTimeString() : "",
      ]);
    });
    downloadCSV("attendance-" + date + ".csv", rows);
  });

  window.addEventListener("storage", (e) => {
    if (e.key === "attendify_last_update") refreshAll();
  });

  if (typeof wireThemeToggle === "function") wireThemeToggle();

  refreshAll();
  el("reportDate").value = todayISO();
  parseHash();
})();