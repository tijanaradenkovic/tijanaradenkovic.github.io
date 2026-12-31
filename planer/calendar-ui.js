// UI for the planner's existing visits, talks, deadlines, notes and tasks.
// Loaded before the inline planner script. init() runs once its model is ready.
const PlannerCalendar = (() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const schedule = PlannerSchedule;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time';
  const stamp = (day, options) => new Date(day + 'T12:00:00').toLocaleDateString('en-GB', options);
  const dateLabel = day => stamp(day, {day:'numeric', month:'short', year:'numeric'});
  const hidden = new Set();
  const entries = day => calEntries(day).filter(item => !hidden.has(item.cat));
  let view = 'month', visibleRange = '', revealTime = null;
  let grid, editor, form, importer;

  function setView(mode, day = SELDAY) {
    if (!day || day < '1000-01-01' || day > '9998-12-31') return;
    view = mode;
    SELDAY = day;
    byId('cal-message').textContent = '';
    renderCal();
  }

  function monthHTML() {
    const month = SELDAY.slice(0, 7);
    const first = schedule.datesInView(month + '-01', 'week')[0];
    byId('ml').textContent = stamp(SELDAY, {month:'long',year:'numeric'});
    let html = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => `<div class="h">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const day = addDays(first, i), items = entries(day);
      const classes = ['d', day === today ? 'today' : '', day.startsWith(month) ? '' : 'x', day === SELDAY ? 'sel' : ''];
      html += `<div class="${classes.join(' ')}" data-day="${day}">
        <div class="cal-cell-head"><button data-day="${day}" aria-label="${dateLabel(day)}">${Number(day.slice(-2))}</button>
        <button data-slot="${day}" data-minute="540" aria-label="Add event on ${dateLabel(day)}">+</button></div>`;
      html += items.slice(0, 3).map(e => `<button class="ev k-${e.cat}" data-open="${esc(e.open)}" title="${esc(e.tip)}">${e.icon}${esc(e.text)}</button>`).join('');
      if (items.length > 3) html += `<button class="cal-overflow" data-focus-day="${day}">+${items.length - 3} more</button>`;
      html += '</div>';
    }
    return html;
  }

  function timeColumn(day, blocks) {
    let html = `<div class="cal-column${day === today ? ' is-today' : ''}">`;
    for (let i = 0; i < 1440; i += 30) {
      const time = schedule.clock(i);
      html += `<button class="cal-slot" data-slot="${day}" data-minute="${i}" aria-label="Add event on ${day} at ${time}" title="Add at ${time}"><span>+ ${time}</span></button>`;
    }
    for (const {item, top, bottom, column, columns} of blocks) {
      const {slot, visit} = item;
      const style = `top:${top / 14.4}%;height:${(bottom - top) / 14.4}%;left:${column * 98 / columns}%;width:${98 / columns}%;--ink:var(--k-${item.cat})`;
      html += `<button class="cal-block${bottom - top < 26 ? ' compact' : ''}" style="${style};--lines:${Math.max(1,Math.floor(((bottom-top)*1.3-7)/15.4)-1)}" data-open="${esc(item.open)}" aria-label="${esc(item.tip)}" title="${esc(item.tip)}">
        <span><b>${esc(visit.name)}</b> <span class="cal-time">${slot.label}</span>${visit.place && bottom - top >= 45 ? '<span class="cal-place">' + esc(visit.place) + '</span>' : ''}</span></button>`;
    }
    if (day === today) {
      const now = new Date();
      html += `<div class="cal-now" aria-hidden="true" style="top:${(now.getHours() * 60 + now.getMinutes()) / 14.4}%"></div>`;
    }
    return html + '</div>';
  }

  function timeHTML(days) {
    const first = days[0], last = days[days.length - 1];
    const left = stamp(first, {day:'numeric', month:'short', year:first.slice(0,4) === last.slice(0,4) ? undefined : 'numeric'});
    byId('ml').textContent = view === 'week' ? left + ' – ' + dateLabel(last)
      : stamp(first, {weekday:'long', day:'numeric', month:'long', year:'numeric'});
    let headers = '<div class="cal-corner">Time</div>', allDay = '<div class="cal-corner">All day</div>';
    let body = '<div class="cal-axis">';
    for (let i = 0; i < 24; i++) body += `<div>${schedule.clock(i * 60)}</div>`;
    body += '</div>';
    let earliest = Infinity;
    const widths = [];
    for (const day of days) {
      const items = entries(day);
      const blocks = schedule.layout(items.filter(e => e.slot && !e.slot.banner));
      const all = items.filter(e => !e.slot || e.slot.banner);
      const maxLanes = blocks.reduce((n, b) => Math.max(n, b.columns), 1);
      widths.push(Math.max(100, maxLanes * 86));
      if (blocks.length) earliest = Math.min(earliest, blocks[0].top);
      const classes = (day === today ? ' is-today' : '') + (day === SELDAY ? ' is-selected' : '');
      headers += `<button class="cal-day-title${classes}" data-focus-day="${day}" title="Open day view">${stamp(day,{weekday:'short'})} <b>${Number(day.slice(-2))}</b></button>`;
      allDay += `<div class="cal-allday">${all.map(e => `<button class="ev k-${e.cat}" title="${esc(e.tip)}" data-open="${esc(e.open)}">${e.slot ? '<b>' + esc(e.slot.label) + '</b>' + esc(e.visit.name) : esc(e.text)}</button>`).join('')}
        <button class="cal-all-add" data-slot="${day}" aria-label="Add all-day event on ${day}">+</button></div>`;
      body += timeColumn(day, blocks);
    }
    const tracks = widths.map(w => `minmax(${w}px, 1fr)`).join(' ');
    const width = widths.reduce((a,b) => a+b, 0);
    const html = `<div class="cal-table ${view}" style="--tracks:${tracks};min-width:calc(var(--axis) + ${width}px)">
      <div class="cal-head"><div class="cal-line">${headers}</div><div class="cal-line">${allDay}</div></div>
      <div class="cal-line cal-hours">${body}</div></div>`;
    return {html, earliest:Number.isFinite(earliest) ? earliest : 540};
  }

  function renderCalendar() {
    if (byId('kalendar').classList.contains('hide')) return;
    byId('cal-date').value = SELDAY;
    document.querySelectorAll('#kalendar [data-view]').forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.view === view));
    grid.className = view === 'month' ? 'cal' : 'cal-scroll';
    byId('cal-hint').textContent = view === 'month'
      ? 'Select a date for its agenda, or use + to add an event.'
      : 'Select a time to add an event. Times in ' + zone + (view === 'week' ? ' · Select a date to open the day.' : '.');
    if (view === 'month') {
      grid.innerHTML = monthHTML();
      visibleRange = '';
    } else {
      const days = schedule.datesInView(SELDAY, view), range = days.join();
      const previous = {top:grid.scrollTop, left:grid.scrollLeft};
      const {html, earliest} = timeHTML(days);
      grid.innerHTML = html;
      grid.style.setProperty('--header', grid.querySelector('.cal-head').offsetHeight + 'px');
      if (visibleRange !== range || revealTime !== null) {
        const height = grid.querySelector('.cal-hours').offsetHeight;
        grid.scrollTop = Math.max(0, (revealTime ?? earliest) - 60) * height / 1440;
        const selected = grid.querySelector('.is-selected');
        if (selected) grid.scrollLeft = selected.offsetLeft - (grid.clientWidth - selected.offsetWidth) / 2;
      } else {
        grid.scrollTop = previous.top;
        grid.scrollLeft = previous.left;
      }
      visibleRange = range;
    }
    revealTime = null;
    renderDay();
  }

  let editing = null, account, previousStart;
  function showLink() {
    const link = byId('cal-url'), value = form.elements.note.value.trim();
    link.hidden = !/^https?:\/\/[^\s]+$/i.test(value);
    if (!link.hidden) link.href = value;
    else link.removeAttribute('href');
  }

  function toggleTime() {
    for (const input of [form.elements.tstart, form.elements.tend]) {
      input.disabled = form.elements.allDay.checked;
      input.parentElement.hidden = input.disabled;
    }
  }

  function edit(day, minute, event = null) {
    const f = form.elements;
    editing = event;
    account = STORE_KEY;
    form.reset();
    const start = event?.start || day;
    const from = event?.tstart ? schedule.minutes(event.tstart) : minute ?? 540;
    const to = from + 60;
    previousStart = f.start.value = start;
    f.end.value = event?.end || (to >= 1440 && !event?.tend ? nextDay(start) : start);
    f.tstart.value = schedule.clock(from);
    f.tend.value = event?.tend || schedule.clock(to % 1440);
    f.allDay.checked = event ? !event.tstart : minute == null;
    f.kind.innerHTML = opts(SK, event?.kind || 'Meeting');
    for (const field of ['name','place','note','description']) f[field].value = event?.[field] || '';
    byId('edit-heading').textContent = event ? 'Edit event' : 'New event';
    byId('cal-existing').hidden = !event;
    byId('cal-delete').textContent = 'Delete';
    byId('cal-zone').textContent = zone;
    byId('cal-error').textContent = '';
    toggleTime();
    showLink();
    editor.showModal();
    f.name.setSelectionRange(0,0);
  }

  function openEntry(route) {
    const [tab, id] = route.split('|');
    const v = tab === 'visits' && S.visits.find(v => v.id === id);
    if (v && !(v.rep && v.rep.every)) edit(v.start, null, v);
    else openFromStr(route);
  }

  function persist(changed, error) {
    if (account !== STORE_KEY || (editing && !S.visits.includes(editing))) {
      error.textContent = 'The planner changed. Close this window and try again.';
      return false;
    }
    if (new TextEncoder().encode(JSON.stringify(changed)).length > 900000) {
      error.textContent = 'Not enough planner space. Choose fewer sessions or remove old events.';
      return false;
    }
    const before = S.visits;
    S.visits = changed;
    if (!save(true)) {
      S.visits = before;
      error.textContent = 'Could not save in this browser. Check the available storage and try again.';
      return false;
    }
    return true;
  }

  function reveal(v, message) {
    SELDAY = v.start;
    const category = v.kind === 'Conference session' ? 'conf' : 'sem';
    hidden.delete(category);
    const label = byId('legend').querySelector('[data-cat="' + category + '"]');
    label.classList.remove('off');
    label.setAttribute('aria-pressed', 'true');
    if (v.tstart && (!v.end || !schedule.slice(v, 0, spanLen(v)).banner)) revealTime = schedule.minutes(v.tstart);
    render();
    byId('cal-message').textContent = message;
  }

  function submit(e) {
    e.preventDefault();
    const f = form.elements, error = byId('cal-error');
    const data = Object.fromEntries(new FormData(form));
    delete data.allDay;
    data.name = data.name.trim();
    if (!data.name) { error.textContent = 'Enter a title.'; f.name.focus(); return; }
    if (f.allDay.checked) data.tstart = data.tend = '';
    if (data.end < data.start || (data.start === data.end && data.tstart && data.tend <= data.tstart)) {
      error.textContent = 'End must be after start. For an overnight event choose the next date.';
      return;
    }
    if (data.start === data.end) data.end = '';
    const v = {...(editing || {id:uid(), status:'Planned', tasks:[]}), ...data};
    const changed = editing ? S.visits.map(item => item === editing ? v : item) : S.visits.concat(v);
    if (!persist(changed, error)) return;
    editor.close();
    reveal(v, editing ? 'Event updated.' : 'Event added.');
  }

  function remove() {
    const btn = byId('cal-delete');
    if (!editing) return;
    if (btn.textContent === 'Delete') { btn.textContent = 'Click again to delete'; return; }
    if (!persist(S.visits.filter(v => v !== editing), byId('cal-error'))) return;
    editor.close();
    render();
    byId('cal-message').textContent = 'Event deleted.';
  }

  let pending = [], request = 0;
  const report = () => byId('cal-report');
  function resetPreview() {
    pending = [];
    byId('cal-confirm').disabled = true;
    byId('cal-preview').hidden = true;
    byId('cal-only').hidden = true;
    byId('cal-rows').replaceChildren();
    byId('cal-search').value = '';
    report().textContent = '';
    return ++request;
  }

  function importDialog() {
    editing = null;
    account = STORE_KEY;
    resetPreview();
    byId('cal-file').value = byId('cal-text').value = '';
    byId('cal-paste').open = false;
    byId('import-info').textContent = 'Each event is saved separately under Lectures & Seminars as a conference session. Times are converted to ' + zone + ' when imported. Events already imported are skipped. A timed event without an end or duration gets one hour.';
    importer.showModal();
  }

  function countSelected() {
    const n = pending.filter(row => row.checked).length;
    byId('cal-count').textContent = n + ' of ' + pending.length + ' selected';
    byId('cal-confirm').disabled = !n;
  }

  function preview(text) {
    resetPreview();
    if (text.length > 5 * 1024 * 1024) { report().textContent = 'Choose a calendar up to 5 MB.'; return; }
    const {events, skipped} = schedule.parseICS(text);
    const fresh = schedule.uniqueEvents(events, S.visits);
    const summary = [];
    if (!events.length && !skipped.size) summary.push('No events found. Choose an iCalendar file with VEVENT entries.');
    if (fresh.length) summary.push('New events: ' + fresh.length + '.');
    if (events.length > fresh.length) summary.push('Already imported or repeated: ' + (events.length - fresh.length) + '.');
    if (skipped.size) summary.push('Skipped: ' + Array.from(skipped, ([reason, n]) => reason + ' (' + n + ')').join(', ') + '.');
    if (fresh.length === 1 && fresh[0].end) summary.push('This is one multi-day event. Individual talks need separate entries in the file.');
    report().textContent = summary.join(' ');
    if (!fresh.length) return;
    byId('cal-preview').hidden = false;
    byId('cal-rows').scrollTop = 0;
    byId('cal-rows').innerHTML = fresh.map((v, i) => {
      const period = dateLabel(v.start) + ' ' + (v.tstart || '· All day') + (v.end || v.tend ? ' – ' : '') +
        (v.end ? dateLabel(v.end) + ' ' : '') + v.tend;
      return `<label class="cal-pick"><input type="checkbox" checked value="${i}">
        <span><b>${esc(v.name)}</b><small>${esc(period)}${v.place ? ' · ' + esc(v.place) : ''}</small></span></label>`;
    }).join('');
    pending = [...byId('cal-rows').querySelectorAll('input')].map((box, i) => ({
      box, event:fresh[i], get checked() { return box.checked; },
      search:[fresh[i].name, fresh[i].place, fresh[i].description, fresh[i].start].join(' ').toLowerCase()
    }));
    countSelected();
  }

  async function readFile() {
    const file = byId('cal-file').files[0];
    if (!file) return;
    const token = resetPreview();
    if (file.size > 5 * 1024 * 1024) { report().textContent = 'Choose a calendar file up to 5 MB.'; return; }
    report().textContent = 'Reading calendar…';
    try {
      const text = await file.text();
      if (token === request && importer.open) preview(text);
    } catch { if (token === request) report().textContent = 'Could not read this file.'; }
  }

  function confirmImport() {
    const selected = pending.filter(row => row.checked).map(row => row.event);
    const additions = schedule.uniqueEvents(selected, S.visits).map((v, i) => ({
      ...v, id:uid() + '-' + i, kind:'Conference session', status:'Planned', tasks:[]
    }));
    if (!additions.length) { report().textContent = 'No new events selected.'; return; }
    if (!persist(S.visits.concat(additions), report())) return;
    importer.close();
    view = 'week';
    reveal(additions[0], 'Imported ' + additions.length + (additions.length === 1 ? ' event.' : ' events.'));
    grid.scrollIntoView({block:'nearest'});
  }

  function clickCalendar(e) {
    const target = e.target.closest('[data-open],[data-slot],[data-focus-day],[data-day],[data-add-event],[data-show-day]');
    if (!target) return;
    const d = target.dataset;
    if (d.open && d.label === 'Task') openFromStr(d.open);
    else if (d.open) openEntry(d.open);
    else if (d.slot) edit(d.slot, d.minute === undefined ? null : Number(d.minute));
    else if (d.addEvent !== undefined) edit(SELDAY, 540);
    else if (d.focusDay || d.showDay !== undefined) {
      setView('day', d.focusDay || SELDAY);
      grid.scrollIntoView({block:'nearest'});
    } else if (d.day) {
      setView('month', d.day);
      byId('dayp').scrollIntoView({block:'nearest'});
    }
  }

  function init() {
    grid = byId('cal');
    editor = byId('cal-editor');
    form = byId('cal-form');
    importer = byId('cal-importer');
    document.querySelectorAll('#kalendar [data-view]').forEach(btn => btn.onclick = () => setView(btn.dataset.view));
    byId('cal-today').onclick = () => { today = iso(new Date()); visibleRange = ''; setView(view, today); };
    byId('pm').onclick = () => setView(view, schedule.navigate(SELDAY, view, -1));
    byId('nm').onclick = () => setView(view, schedule.navigate(SELDAY, view, 1));
    byId('cal-date').onchange = e => {
      if (e.target.validity.valid && e.target.value) { visibleRange = ''; setView(view, e.target.value); }
      else e.target.value = SELDAY;
    };
    byId('legend').onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.target.click(); }
    };
    byId('legend').onclick = e => {
      const label = e.target.closest('[data-cat]');
      if (!label) return;
      const cat = label.dataset.cat;
      if (label.classList.toggle('off')) hidden.add(cat);
      else hidden.delete(cat);
      label.setAttribute('aria-pressed', !hidden.has(cat));
      renderCal();
    };
    byId('dayp').onclick = grid.onclick = clickCalendar;
    byId('cal-new').onclick = () => edit(SELDAY, 540);
    document.querySelectorAll('.cal-dialog [data-close]').forEach(btn => btn.onclick = () => btn.closest('dialog').close());
    form.onsubmit = submit;
    form.elements.allDay.onchange = toggleTime;
    form.elements.note.oninput = showLink;
    form.elements.start.onchange = () => {
      const f = form.elements;
      if (!f.start.value) return;
      if (f.end.value === previousStart || f.end.value < f.start.value) f.end.value = f.start.value;
      previousStart = f.start.value;
    };
    byId('cal-delete').onclick = remove;
    byId('cal-more').onclick = () => {
      editor.close();
      OPEN['ev' + editing.id] = true;
      openItem('visits', editing.id);
    };
    byId('cal-import').onclick = importDialog;
    byId('import-programme').onclick = () => { showTab('kalendar'); importDialog(); };
    byId('impprev').addEventListener('click', e => {
      if (!e.target.closest('[data-programme]') || !IMP) return;
      showTab('kalendar');
      importDialog();
      preview(IMP.sourceText);
    });
    byId('cal-file').onchange = readFile;
    byId('cal-read').onclick = () => preview(byId('cal-text').value);
    byId('cal-rows').onchange = countSelected;
    byId('cal-search').oninput = e => {
      const q = e.target.value.trim().toLowerCase();
      byId('cal-only').hidden = !q;
      pending.forEach(row => row.box.parentElement.hidden = !row.search.includes(q));
    };
    byId('cal-only').onclick = () => {
      for (const row of pending) row.box.checked = !row.box.parentElement.hidden;
      countSelected();
    };
    for (const id of ['cal-select','cal-clear']) {
      byId(id).onclick = () => {
        for (const row of pending) if (!row.box.parentElement.hidden) row.box.checked = id === 'cal-select';
        countSelected();
      };
    }
    byId('cal-confirm').onclick = confirmImport;
    importer.onclose = resetPreview;
    setInterval(() => {
      if (byId('kalendar').classList.contains('hide')) return;
      const now = new Date();
      if (today !== iso(now)) { today = iso(now); renderCal(); }
      const marker = grid.querySelector('.cal-now');
      if (marker) marker.style.top = (now.getHours() * 60 + now.getMinutes()) / 14.4 + '%';
    }, 60000);
  }

  return {init, entries, render:renderCalendar};
})();
