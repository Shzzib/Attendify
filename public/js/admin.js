/* Attendify admin hub UI */
(function () {
  if (!requireRole("admin")) return;
  const el = (id) => document.getElementById(id);
  const UI = AttendifyUI;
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

  /** Teacher options; busy teachers are listed but cannot be picked. */
  function teacherChoicesHtml(teachers, busyFn, selected, label = (t) => t.name) {
    const rows = teachers.map((t) => ({ t, busy: busyFn(t.id) }));
    const pick = selected || (rows.find((r) => !r.busy) || {}).t?.id || "";
    return (
      (pick ? "" : '<option value="">No teacher is free</option>') +
      rows
        .map(({ t, busy }) => `<option value="${t.id}"${t.id === pick ? " selected" : ""}${busy ? " disabled" : ""}>${escapeHtml(label(t))}${busy ? " — busy" : ""}</option>`)
        .join("")
    );
  }

  /** Student options; students with a clash are disabled and listed last. */
  function studentChoicesHtml(students, clashFn, selected = new Set()) {
    const free = [], busy = [];
    students.forEach((s) => {
      const name = `${escapeHtml(s.name)} (${escapeHtml(s.email)})`;
      const clash = clashFn(s.id);
      if (clash) busy.push(`<option value="${s.id}" disabled>${name} — busy: ${escapeHtml(clash)}</option>`);
      else free.push(`<option value="${s.id}"${selected.has(s.id) ? " selected" : ""}>${name}</option>`);
    });
    return { html: free.concat(busy).join(""), free: free.length, busy: busy.length };
  }

  const clashLabel = (slot) => {
    const c = getClassById(slot.classId);
    return `${c ? c.name : "Class"} ${slot.label || ""}`.trim();
  };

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
    const target = { overview: "adminOverview", classes: "classesListTable", people: "panel-people" }[tabId];
    if (target) FX.enter(el(target));
    if (window.innerWidth <= 960) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setPeopleSegment(seg) {
    document.querySelectorAll(".admin-subnav button").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.people === seg);
    });
    el("people-teachers").classList.toggle("hidden", seg !== "teachers");
    el("people-students").classList.toggle("hidden", seg !== "students");
    el("people-add").classList.toggle("hidden", seg !== "add");
    el("peopleSearchWrap").classList.toggle("hidden", seg === "add");
  }

  function openDrawer(title, subtitle, html) {
    el("drawerTitle").textContent = title;
    el("drawerSubtitle").textContent = subtitle || "";
    const fresh = !el("adminDrawer").classList.contains("is-open");
    const keep = fresh ? 0 : el("drawerBody").scrollTop;
    el("drawerBody").innerHTML = html;
    el("drawerBody").scrollTop = keep;
    if (fresh) { FX.replay(el("adminDrawer"), "enter", 1000); FX.enter(el("drawerBody")); }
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

  const statCardsHtml = (items) => UI.statCardsHtml(items);

  function teacherPaletteHtml() {
    const teachers = getUsersByRole("teacher");
    if (!teachers.length) return '<p class="notice">Add teachers under People → Add user.</p>';
    return `<div class="teacher-palette" id="teacherPalette">${teachers
      .map(
        (t) =>
          `<div class="teacher-chip" draggable="true" data-teacher-id="${t.id}" style="--h:${UI.hue(t.id)}"><strong>${escapeHtml(t.name)}</strong><span>${escapeHtml(t.subject || "Teacher")}</span></div>`
      )
      .join("")}</div><p class="notice">Drag a teacher onto a period cell, or click a cell to assign teacher, subject, and period times. Periods that would double-book a class, teacher, or student are blocked.</p>`;
  }

  const timeOf = (slot) => (slot.startTime && slot.endTime ? `${slot.startTime}–${slot.endTime}` : "");
  const teacherNameOf = (slot) => (getUserById(slot.teacherId) || {}).name || "Teacher";
  const classNameOf = (slot) => (getClassById(slot.classId) || {}).name || "Class";

  function gridTableHtml(cellFn) {
    const rows = SCHOOL_PERIODS.map(
      (period) => `<tr><td class="period-label">${periodRowLabel(period)}</td>${TIMETABLE_DAYS.map((day) => cellFn(day, period)).join("")}</tr>`
    ).join("");
    return `<div class="timetable-scroll"><table class="timetable-grid"><thead><tr><th></th>${TIMETABLE_DAYS.map((d) => `<th>${DAY_SHORT[d]}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function outsideGridHtml(slots, removable) {
    if (!slots.length) return "";
    return `<div class="outside-grid"><h4>Outside the weekly grid</h4><ul class="dash-list">${slots
      .map((s) => `<li><span><strong>${escapeHtml(s.label || timeOf(s) || "Unscheduled")}</strong><br><small class="text-muted">${escapeHtml([classNameOf(s), teacherNameOf(s), slotDisplaySubject(s)].filter(Boolean).join(" · "))}</small></span>${removable ? `<button type="button" class="secondary btn-sm" data-remove-slot="${escapeHtml(s.id)}">Remove</button>` : ""}</li>`)
      .join("")}</ul></div>`;
  }

  const clashNote = (all) =>
    all.length > 1 ? `<span class="timetable-cell-note is-clash">Overlaps ${escapeHtml(all.slice(1).map((s) => `${classNameOf(s)} · ${teacherNameOf(s)}`).join(", "))}</span>` : "";

  function candidateFor(classId, day, period, teacherId, startTime, endTime) {
    const slot = findSlotForTimetableCell(classId, day, period);
    const p = getPeriodByIndex(period);
    return {
      slot,
      candidate: { id: slot ? slot.id : "__new", classId, teacherId, dayOfWeek: day, periodIndex: period, startTime: startTime || slot?.startTime || p.start, endTime: endTime || slot?.endTime || p.end },
    };
  }

  function cellConflict(classId, day, period, teacherId, startTime, endTime, skipTeacher) {
    const { slot, candidate } = candidateFor(classId, day, period, teacherId, startTime, endTime);
    return getSlotConflictMessage(candidate, { before: slot, skipTeacher, studentIds: slot ? undefined : getClassRosterIds(classId) });
  }

  function renderEditableTimetable(classId, container) {
    const grid = buildTimetableGrid(getSlotsByClass(classId));
    const roster = getClassRosterIds(classId);
    const table = gridTableHtml((day, period) => {
      const all = grid.slotsAt(day, period.index);
      const slot = all[0];
      const attrs = `data-class-id="${classId}" data-day="${day}" data-period="${period.index}" tabindex="0"`;
      if (slot) {
        const n = getEnrolledStudentIds(slot.id).length;
        return `<td class="timetable-cell timetable-cell--filled${all.length > 1 ? " has-clash" : ""}" ${attrs} style="--h:${UI.hue(slot.teacherId)}"><div class="timetable-cell-inner"><strong>${escapeHtml(teacherNameOf(slot))}</strong><em>${escapeHtml(slotDisplaySubject(slot))}</em><span class="timetable-cell-time">${escapeHtml(timeOf(slot))}</span>${n < roster.length ? `<span class="timetable-cell-note">${n} of ${roster.length} students</span>` : ""}${clashNote(all)}</div></td>`;
      }
      const cover = grid.covering(day, period.index);
      const blocked = getSlotConflictMessage(
        { id: "__new", classId, dayOfWeek: day, periodIndex: period.index, startTime: period.start, endTime: period.end },
        { studentIds: roster, skipTeacher: true }
      );
      if (blocked) {
        return `<td class="timetable-cell timetable-cell--blocked" ${attrs} title="${escapeHtml(blocked)}"><span class="timetable-cell-note">${cover ? `In use until ${escapeHtml(cover.endTime)}` : "Students busy"}</span></td>`;
      }
      return `<td class="timetable-cell" ${attrs}><span class="muted" style="color:var(--muted);font-size:11px;">+ assign</span></td>`;
    });
    container.innerHTML = table + outsideGridHtml(grid.outside, true);
    container.querySelectorAll("[data-remove-slot]").forEach((b) =>
      b.addEventListener("click", async () => {
        if (!(await FX.confirm("Remove this period from the timetable?", { title: "Remove period?", ok: "Remove", danger: true }))) return;
        try {
          deleteSlot(b.dataset.removeSlot);
          refreshAll();
          openClassDetail(classId);
        } catch (err) {
          FX.toast(err.message, "error");
        }
      })
    );
    wireTeacherPalette(container, classId);
    wireTimetableCells(container, classId, true);
  }

  function renderReadonlyTimetableForTeacher(teacherId, container) {
    renderReadonlyTimetableFromSlots(getSlotsByTeacher(teacherId), container, (slot) => ({ title: classNameOf(slot), sub: slotDisplaySubject(slot) }));
  }

  function renderReadonlyTimetableForStudent(studentId, container) {
    const classes = getStudentClasses(studentId);
    const home = classes[0];
    const classIds = new Set(classes.map((c) => c.id));
    const classGrid = buildTimetableGrid(readDB().slots.filter((s) => classIds.has(s.classId)));
    renderReadonlyTimetableFromSlots(
      getSlotsByStudent(studentId),
      container,
      (slot) => ({ title: teacherNameOf(slot), sub: slotDisplaySubject(slot), note: home && slot.classId !== home.id ? classNameOf(slot) : "" }),
      { studentId, classGrid }
    );
  }

  function renderReadonlyTimetableFromSlots(slots, container, labelFn, opts = {}) {
    const grid = buildTimetableGrid(slots);
    container.innerHTML =
      gridTableHtml((day, period) => {
        const all = grid.slotsAt(day, period.index);
        const slot = all[0];
        if (slot) {
          const lab = labelFn(slot);
          return `<td class="timetable-cell timetable-cell--readonly timetable-cell--filled${all.length > 1 ? " has-clash" : ""}" style="--h:${UI.hue(slot.teacherId)}"><div class="timetable-cell-inner"><strong>${escapeHtml(lab.title)}</strong><em>${escapeHtml(lab.sub)}</em>${slotHasCustomTime(slot) ? `<span class="timetable-cell-time">${escapeHtml(timeOf(slot))}</span>` : ""}${lab.note ? `<span class="timetable-cell-note is-other">${escapeHtml(lab.note)}</span>` : ""}${clashNote(all)}</div></td>`;
        }
        const cover = grid.covering(day, period.index);
        if (cover) return `<td class="timetable-cell timetable-cell--readonly timetable-cell--blocked"><span class="timetable-cell-note">Continues until ${escapeHtml(cover.endTime)}</span></td>`;
        if (!opts.studentId) return '<td class="timetable-cell timetable-cell--readonly"></td>';
        const skipped = opts.classGrid.at(day, period.index);
        if (skipped) {
          return `<td class="timetable-cell timetable-cell--readonly timetable-cell--skipped" title="${escapeHtml(describeSlot(skipped))}"><strong>Not enrolled</strong><span>${escapeHtml(slotDisplaySubject(skipped) || classNameOf(skipped))}</span></td>`;
        }
        return '<td class="timetable-cell timetable-cell--readonly timetable-cell--free"><span class="muted" style="font-size:11px;">Free</span></td>';
      }) + outsideGridHtml(grid.outside, false);
  }

  /** Banner listing existing overlaps; `match` narrows it to one class, teacher, or student. */
  function conflictBannerHtml(match) {
    const plan = getScheduleConflictPlan();
    if (!plan.total) return "";
    const name = (id) => (getUserById(id) || {}).name || "Student";
    const lines = [];
    plan.dropSlots.forEach((d) => {
      if (!match || match.slot?.(d.slot) || match.slot?.(d.clash)) lines.push(`Remove ${describeSlot(d.slot)}, which overlaps ${describeSlot(d.clash)}.`);
    });
    const groups = new Map();
    plan.dropMemberships.forEach((d) => {
      if (match && !(match.student === d.studentId || match.classId === d.classId || (d.clash && match.classId === d.clash.classId))) return;
      if (!groups.has(d.classId)) groups.set(d.classId, []);
      groups.get(d.classId).push(name(d.studentId));
    });
    groups.forEach((names, cid) => {
      const who = names.length > 3 ? `${names.length} students` : names.join(", ");
      lines.push(`Take ${who} out of ${(getClassById(cid) || {}).name || "a class"}, which clashes with their main class.`);
    });
    plan.dropEnrollments.forEach((d) => {
      if (!match || match.student === d.studentId || match.slot?.(d.slot)) lines.push(`Take ${name(d.studentId)} out of ${describeSlot(d.slot)}.`);
    });
    if (!lines.length) return "";
    return `<div class="conflict-banner" role="alert"><div><strong>${UI.icon("alert")}Overlapping periods found</strong><p class="notice">Some timetables double-book a class, teacher, or student. Fixing them keeps the main timetable and all recorded attendance.</p><details><summary>See what will change</summary><ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul></details></div><button type="button" data-fix-conflicts>Fix all conflicts</button></div>`;
  }

  function reopenDrawer() {
    if (!drawerContext) return;
    const { type, id } = drawerContext;
    if (type === "class") openClassDetail(id);
    else if (type === "teacher") openTeacherDetail(id);
    else paintStudentDetailDrawer(id);
  }

  function wireTeacherPalette(container, classId) {
    const cells = [...container.querySelectorAll(".timetable-cell[data-period]")];
    document.querySelectorAll(".teacher-chip").forEach((chip) => {
      chip.addEventListener("dragstart", (e) => {
        dragTeacherId = chip.dataset.teacherId;
        e.dataTransfer.setData("text/plain", dragTeacherId);
        e.dataTransfer.effectAllowed = "copy";
        cells.forEach((cell) => {
          const msg = cellConflict(classId, Number(cell.dataset.day), Number(cell.dataset.period), dragTeacherId);
          cell.classList.toggle("is-blocked", !!msg);
        });
      });
      chip.addEventListener("dragend", () => {
        dragTeacherId = null;
        cells.forEach((cell) => cell.classList.remove("is-blocked", "is-drop-target"));
      });
    });
  }

  function substitutesRowsHtml(classId) {
    const rows = getSubstitutesByClass(classId);
    if (!rows.length) {
      return '<tr><td colspan="5" class="notice">No one-date covers yet. Click a filled cell to set one.</td></tr>';
    }
    return rows
      .map((sub) => {
        const slot = readDB().slots.find((s) => s.id === sub.slotId);
        const usual = slot ? getUserById(slot.teacherId) : null;
        const cover = getUserById(sub.teacherId);
        const period =
          slot && slot.periodIndex != null
            ? `P${slot.periodIndex}`
            : slot
              ? slot.label || slot.startTime || ""
              : "";
        return `<tr><td>${escapeHtml(formatDateShort(sub.date))}</td><td>${escapeHtml(period)}</td><td>${escapeHtml(usual ? usual.name : "—")}</td><td>${escapeHtml(cover ? cover.name : "—")}</td><td><button type="button" class="secondary btn-sm btn-sub-remove" data-slot-id="${sub.slotId}" data-date="${sub.date}">Remove</button></td></tr>`;
      })
      .join("");
  }

  function assignCell(classId, day, period, teacherId, subject, timeOverrides) {
    try {
      assignSlotAtPeriod(classId, day, period, teacherId, subject, timeOverrides);
      FX.toast("Timetable updated.");
      refreshAll();
      if (drawerContext && drawerContext.type === "class" && drawerContext.id === classId) {
        openClassDetail(classId);
      }
      return true;
    } catch (err) {
      FX.toast(err.message || String(err), "error", 6000);
      return false;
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
      <label>Teacher<select id="popTeacher"></select></label>
      <label>Subject (optional)<input id="popSubject" type="text" placeholder="Defaults to teacher subject" value="${slot ? escapeHtml(slot.subject || "") : ""}"></label>
      <p id="popConflict" class="conflict-msg" role="alert"></p>
      <div class="cell-popover-actions">
        <button type="button" id="popSave">Save</button>
        <button type="button" id="popClear" class="secondary">Clear</button>
        <button type="button" id="popCancel" class="secondary">Cancel</button>
      </div>
      ${
        slot
          ? `<div class="cell-popover-sub">
        <strong>Substitute (one date)</strong>
        <p class="notice cell-popover-period">Does not change the weekly timetable.</p>
        <label>Date<input id="popSubDate" type="date" value="${escapeHtml(nextISOForSlotDay(day))}"></label>
        <label>Covering teacher<select id="popSubTeacher"></select></label>
        <div class="cell-popover-actions">
          <button type="button" id="popSubSave">Set cover</button>
          <button type="button" id="popSubClear" class="secondary">Clear date</button>
        </div>
        <p id="popSubHint" class="notice"></p>
      </div>`
          : ""
      }`;
    const checkConflict = (refill) => {
      const start = el("popStart").value, end = el("popEnd").value;
      const sel = el("popTeacher");
      let invalid = "";
      try { validateSlotTimes(start, end); } catch (err) { invalid = err.message; }
      if (refill && (!invalid || !sel.options.length)) {
        const { candidate } = candidateFor(classId, day, period, null, start, end);
        const busy = (tid) => !invalid && !(slot && slot.teacherId === tid && !slotTimesChanged(slot, candidate)) && !!getTeacherConflictMessage(tid, candidate);
        const keep = sel.value || (slot ? slot.teacherId : "");
        sel.innerHTML = teacherChoicesHtml(teachers, busy, keep && (slot || !busy(keep)) ? keep : "");
      }
      const msg = invalid || cellConflict(classId, day, period, sel.value, start, end) || (sel.value ? "" : "Every teacher is busy at this time.");
      el("popConflict").textContent = msg;
      el("popSave").disabled = !!msg;
    };
    const slotTimesChanged = (a, b) => a.startTime !== b.startTime || a.endTime !== b.endTime;
    checkConflict(true);
    el("popStart").oninput = el("popEnd").oninput = () => checkConflict(true);
    el("popTeacher").onchange = () => {
      if (slot) el("popSubject").value = el("popTeacher").value === slot.teacherId ? slot.subject || "" : "";
      checkConflict(false);
    };
    if (!slot) el("popClear").classList.add("hidden");
    positionCellPopover(pop, rect);
    cellPopoverCtx = { classId, day, period, periodMeta };
    if (periodMeta) {
      el("popResetTimes").onclick = () => {
        el("popStart").value = periodMeta.start;
        el("popEnd").value = periodMeta.end;
        checkConflict(true);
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
        FX.toast("Start and end times are required", "error");
        return;
      }
      if (assignCell(classId, day, period, tid, subj, { startTime, endTime })) hideCellPopover();
    };
    el("popClear").onclick = () => {
      try {
        clearSlotAtPeriod(classId, day, period);
        refreshAll();
        if (drawerContext && drawerContext.type === "class") openClassDetail(classId);
      } catch (err) {
        FX.toast(err.message, "error");
      }
      hideCellPopover();
    };
    el("popCancel").onclick = hideCellPopover;
    if (slot && el("popSubDate")) {
      const refreshSubHint = () => {
        const d = el("popSubDate").value;
        const hint = el("popSubHint");
        const subSel = el("popSubTeacher");
        const prevSub = subSel.value;
        subSel.innerHTML = '<option value="">—</option>' + teachers
          .filter((t) => t.id !== slot.teacherId)
          .map((t) => {
            const clash = d && findTeacherConflictOnDate(t.id, slot, d);
            return `<option value="${t.id}"${clash ? " disabled" : ""}>${escapeHtml(t.name)}${clash ? " — busy in " + escapeHtml(classNameOf(clash)) : ""}</option>`;
          })
          .join("");
        subSel.value = prevSub;
        if (subSel.selectedOptions[0]?.disabled) subSel.value = "";
        if (!d) {
          hint.textContent = "Pick a date that matches this weekday.";
          return;
        }
        if (!slotOccursOnDate(slot, d)) {
          hint.textContent = `Pick a ${DAY_SHORT[slot.dayOfWeek]} — this period is not scheduled on that date.`;
          return;
        }
        const sub = getSubstituteForSlotDate(slot.id, d);
        const cover = sub ? getUserById(sub.teacherId) : null;
        if (cover) {
          hint.textContent = `Covered by ${cover.name} on ${formatDateShort(d)}.`;
          el("popSubTeacher").value = sub.teacherId;
        } else {
          hint.textContent = `No substitute on ${formatDateShort(d)}.`;
        }
      };
      el("popSubDate").onchange = refreshSubHint;
      refreshSubHint();
      el("popSubSave").onclick = () => {
        const d = el("popSubDate").value;
        const tid = el("popSubTeacher").value;
        if (!d) {
          FX.toast("Pick a date for the substitute.", "error");
          return;
        }
        if (!tid) {
          FX.toast("Pick a covering teacher.", "error");
          return;
        }
        try {
          setSubstitute(slot.id, d, tid);
          refreshAll();
          if (drawerContext && drawerContext.type === "class") openClassDetail(classId);
          hideCellPopover();
        } catch (err) {
          FX.toast(err.message || String(err), "error");
        }
      };
      el("popSubClear").onclick = () => {
        const d = el("popSubDate").value;
        if (!d) return;
        try {
          clearSubstitute(slot.id, d);
          refreshAll();
          if (drawerContext && drawerContext.type === "class") openClassDetail(classId);
          hideCellPopover();
        } catch (err) {
          FX.toast(err.message || String(err), "error");
        }
      };
    }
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
        const { slot: cur, candidate } = candidateFor(cell.dataset.classId, Number(cell.dataset.day), Number(cell.dataset.period), tid);
        if (cur && cur.teacherId === tid) return;
        assignCell(candidate.classId, candidate.dayOfWeek, candidate.periodIndex, tid, "", { startTime: candidate.startTime, endTime: candidate.endTime });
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
    const choices = studentChoicesHtml(
      allStudents.filter((s) => !rosterIds.has(s.id)),
      (sid) => {
        const c = findStudentClassConflict(classId, sid);
        return c ? clashLabel(c.first) + (c.count > 1 ? ` +${c.count - 1} more` : "") : "";
      }
    );

    const rosterRows = roster
      .map(
        (s) =>
          `<tr><td>${UI.who(s.name)}</td><td>${escapeHtml(s.roll || "")}</td><td>${escapeHtml(s.email)}</td><td><button type="button" class="secondary btn-roster-remove" data-student-id="${s.id}">Remove</button></td></tr>`
      )
      .join("");

    const html = `
      ${conflictBannerHtml({ classId, slot: (s) => s.classId === classId })}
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
        <div class="col grow"><label>Add students</label><select id="rosterAddSelect" multiple size="4">${choices.html}</select></div>
        <div class="col" style="align-self:flex-end;"><button type="button" id="rosterAddBtn"${choices.free ? "" : " disabled"}>Add selected</button></div>
      </div>
      ${choices.busy ? `<p class="notice" style="font-size:12.5px">${choices.free ? `${choices.free} available. ` : "No students are available. "}${choices.busy} student${choices.busy > 1 ? "s have" : " has"} another class at the same time and can't be added.</p>` : ""}
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Name</th><th>Roll</th><th>Username</th><th></th></tr></thead><tbody>${rosterRows || '<tr><td colspan="4" class="notice">No students yet.</td></tr>'}</tbody></table></div>
      <h3 style="margin-top:var(--space-5);">Class timetable</h3>
      ${teacherPaletteHtml()}
      <div id="classTimetableHost"></div>
      <h3 style="margin-top:var(--space-5);">Substitutes</h3>
      <p class="notice">Assign a covering teacher for one date from a timetable cell. The weekly assignment stays the same.</p>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Period</th><th>Usual</th><th>Cover</th><th></th></tr></thead><tbody>${substitutesRowsHtml(classId)}</tbody></table></div>`;

    openDrawer(c.name, owner ? `Class teacher: ${owner.name}` : "No class teacher set", html);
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
        () => FX.toast("Location denied.", "error")
      );
    });

    el("rosterAddBtn").addEventListener("click", () => {
      const sel = el("rosterAddSelect");
      const ids = Array.from(sel.selectedOptions).map((o) => o.value);
      ids.forEach((sid) => {
        try { enrollStudentInClass(classId, sid); } catch (err) { FX.toast(err.message, "error", 6000); }
      });
      openClassDetail(classId);
      refreshAll();
    });

    document.querySelectorAll(".btn-roster-remove").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!(await FX.confirm("Remove this student from the class and all its periods?", { title: "Remove student?", ok: "Remove", danger: true }))) return;
        unenrollStudentFromClass(classId, btn.dataset.studentId);
        openClassDetail(classId);
        refreshAll();
      });
    });

    document.querySelectorAll(".btn-sub-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        try {
          clearSubstitute(btn.dataset.slotId, btn.dataset.date);
          openClassDetail(classId);
          refreshAll();
        } catch (err) {
          FX.toast(err.message || String(err), "error");
        }
      });
    });
  }

  function deleteUserHtml(u) {
    return `<div class="form-actions" style="margin-top:var(--space-5)"><button type="button" class="danger" data-delete-user="${escapeHtml(u.id)}">Delete ${u.role} account</button></div>`;
  }

  el("drawerBody").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-delete-user]");
    const u = b && getUserById(b.dataset.deleteUser);
    if (!u) return;
    if (u.role === "teacher" && getSlotsByTeacher(u.id).length) {
      FX.toast("Reassign or remove this teacher's periods before deleting the account.", "error");
      return;
    }
    const msg = u.role === "student" ? `${u.name} will lose access and be removed from all classes. Past attendance records are kept.` : `${u.name} will lose access to Attendify.`;
    if (!(await FX.confirm(msg, { title: "Delete this account?", ok: "Delete", danger: true }))) return;
    b.disabled = true;
    try {
      await deleteUser(u.id);
      closeDrawer();
      refreshAll();
      FX.toast(`${u.name} was deleted.`);
    } catch (err) {
      b.disabled = false;
      FX.toast(err.message, "error");
    }
  });

  function openTeacherDetail(teacherId) {
    drawerContext = { type: "teacher", id: teacherId };
    const t = getUserById(teacherId);
    if (!t) return;
    const dash = getTeacherDashboard(teacherId);
    const sessionRows = dash.recentSessions
      .map((sess) => {
        const slot = getHistorySlots().find((s) => s.id === sess.slotId);
        const cls = slot ? getClassById(slot.classId) : null;
        const attn = readDB().attendance.filter((a) => a.sessionId === sess.id);
        const present = attn.filter((a) => isPresentStatus(a.status)).length;
        const absent = attn.filter((a) => isAbsentStatus(a.status)).length;
        return `<tr><td>${escapeHtml(sess.date)}</td><td>${escapeHtml(cls ? cls.name : "")}</td><td>${escapeHtml(slot ? slot.label : "")}</td><td><span class="badge badge-present">${present} present</span></td><td><span class="badge badge-absent">${absent} absent</span></td></tr>`;
      })
      .join("");

    const students = getTeacherStudents(teacherId);
    const html = `
      ${conflictBannerHtml({ slot: (s) => s.teacherId === teacherId })}
      ${AttendifyUI.statCardsHtml([
        { label: "Classes", value: dash.classCount },
        { label: "Periods", value: dash.slotCount },
        { label: "Students", value: dash.studentCount, action: "students", panelId: "teacherStudentsPanel" },
        { label: "Sessions submitted", value: dash.sessionsSubmitted },
        { label: "This month", value: dash.sessionsThisMonth },
        {
          label: "Attendance rate",
          value: dash.attendanceRate != null ? `${dash.attendanceRate}%` : "—",
        },
      ])}
      <div id="teacherStudentsPanel" class="hidden" style="margin-bottom:var(--space-4)">
        <h3>Students</h3>
        ${AttendifyUI.teacherStudentsTableHtml(students)}
      </div>
      <h3>Weekly timetable</h3>
      <div id="teacherTimetableHost"></div>
      <h3 style="margin-top:var(--space-5);">Recent sessions</h3>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Class</th><th>Period</th><th>Present</th><th>Absent</th></tr></thead><tbody>${sessionRows || '<tr><td colspan="5">No submitted sessions yet.</td></tr>'}</tbody></table></div>
      ${deleteUserHtml(t)}`;

    const homerooms = getHomeroomClassesForTeacher(teacherId);
    const homeroomLine =
      homerooms.length > 0
        ? homerooms.map((c) => c.name).join(", ")
        : "—";
    openDrawer(
      t.name,
      `${t.email} · ${t.subject || "Teacher"} · Class teacher of: ${homeroomLine}`,
      html
    );
    AttendifyUI.wireStatCardPanels(el("drawerBody"));
    renderReadonlyTimetableForTeacher(teacherId, el("teacherTimetableHost"));
  }

  function paintStudentDetailDrawer(studentId) {
    const s = getUserById(studentId);
    if (!s) return;
    const dash = getStudentDashboard(studentId);
    const classLine = formatStudentClassSummary(studentId);
    const teachers = getStudentTeachers(studentId);
    const recent = dash.recentAttendance
      .map((a) => {
        const cls = getClassById(a.classId);
        return `<tr><td>${escapeHtml(a.date)}</td><td>${escapeHtml(cls ? cls.name : "")}</td><td>${reportStatusBadge(a)}</td><td>${a.verifiedBy || ""}</td></tr>`;
      })
      .join("");

    const html = `
      ${conflictBannerHtml({ student: studentId })}
      ${AttendifyUI.statCardsHtml([
        { label: "Classes", value: dash.classCount },
        { label: "Teachers", value: teachers.length, action: "teachers", panelId: "studentAdminTeachersPanel" },
        { label: "Periods", value: dash.slotCount },
        {
          label: "Attendance",
          value: dash.attendanceRate != null ? `${dash.attendanceRate}%` : "—",
        },
        { label: "Marked", value: dash.attendanceMarked },
        { label: "Present", value: dash.attendancePresent },
      ])}
      <div id="studentAdminTeachersPanel" class="hidden" style="margin-bottom:var(--space-4)">
        <h3>Teachers</h3>
        ${AttendifyUI.studentTeachersTableHtml(teachers)}
      </div>
      <p class="notice">Face: ${s.faceDescriptor && s.faceDescriptor.length ? "Enrolled" : "Pending (first login)"}</p>
      <p class="notice"><strong>Class</strong> ${escapeHtml(classLine.className)} &nbsp;·&nbsp; <strong>Class teacher</strong> ${escapeHtml(classLine.teacherName)}</p>
      <h3>Student timetable</h3>
      <p class="notice" style="margin-top:0;font-size:12px">Only the periods ${escapeHtml(s.name)} attends. "Not enrolled" marks a class period this student doesn't take. Holidays and substitutes appear on the student's own week view.</p>
      <div id="studentTimetableHost"></div>
      <h3 style="margin-top:var(--space-5);">Recent attendance</h3>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Class</th><th>Status</th><th>Verified</th></tr></thead><tbody>${recent || '<tr><td colspan="4">No records yet.</td></tr>'}</tbody></table></div>
      ${deleteUserHtml(s)}`;

    openDrawer(s.name, `${s.roll || ""} · ${s.branch || ""} · ${s.email}`, html);
    AttendifyUI.wireStatCardPanels(el("drawerBody"));
    renderReadonlyTimetableForStudent(studentId, el("studentTimetableHost"));
  }

  function openStudentDetail(studentId) {
    drawerContext = { type: "student", id: studentId };
    paintStudentDetailDrawer(studentId);
    pullLiveFromServer().then(() => {
      if (drawerContext?.type === "student" && drawerContext.id === studentId) {
        paintStudentDetailDrawer(studentId);
      }
    });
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
    const all = readDB().classes;
    const cards = all
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .map((c) => {
        const owner = c.ownerTeacherId ? getUserById(c.ownerTeacherId) : null;
        const h = UI.hue(c.id + c.name);
        return `<div class="class-card" role="button" tabindex="0" data-class-id="${escapeHtml(c.id)}" style="--h:${h}">
          <span class="av" style="--h:${h}">${UI.icon("book")}</span>
          <h3>${escapeHtml(c.name)}</h3><p class="notice">${escapeHtml(owner ? owner.name : "No class teacher")}</p>
          <div class="class-meta"><span><b>${getClassRosterIds(c.id).length}</b>students</span><span><b>${getSlotsByClass(c.id).length}</b>periods</span>${c.geoLat != null ? `<span><b>${Math.round(c.geoRadiusMeters || 150)}m</b>zone</span>` : ""}</div></div>`;
      })
      .join("");
    FX.patch(el("classesListTable"), cards || `<div style="grid-column:1/-1">${UI.empty("book", all.length ? "No matching classes" : "No classes yet", all.length ? "Try a different name." : "Create your first class below.")}</div>`);
  }

  function filterPeople() {
    const q = el("peopleSearch").value.trim().toLowerCase();
    document.querySelectorAll("#teachersTable tbody tr, #studentsTable tbody tr").forEach((tr) => {
      tr.classList.toggle("hidden", !!q && !tr.textContent.toLowerCase().includes(q));
    });
  }

  function refreshWizardChoices() {
    const candidate = { id: "__new", classId: "__new", dayOfWeek: Number(el("wizDay").value), startTime: el("wizStart").value, endTime: el("wizEnd").value };
    let valid = true;
    try { validateSlotTimes(candidate.startTime, candidate.endTime); } catch (e) { valid = false; }
    const busy = (tid) => (valid ? getTeacherConflictMessage(tid, candidate) : "");
    const tSel = el("wizTeacher");
    tSel.innerHTML = teacherChoicesHtml(getUsersByRole("teacher"), busy, tSel.value && !busy(tSel.value) ? tSel.value : "", (t) => `${t.name} (${t.email})`);
    const sSel = el("wizStudents");
    const choices = studentChoicesHtml(
      getUsersByRole("student"),
      (sid) => { const c = valid && findStudentConflict(sid, candidate); return c ? clashLabel(c) : ""; },
      new Set(Array.from(sSel.selectedOptions).map((o) => o.value))
    );
    sSel.innerHTML = choices.html;
    el("wizAvailability").textContent = choices.busy ? `${choices.free} available at this time. ${choices.busy} already have a class then and can't be added.` : "";
    el("createClassWizardBtn").disabled = !tSel.value;
  }

  function reportStudents(slotId, date) {
    const ids = new Set(getEnrolledStudentIds(slotId));
    getAttendanceForSlotDate(slotId, date).forEach((a) => ids.add(a.studentId));
    return getUsersByRole("student").filter((u) => ids.has(u.id));
  }

  function refreshOptions() {
    const owner = el("newClassTeacher").value, reportSlot = el("reportSlot").value;
    el("newClassTeacher").innerHTML = teachersOptionsHtml(true);
    el("newClassTeacher").value = owner;
    refreshWizardChoices();
    const recorded = new Set(readDB().attendance.map((a) => a.slotId));
    el("reportSlot").innerHTML = getHistorySlots()
      .filter((s) => !s.removed || recorded.has(s.id))
      .map((s) => {
        const c = getClassById(s.classId);
        const t = getUserById(s.teacherId);
        return `<option value="${s.id}">${escapeHtml(c ? c.name : "")} • ${escapeHtml(s.label)} • ${escapeHtml(t ? t.name : "")}${s.removed ? " (removed)" : ""}</option>`;
      })
      .join("");
    if (reportSlot) el("reportSlot").value = reportSlot;
    if (el("reportSlot").selectedIndex < 0) el("reportSlot").selectedIndex = 0;

    const teachers = getUsersByRole("teacher");
    document.querySelector("#teachersTable tbody").innerHTML = teachers
      .map((t) => {
        const dash = getTeacherDashboard(t.id);
        const homerooms = getHomeroomClassesForTeacher(t.id)
          .map((c) => c.name)
          .join(", ");
        return `<tr class="row-clickable" data-teacher-id="${t.id}" tabindex="0"><td>${UI.who(t.name)}</td><td>${escapeHtml(t.email)}</td><td>${escapeHtml(t.subject || "")}</td><td>${escapeHtml(homerooms || "—")}</td><td>${dash.classCount}</td><td>${dash.studentCount}</td></tr>`;
      })
      .join("");

    document.querySelector("#studentsTable tbody").innerHTML = getUsersByRole("student")
      .map((s) => {
        const dash = getStudentDashboard(s.id);
        const r = dash.attendanceRate;
        const rate = r != null ? `<div class="rate-cell"><div class="meter"><i style="--w:${r}%;--c:${UI.colorFor(r)}"></i></div><b>${r}%</b></div>` : "—";
        const cls = formatStudentClassSummary(s.id);
        return `<tr class="row-clickable" data-student-id="${s.id}" tabindex="0"><td>${UI.who(s.name)}</td><td>${escapeHtml(s.email)}</td><td>${escapeHtml(cls.className)}</td><td>${escapeHtml(s.roll || "")}</td><td>${s.faceDescriptor && s.faceDescriptor.length ? '<span class="badge badge-present">Enrolled</span>' : '<span class="badge badge-pending">Pending</span>'}</td><td>${rate}</td></tr>`;
      })
      .join("");

    document.querySelector("#teachersTable tbody").querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => openTeacherDetail(tr.dataset.teacherId));
    });
    document.querySelector("#studentsTable tbody").querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => openStudentDetail(tr.dataset.studentId));
    });

    filterPeople();
    renderClassesList();
  }

  function refreshAdminProfile() {
    const user = currentUser();
    const host = el("adminProfileBox");
    if (!host || !user || typeof AttendifyUI === "undefined") return;
    AttendifyUI.renderUserHero(host, user, {
      role: "admin",
      metaLines: ["<strong>Campus control</strong> Classes, people and reports"],
    });
  }

  function renderAdminOverview() {
    const host = el("adminOverview");
    if (!host) return;
    const dash = getAdminDashboard();
    const db = readDB();
    let present = 0, absent = 0, pending = 0;
    const perClass = {};
    db.attendance.forEach((a) => {
      if (a.status === "pending_review") { pending++; return; }
      const k = (perClass[a.classId] = perClass[a.classId] || [0, 0]);
      k[1]++;
      if (isPresentStatus(a.status)) { present++; k[0]++; } else absent++;
    });
    const today = dateISOToSlotDay(todayISO());
    const load = TIMETABLE_DAYS.map((d) => {
      const n = db.slots.filter((s) => normalizeSlot(s).dayOfWeek === d).length;
      return { label: `${DAY_SHORT[d]} · ${n}`, value: n, tip: `${n} periods`, today: d === today };
    });
    const classRows = db.classes.filter((c) => perClass[c.id]).map((c) => {
      const v = Math.round((perClass[c.id][0] / perClass[c.id][1]) * 100);
      return `<div class="meter-row"><span>${escapeHtml(c.name)}</span><div class="meter"><i style="--w:${v}%;--c:${UI.colorFor(v)}"></i></div><b>${v}%</b></div>`;
    }).join("");
    const enrolled = dash.studentCount - dash.facePending;
    const enrolledPct = dash.studentCount ? Math.round((enrolled / dash.studentCount) * 100) : 0;
    const sessionsList = dash.todaySessionsDetail.length
      ? `<ul class="dash-list scroll">${dash.todaySessionsDetail.map((s) => `<li><span><strong>${escapeHtml(s.className)}</strong> · ${escapeHtml(s.teacherName)}<br><small class="text-muted">${escapeHtml(s.slotLabel)}</small></span><span class="badge ${s.status === "Live" ? "badge-present badge-live" : ""}">${escapeHtml(s.status)}</span></li>`).join("")}</ul>`
      : UI.empty("live", "Quiet so far", "No sessions have started today.");
    const attentionList = dash.lowAttendanceStudents.length
      ? `<ul class="dash-list scroll">${dash.lowAttendanceStudents.map((s) => `<li data-open="${escapeHtml(s.id)}" tabindex="0">${UI.who(s.name)}${s.facePending ? '<span class="badge badge-pending">Face pending</span>' : `<span class="badge badge-absent">${s.rate != null ? s.rate + "%" : "—"}</span>`}</li>`).join("")}</ul>`
      : UI.empty("checkc", "All clear", "No students need attention.");
    UI.render(host,
      conflictBannerHtml() +
      UI.statCardsHtml([
        { label: "Classes", value: dash.classCount },
        { label: "Teachers", value: dash.teacherCount },
        { label: "Students", value: dash.studentCount },
        { label: "Periods", value: dash.periodCount },
        { label: "Live sessions", value: dash.liveNow },
        { label: "Submitted today", value: dash.submittedToday },
      ]) +
      `<div class="dash-grid dash-grid--wide">
        <div class="dash-panel"><h3>${UI.icon("calendar")}Periods across the week</h3>${UI.bars(load, Math.max(1, dash.classCount * SCHOOL_PERIODS.length))}</div>
        <div class="dash-panel"><h3>${UI.icon("chart")}Campus attendance</h3><div class="ring-wrap">${UI.ring(dash.attendanceRate)}${UI.legend([["Present", present, "var(--success)"], ["Absent", absent, "var(--danger)"], ["In review", pending, "var(--warning)"]])}</div>${dash.attendanceRate == null ? '<p class="notice" style="margin-top:16px">The campus rate appears once attendance is recorded.</p>' : ""}</div>
      </div>
      <div class="dash-grid dash-grid--2">
        <div class="dash-panel"><h3>${UI.icon("live")}Today's sessions</h3>${sessionsList}${classRows ? `<h3 style="margin-top:22px">${UI.icon("book")}By class</h3>${classRows}` : ""}</div>
        <div class="dash-panel"><h3>${UI.icon("alert")}Needs attention</h3>
          <div class="meter-row" style="grid-template-columns:auto 1fr auto"><span>Faces enrolled</span><div class="meter"><i style="--w:${enrolledPct}%"></i></div><b>${enrolled}/${dash.studentCount}</b></div>
          <p class="notice" style="margin:4px 0 8px;font-size:12.5px">Students below 75% attendance or without face enrollment.</p>${attentionList}</div>
      </div>`);
  }

  function refreshAll() {
    FX.patch(el("classConflicts"), conflictBannerHtml());
    refreshOptions();
    renderAdminOverview();
    refreshAdminProfile();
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
  el("peopleSearch").addEventListener("input", filterPeople);
  el("classesListTable").addEventListener("click", (e) => {
    const c = e.target.closest("[data-class-id]");
    if (c) openClassDetail(c.dataset.classId);
  });
  el("adminOverview").addEventListener("click", (e) => {
    const li = e.target.closest("[data-open]");
    if (li) openStudentDetail(li.dataset.open);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches(".class-card, tr.row-clickable, [data-open], .timetable-cell[data-period]")) e.target.click();
  });
  FX.commands(() => [
    { label: "Add a user", hint: "Action", icon: "plus", run: () => { setActiveTab("people"); setPeopleSegment("add"); } },
    ...readDB().classes.map((c) => ({ label: c.name, hint: "Class", icon: "book", run: () => openClassDetail(c.id) })),
    ...getUsersByRole("teacher").map((t) => ({ label: t.name, hint: "Teacher · " + t.email, icon: "user", searchOnly: true, run: () => openTeacherDetail(t.id) })),
    ...getUsersByRole("student").map((u) => ({ label: u.name, hint: "Student · " + u.email, icon: "user", searchOnly: true, run: () => openStudentDetail(u.id) })),
  ]);
  el("refreshClassesBtn").addEventListener("click", refreshAll);
  document.addEventListener("click", async (e) => {
    if (!e.target.closest("[data-fix-conflicts]")) return;
    const plan = getScheduleConflictPlan();
    const parts = [];
    const count = (n, one, many) => n && parts.push(`${n} ${n > 1 ? many : one}`);
    count(plan.dropSlots.length, "overlapping period", "overlapping periods");
    count(plan.dropMemberships.length, "clashing class membership", "clashing class memberships");
    count(plan.dropEnrollments.length, "clashing enrollment", "clashing enrollments");
    if (!(await FX.confirm(`This removes ${parts.join(" and ")} across all classes. Recorded attendance is kept.`, { title: "Fix timetable conflicts?", ok: "Fix conflicts", danger: true }))) return;
    resolveScheduleConflicts();
    FX.toast("Timetable conflicts fixed.");
    refreshAll();
    reopenDrawer();
  });
  ["wizDay", "wizStart", "wizEnd"].forEach((id) => el(id).addEventListener("input", refreshWizardChoices));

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
      o.selected = !o.disabled;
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
      FX.toast(e.message, "error", 6000);
    }
  });

  el("uRole").addEventListener("change", () => {
    const r = el("uRole").value;
    el("uStudent").style.display = r === "student" ? "block" : "none";
    el("uTeacher").style.display = r === "teacher" ? "block" : "none";
  });
  el("uRole").dispatchEvent(new Event("change"));
  UserImport.mount(el("userImport"), refreshAll);

  el("createUserBtn").addEventListener("click", async () => {
    const btn = el("createUserBtn");
    if (btn.disabled) return;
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
      btn.disabled = true;
      await createUser({ name, email, password: pass, role, roll, branch, subject });
      el("adminMsg").textContent = "User created.";
      FX.toast(`${name} was added.`);
      ["uName", "uEmail", "uPass", "uRoll", "uBranch", "uSubject"].forEach((id) => (el(id).value = ""));
      refreshAll();
    } catch (e) {
      el("adminMsg").textContent = e.message;
    }
    btn.disabled = false;
  });

  async function loadDemo(replace) {
    const r = await runSeedDemoData(replace);
    if (!r.ok) {
      el("demoMsg").textContent = r.message;
      return;
    }
    refreshAll();
    el("demoMsg").textContent = "Saving demo data to the sync server…";
    const synced = await r.synced;
    el("demoMsg").textContent = synced
      ? "Demo data loaded. Old classes were replaced."
      : "Demo data loaded in this browser, but the sync server did not accept it. Restart npm start (or redeploy the hosted server) and try again.";
  }

  async function confirmReloadDemo() {
    if (await FX.confirm("Replace all classes, slots, sessions, and attendance with demo data? Accounts you added are kept.", { title: "Reload demo data?", ok: "Replace", danger: true })) loadDemo(true);
  }

  el("loadDemoBtn").addEventListener("click", () => {
    if (readDB().demoSeeded) confirmReloadDemo();
    else loadDemo(false);
  });

  el("reloadDemoBtn").addEventListener("click", confirmReloadDemo);

  el("runReport").addEventListener("click", () => {
    const slotId = el("reportSlot").value;
    const date = el("reportDate").value || todayISO();
    const sessions = readDB().sessions.filter((s) => s.slotId === slotId && s.date === date);
    const sessionIds = new Set(sessions.map((s) => s.id));
    const students = reportStudents(slotId, date);
    const attn = getAttendanceForSlotDate(slotId, date).filter(
      (a) => sessionIds.has(a.sessionId) || sessionIds.size === 0
    );
    const tally = { p: 0, a: 0, w: 0 };
    el("reportBody").innerHTML = students
      .map((s) => {
        const rec = attn
          .filter((a) => a.studentId === s.id)
          .sort((a, b) => b.timestamp - a.timestamp)[0];
        if (rec && isPresentStatus(rec.status)) tally.p++; else if (rec && rec.status === "pending_review") tally.w++; else tally.a++;
        return `<tr><td>${UI.who(s.name)}</td><td>${escapeHtml(s.roll || "")}</td><td>${reportStatusBadge(rec)}</td><td>${rec ? rec.verifiedBy || "" : ""}</td><td>${rec ? new Date(rec.timestamp).toLocaleTimeString() : ""}</td></tr>`;
      })
      .join("") || '<tr><td colspan="5">No students are enrolled in this period.</td></tr>';
    const n = students.length;
    const seg = (v, c) => `<i style="--w:${(v / n) * 100}%;--c:${c}"></i>`;
    el("reportSummary").innerHTML = n ? `<div class="meter">${seg(tally.p, "var(--success)")}${seg(tally.w, "var(--warning)")}${seg(tally.a, "var(--danger)")}</div>` + UI.legend([["Present", tally.p, "var(--success)"], ["Pending", tally.w, "var(--warning)"], ["Absent", tally.a, "var(--danger)"]]) : "";
    FX.enter(el("reportSummary")); FX.enter(el("reportBody"));
  });

  el("exportCsv").addEventListener("click", () => {
    const slotId = el("reportSlot").value;
    const date = el("reportDate").value || todayISO();
    const rows = [["Name", "Roll", "Branch", "Status", "VerifiedBy", "FaceScore", "Time"]];
    const students = reportStudents(slotId, date);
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
    FX.toast("Report exported.");
  });

  window.addEventListener("storage", (e) => {
    if (e.key !== "attendify_last_update") return;
    refreshAll();
    const idle = !cellPopoverCtx && !el("drawerBody").contains(document.activeElement);
    if (idle && drawerContext) reopenDrawer();
  });

  if (typeof wireThemeToggle === "function") wireThemeToggle();

  refreshAll();
  el("reportDate").value = todayISO();
  parseHash();
})();