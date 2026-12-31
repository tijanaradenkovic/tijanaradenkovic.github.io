// Calendar calculations shared by the browser and the Node tests. Planner dates are
// local YYYY-MM-DD values. Only a timed event can end at midnight on the next date.
const PlannerSchedule = (() => {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const clock = n => pad(Math.floor(n / 60)) + ':' + pad(n % 60);
  const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const localDate = d => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
  const localTime = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
  const shift = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

  function datesInView(date, view) {
    if (view === 'day') return [date];
    const monday = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
    return Array.from({length: 7}, (_, i) => shift(date, i - monday));
  }

  function navigate(date, view, step) {
    if (view !== 'month') return shift(date, step * (view === 'day' ? 1 : 7));
    const d = new Date(date + 'T00:00:00Z');
    const day = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + step + 1, 0);
    d.setUTCDate(Math.min(day, d.getUTCDate()));
    return d.toISOString().slice(0, 10);
  }

  // Clip a single occurrence to the displayed day, omitting an empty last slice.
  function slice(v, offset, span) {
    const start = offset ? 0 : minutes(v.tstart);
    let end = offset < span ? 1440 : v.tend ? minutes(v.tend) : Math.min(start + 60, 1440);
    if (offset && !end) return null;
    if (end <= start) end = Math.min(start + 60, 1440);
    // Long conference spans belong in the header so the grid stays clickable.
    const banner = span > 1 || (span === 1 && (!v.tend || v.tend >= v.tstart));
    const label = banner ? (!offset ? 'From ' + v.tstart : offset === span && v.tend ? 'Until ' + v.tend : 'Ongoing')
      : clock(start) + '–' + clock(end);
    return {start, end, label, banner};
  }

  // Split each connected group of overlapping blocks into as few lanes as possible.
  // Use real endpoints so short talks and breaks never create false overlaps.
  function layout(items) {
    const blocks = items.map(item => {
      const {start, end} = item.slot;
      return {item, top:start, bottom:end};
    }).sort((a, b) => a.top - b.top || b.bottom - a.bottom);
    let group = [], ends = [], until = 0;
    function finish() {
      group.forEach(block => { block.columns = ends.length; });
      group = [];
      ends = [];
    }
    for (const b of blocks) {
      if (b.top >= until) finish();
      const available = ends.findIndex(end => end <= b.top);
      b.column = available < 0 ? ends.length : available;
      ends[b.column] = b.bottom;
      group.push(b);
      until = Math.max(until, b.bottom);
    }
    finish();
    return blocks;
  }

  // Treat the numbers in a named time zone as wall time. Re-evaluate the offset
  // at the candidate instant for dates on either side of a daylight saving change.
  function instant(parts, zone, formats) {
    if (!zone) return new Date(...parts);
    const target = Date.UTC(...parts);
    if (zone === 'UTC') return new Date(target);
    if (!formats.has(zone)) {
      try {
        formats.set(zone, new Intl.DateTimeFormat('en-GB', {
          timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
        }));
      } catch { throw new Error('Unrecognised time zone: ' + zone); }
    }
    let ms = target;
    for (let i = 0; i < 4; i++) {
      const p = {};
      for (const {type, value} of formats.get(zone).formatToParts(ms)) p[type] = Number(value);
      const delta = target - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      if (!delta) return new Date(ms);
      ms += delta;
    }
    throw new Error('Nonexistent local time in ' + zone);
  }

  function readDate(field, zone, formats) {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/i.exec(field.value.trim());
    if (!m) throw new Error('Invalid date or time');
    const date = m[1] + '-' + m[2] + '-' + m[3];
    const parts = [+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)];
    if (+m[1] < 1000 || +m[1] > 9998 || parts[3] > 23 || parts[4] > 59 || parts[5] > 59 ||
        new Date(Date.UTC(...parts)).toISOString().slice(0, 10) !== date) throw new Error('Invalid date or time');
    if (!m[4]) return {allDay:true, date};
    const tz = m[7] ? 'UTC' : field.zone || zone;
    const time = instant(parts, tz, formats);
    return {date:localDate(time), time, zone:tz, allDay:false, parts};
  }

  function durationEnd(first, value, formats) {
    const m = /^\+?P(?:(\d+)W|(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?)$/i.exec(value);
    if (!m) throw new Error('Invalid duration');
    const days = +(m[1] || 0) * 7 + +(m[2] || 0);
    const seconds = +(m[3] || 0) * 3600 + +(m[4] || 0) * 60 + +(m[5] || 0);
    if ((!days && !seconds) || days > 36500 || seconds > 3153600000 || (first.allDay && seconds))
      throw new Error('Invalid duration');
    if (first.allDay) return {date:shift(first.date, days), allDay:true};
    const parts = first.parts.slice();
    parts[2] += days;
    const time = new Date(instant(parts, first.zone, formats).getTime() + seconds * 1000);
    return {date:localDate(time), time, allDay:false};
  }

  function unescapeText(value) {
    return value.replace(/\\([nN,;\\])/g, (_, c) => /[nN]/.test(c) ? '\n' : c).trim();
  }

  function readEvent(fields, zone, formats) {
    const text = key => unescapeText(fields[key]?.value || '');
    if (text('STATUS').toUpperCase() === 'CANCELLED') throw new Error('Cancelled');
    if (!fields.DTSTART) throw new Error('Missing start');
    if (fields.RRULE || fields.RDATE) throw new Error('Recurring series require individual dates');
    const start = readDate(fields.DTSTART, zone, formats);
    const fallback = start.allDay ? 'P1D' : 'PT1H';
    const end = fields.DTEND ? readDate(fields.DTEND, start.zone, formats)
      : durationEnd(start, text('DURATION') || fallback, formats);
    if (start.allDay !== end.allDay || (start.allDay ? end.date <= start.date : end.time <= start.time))
      throw new Error('Invalid end');
    const last = start.allDay ? shift(end.date, -1) : end.date;
    const uid = text('UID');
    const event = {
      name:text('SUMMARY') || 'Untitled event', place:text('LOCATION'), description:text('DESCRIPTION'),
      note:/^https?:\/\/[^\s]+$/i.test(text('URL')) ? text('URL') : '',
      start:start.date, end:last === start.date ? '' : last,
      tstart:start.allDay ? '' : localTime(start.time), tend:start.allDay ? '' : localTime(end.time),
      icsKey:uid ? JSON.stringify([uid, text('RECURRENCE-ID')]) : ''
    };
    if (last.length !== 10 || (!start.allDay && !event.end && event.tend <= event.tstart))
      throw new Error('Time range cannot be displayed to the minute');
    return event;
  }

  // Conference programmes sometimes describe repeated sessions with one rule.
  // Expand bounded daily and weekly series in their original wall time, so that
  // each session can be selected independently. Reject unsupported rules as a unit.
  function readSeries(fields, zone, formats, overrides, budget) {
    if (!fields.RRULE) return [readEvent(fields, zone, formats)];
    const rule = Object.fromEntries(fields.RRULE.value.toUpperCase().split(';').map(x => x.split('=')));
    const interval = Number(rule.INTERVAL || 1);
    const count = Number(rule.COUNT || 0);
    const start = fields.DTSTART?.value.trim();
    const day = start?.slice(0, 8).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
    const weekday = ['SU','MO','TU','WE','TH','FR','SA'][new Date(day + 'T00:00:00Z').getUTCDay()];
    if (!start || !['DAILY','WEEKLY'].includes(rule.FREQ) ||
        Object.keys(rule).some(k => !['FREQ','INTERVAL','COUNT','UNTIL','BYDAY','WKST'].includes(k)) ||
        (rule.BYDAY && (rule.FREQ !== 'WEEKLY' || rule.BYDAY !== weekday)) ||
        !Number.isInteger(interval) || interval < 1 || interval > 366 ||
        !Number.isInteger(count) || count < 0 || (!count && !rule.UNTIL)) {
      throw new Error('Unsupported or open-ended recurrence');
    }
    const step = interval * (rule.FREQ === 'DAILY' ? 1 : 7);
    const until = rule.UNTIL && readDate({value:rule.UNTIL}, fields.DTSTART.zone || zone, formats);
    const excluded = new Set((fields.EXDATE || []).flatMap(field => field.value.split(',').map(value => {
      const dt = readDate({...field, value}, fields.DTSTART.zone || zone, formats);
      return dt.allDay ? dt.date : dt.time.getTime();
    })));
    const rows = [];
    function advance(field, n) {
      const date = field.value.slice(0, 8).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
      return {...field, value:shift(date, step * n).replace(/-/g, '') + field.value.slice(8)};
    }
    for (let n = 0; !count || n < count; n++) {
      const dt = advance(fields.DTSTART, n);
      const begin = readDate(dt, zone, formats);
      if (until && !until.allDay && begin.allDay) throw new Error('Invalid recurrence end');
      if (until && (until.allDay ? dt.value.slice(0,8) > rule.UNTIL : begin.time > until.time)) break;
      if (n >= 366 || n >= budget) throw new Error('Series too large');
      const original = JSON.stringify([fields.UID?.value, dt.value]);
      if (overrides.has(original) || excluded.has(begin.date) || excluded.has(begin.time?.getTime())) continue;
      const occurrence = {...fields, RRULE:null, DTSTART:dt, 'RECURRENCE-ID':dt};
      if (fields.DTEND) occurrence.DTEND = advance(fields.DTEND, n);
      rows.push(readEvent(occurrence, zone, formats));
    }
    return rows;
  }

  function parseICS(input) {
    const queued = [], overrides = new Set();
    const events = [], skipped = new Map(), formats = new Map();
    const lines = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    let current = null, nested = 0, zone = '', cancelled = false;
    function skip(reason) { skipped.set(reason, (skipped.get(reason) || 0) + 1); }
    for (const line of lines) {
      const tag = line.trim().toUpperCase();
      if (tag === 'BEGIN:VCALENDAR') { zone = ''; cancelled = false; continue; }
      if (tag === 'BEGIN:VEVENT') { current = Object.create(null); nested = 0; continue; }
      if (!current) {
        if (tag.startsWith('X-WR-TIMEZONE:')) zone = line.slice(line.indexOf(':') + 1).trim();
        if (tag === 'METHOD:CANCEL') cancelled = true;
        continue;
      }
      if (tag === 'END:VEVENT') {
        if (current.UID && current['RECURRENCE-ID']) {
          overrides.add(JSON.stringify([current.UID.value, current['RECURRENCE-ID'].value]));
        }
        if (cancelled) skip('Cancelled');
        else queued.push({fields:current, zone});
        current = null;
        continue;
      }
      if (tag.startsWith('BEGIN:')) { nested++; continue; }
      if (tag.startsWith('END:')) { nested--; continue; }
      if (nested) continue; // e.g. VALARM has its own DESCRIPTION
      const i = line.indexOf(':');
      if (i < 0) continue;
      const head = line.slice(0, i);
      const tz = /;TZID=(?:"([^"]+)"|([^;]+))/i.exec(head);
      const key = head.split(';')[0].toUpperCase();
      const field = {value:line.slice(i + 1), zone:tz && (tz[1] || tz[2])};
      if (key === 'EXDATE') (current.EXDATE ||= []).push(field);
      else current[key] = field;
    }
    if (current) skip('Incomplete event');
    for (const {fields, zone} of queued) {
      try {
        if (events.length >= 5000) { skip('Preview limited to 5,000 events'); continue; }
        events.push(...readSeries(fields, zone, formats, overrides, 5000 - events.length));
      } catch (e) { skip(e.message); }
    }
    events.sort((a, b) => (a.start + a.tstart).localeCompare(b.start + b.tstart));
    return {events, skipped};
  }

  function uniqueEvents(events, saved) {
    const known = new Set(), slots = new Set(), exported = new Set();
    function key(v) { return JSON.stringify([v.name, v.start, v.end || '', v.tstart || '', v.tend || '', v.place || '']); }
    function remember(v) {
      if (v.icsKey) known.add(v.icsKey);
      slots.add(key(v));
      if (v.id) exported.add('vs-' + v.id + '@academic-planner');
    }
    saved.forEach(remember);
    return events.filter(v => {
      if (v.icsKey ? known.has(v.icsKey) : slots.has(key(v))) return false;
      if (v.icsKey && exported.has(JSON.parse(v.icsKey)[0])) return false;
      remember(v);
      return true;
    });
  }

  return {clock, minutes, datesInView, navigate, slice, layout, parseICS, uniqueEvents};
})();
if (typeof module !== 'undefined') module.exports = PlannerSchedule;
