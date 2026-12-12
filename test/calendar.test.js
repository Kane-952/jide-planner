import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarText } from '../docs/calendar.js';

const now = new Date('2026-12-11T22:30:25.567Z');
const dinner = {
  id: 'dinner',
  kind: 'event',
  active: true,
  title: '朋友聚餐',
  date: '2026-12-31',
  time: '19:00',
  place: '南门那家',
  tasks: [
    { text: '带上借的书', done: false },
    { text: '订位', done: true },
    { text: '带蛋糕', done: false },
  ],
  source: '私聊原文',
};

test('calendar exports one floating-time event with only outstanding tasks', () => {
  const output = calendarText(dinner, now);
  assert.equal(output.match(/BEGIN:VEVENT/g).length, 1);
  assert.ok(output.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(output.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n'));
  assert.ok(output.includes('DTSTAMP:20261211T223025Z\r\n'));
  assert.ok(output.includes('DTSTART:20261231T190000\r\n'));
  assert.ok(output.includes('LOCATION:南门那家\r\n'));
  assert.ok(output.includes('DESCRIPTION:待办\\n带上借的书\\n带蛋糕\r\n'));
  assert.doesNotMatch(output, /私聊原文|订位|TZID/);
  const changed = calendarText({ ...dinner, time: '20:00' }, now);
  assert.equal(changed.match(/UID:.+/)[0], output.match(/UID:.+/)[0]);
});

test('all-day events use the next calendar date as the exclusive end', () => {
  const output = calendarText({ ...dinner, time: '', tasks: [], place: '' }, now);
  assert.ok(output.includes('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n'));
  assert.doesNotMatch(output, /DESCRIPTION|LOCATION/);
  const leap = calendarText({ ...dinner, time: '', date: '2028-02-29' }, now);
  assert.ok(leap.includes('DTEND;VALUE=DATE:20280301\r\n'));
});

test('folding respects UTF-8 characters, escaped text and continuation spaces', () => {
  const title = '见面🍰'.repeat(30);
  const place = '南门,商场;一楼\\二楼\r\nBEGIN:VEVENT';
  const output = calendarText({ ...dinner, title, place }, now);
  for (const line of output.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
  const unfolded = output.replaceAll('\r\n ', '');
  assert.ok(unfolded.includes('SUMMARY:' + title + '\r\n'));
  assert.ok(unfolded.includes('LOCATION:南门\\,商场\\;一楼\\\\二楼\\nBEGIN:VEVENT\r\n'));
  assert.equal(unfolded.match(/\r\nBEGIN:VEVENT\r\n/g).length, 1);
});

test('cancelled events, task lists and invalid dates or times cannot be exported', () => {
  for (const override of [
    { active: false },
    { kind: 'tasks' },
    { date: '' },
    { date: '2026-02-29' },
    { time: '25:04' },
  ]) {
    assert.throws(() => calendarText({ ...dinner, ...override }, now));
  }
});
