const utf8 = new TextEncoder();

function escapeText(value) {
  return value
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/[\\,;]/g, '\\$&')
    .replace(/\r\n?|\n/g, '\\n');
}

// RFC 5545 counts UTF-8 octets, including the space on continuation lines.
function foldLine(line) {
  let folded = '';
  let bytes = 0;
  for (const character of line) {
    const size = utf8.encode(character).length;
    if (bytes + size > 75) {
      folded += '\r\n ';
      bytes = 1;
    }
    folded += character;
    bytes += size;
  }
  return folded;
}

export function calendarText(record, now = new Date()) {
  if (!record?.active || record.kind !== 'event' || !record.id) {
    throw new Error('请选择一项有效日程。');
  }
  const { date, time, title, place, tasks = [] } = record;
  const day = new Date(date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(day) || day.toISOString().slice(0, 10) !== date) {
    throw new Error('请先为日程填写有效日期。');
  }
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('请先核对日程时间。');
  }

  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//JIDE//Planner//ZH',
    'BEGIN:VEVENT',
    'UID:' + escapeText(record.id) + '@jide-planner',
    'DTSTAMP:' + stamp,
  ];
  const start = date.replaceAll('-', '');
  if (time) {
    // Preserve the clock time on the importing device. The planner has no end time.
    lines.push('DTSTART:' + start + 'T' + time.replace(':', '') + '00');
  } else {
    day.setUTCDate(day.getUTCDate() + 1);
    const end = day.toISOString().slice(0, 10).replaceAll('-', '');
    lines.push('DTSTART;VALUE=DATE:' + start, 'DTEND;VALUE=DATE:' + end);
  }
  lines.push('SUMMARY:' + escapeText(title));
  if (place) lines.push('LOCATION:' + escapeText(place));
  const pending = tasks.filter((task) => !task.done).map((task) => task.text);
  if (pending.length) lines.push('DESCRIPTION:' + escapeText('待办\n' + pending.join('\n')));
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function downloadCalendar(record) {
  const file = new Blob([calendarText(record)], { type: 'text/calendar;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = '记得-' + record.date + '.ics';
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Give mobile browsers time to hand off the download to a calendar app.
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
}
