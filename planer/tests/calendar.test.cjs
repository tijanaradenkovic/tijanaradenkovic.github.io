const test = require('node:test');
const assert = require('node:assert/strict');
process.env.TZ = 'Europe/Athens';
const {parseICS, uniqueEvents, datesInView, navigate, slice, layout} = require('../calendar.js');

const event = (...lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
const calendar = (...lines) => ['\uFEFFBEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join('\r\n');

test('converts named zones and UTC, unwraps fields and ignores nested alarms', () => {
  const {events, skipped} = parseICS(calendar(
    event('UID:s2', 'DTSTART:20270107T113000Z', 'DURATION:PT35M', 'SUMMARY:Lunch'),
    event('UID:s1', 'DTSTART;TZID="Europe/Budapest":20270107T090000',
      'DTEND;TZID=Europe/Budapest:20270107T104500', 'SUMMARY:Gravity\\, geometry and ',
      ' AI', 'LOCATION:Room A\\; East', 'URL:https://example.org/programme?q=1',
      'DESCRIPTION:speaker\\nquestion', 'BEGIN:VALARM', 'DESCRIPTION:Alarm', 'END:VALARM')
  ));
  assert.equal(skipped.size, 0);
  assert.deepEqual(events.map(e => [e.name,e.start,e.tstart,e.tend]), [
    ['Gravity, geometry and AI', '2027-01-07', '10:00', '11:45'],
    ['Lunch', '2027-01-07', '13:30', '14:05']
  ]);
  assert.equal(events[0].place, 'Room A; East');
  assert.equal(events[0].note, 'https://example.org/programme?q=1');
  assert.equal(events[0].description, 'speaker\nquestion');
});

test('winter and summer, floating times, rollover, and source time zone default', () => {
  const {events} = parseICS(calendar(
    event('DTSTART:20270107T233000Z'),
    event('DTSTART:20270707T233000Z'),
    event('DTSTART:20270709T233000'),
    'X-WR-TIMEZONE:America/New_York',
    event('DTSTART:20270710T090000', 'DURATION:PT1H30M')
  ));
  assert.deepEqual(events.map(e => [e.start,e.tstart,e.end,e.tend]), [
    ['2027-01-08','01:30','','02:30'], ['2027-07-08','02:30','','03:30'],
    ['2027-07-09','23:30','2027-07-10','00:30'], ['2027-07-10','16:00','','17:30']
  ]);
});

test('all-day DTEND is exclusive and all-day dates do not shift by zone', () => {
  const {events} = parseICS(calendar('X-WR-TIMEZONE:Pacific/Honolulu',
    event('DTSTART;VALUE=DATE:20270106', 'DTEND;VALUE=DATE:20270109'),
    event('DTSTART:20270110', 'DURATION:P1D'), event('DTSTART:20270111')
  ));
  assert.deepEqual(events.map(e => [e.start,e.end,e.tstart,e.tend]), [
    ['2027-01-06','2027-01-08','',''], ['2027-01-10','','',''], ['2027-01-11','','','']
  ]);
});

test('preserves one multi-day event, separating it from overnight sessions', () => {
  const {events:[span, overnight]} = parseICS(calendar(
    event('DTSTART;TZID=Europe/Athens:20270106T090000','DTEND;TZID=Europe/Athens:20270108T190000'),
    event('DTSTART:20270110T234500','DTEND:20270111T001500')
  ));
  assert.deepEqual([0,1,2].map(n => slice(span,n,2).label), ['From 09:00','Ongoing','Until 19:00']);
  assert.equal(slice(span,1,2).banner,true);
  assert.equal(slice(overnight,0,1).label,'23:45–24:00');
  assert.equal(slice(overnight,1,1).label,'00:00–00:15');
  assert.equal(slice({...overnight,tend:'00:00'},1,1),null);
});

test('duplicate files, changed UID details, exception IDs and missing UIDs', () => {
  const row = event('DTSTART:20270107T100000','UID:same');
  const simple = event('DTSTART:20270108T100000','SUMMARY:Seminar');
  const {events} = parseICS(calendar(row, row, simple, simple,
    event('DTSTART:20270109T100000','UID:same','RECURRENCE-ID:20270109T090000')));
  const filtered = uniqueEvents(events, []);
  assert.equal(filtered.length, 3);
  assert.deepEqual(uniqueEvents(events, filtered), []);
  assert.deepEqual(uniqueEvents([filtered[0]], [{...filtered[0],name:'Edited name'}]), []);
  const exported = parseICS(calendar(event('DTSTART:20270107T100000','UID:vs-abc@academic-planner'))).events;
  assert.deepEqual(uniqueEvents(exported, [{id:'abc'}]), []);
});

test('bad entries, unknown time zones and cancellations are reported without dropping other talks', () => {
  const {events, skipped} = parseICS(calendar(
    event('SUMMARY:No date'),event('DTSTART:20270229'),event('DTSTART:20270107T250000'),
    event('DTSTART;TZID=Unknown/City:20270107T150000'),
    event('DTSTART:20270107T150000','DTEND:20270107T140000'),
    event('DTSTART:20270107','STATUS:CANCELLED'),
    event('DTSTART:20270108','RRULE:FREQ=YEARLY'),
    event('DTSTART:20270109','URL:javascript:alert(1)')
  ));
  assert.equal(events.length,1);
  assert.equal(events[0].note,'');
  assert.equal([...skipped.values()].reduce((sum,n) => sum+n, 0),7);
  assert.equal(parseICS('not a calendar').events.length,0);
});

test('Monday-first weeks cross the year and month navigation clamps to leap day', () => {
  assert.deepEqual(datesInView('2027-01-03','week'),[
    '2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03'
  ]);
  assert.equal(navigate('2028-01-31','month',1),'2028-02-29');
  assert.equal(navigate('2027-01-01','week',-1),'2026-12-25');
  assert.equal(navigate('2027-03-28','day',1),'2027-03-29');
});

test('parallel events use separate lanes, adjacent quarter-hour events use full width', () => {
  const items = [[640,660],[600,690],[630,640],[690,705],[705,720]].map(([start,end]) => ({slot:{start,end}}));
  const result = layout(items);
  assert.deepEqual(result.map(b => b.columns), [2,2,2,1,1]);
  assert.deepEqual(result.map(b => b.column), [0,1,1,0,0]);
});

test('finite daily sessions honour exceptions, moved occurrences and duplicate checks', () => {
  const {events,skipped} = parseICS(calendar(
    event('UID:s','DTSTART:20270106T090000','DTEND:20270106T094500','RRULE:FREQ=DAILY;COUNT=4','EXDATE:20270107T090000'),
    event('UID:s','RECURRENCE-ID:20270108T090000','DTSTART:20270108T110000','DURATION:PT45M')
  ));
  assert.equal(skipped.size,0);
  assert.deepEqual(events.map(v => [v.start,v.tstart,v.tend]),[
    ['2027-01-06','09:00','09:45'],['2027-01-08','11:00','11:45'],['2027-01-09','09:00','09:45']
  ]);
  assert.equal(uniqueEvents(events,[]).length,3);
  assert.equal(uniqueEvents(events,events).length,0);
});

test('weekly meetings keep the source wall time across DST, and open series are reported', () => {
  const {events,skipped} = parseICS(calendar(
    event('UID:s','DTSTART;TZID=America/New_York:20270308T080000','RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270322T140000Z'),
    event('UID:t','DTSTART:20270110T120000','RRULE:FREQ=DAILY')
  ));
  assert.deepEqual(events.map(e => e.tstart),['15:00','14:00','14:00']);
  assert.equal(skipped.size,1);
});
