import { Assignment, CalendarEvent, Course, Exam } from '../types';

function escapeIcs(input: string): string {
  return String(input || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsDate(dateStr: string): string {
  return String(dateStr || '').slice(0, 10).replace(/-/g, '');
}

function formatLocalDateTimeToUtcIcs(dateStr: string, timeStr: string = '09:00'): string {
  const [y, mo, d] = String(dateStr || '').slice(0, 10).split('-').map(n => parseInt(n, 10));
  const [hh, mm] = String(timeStr || '09:00').split(':').map(n => parseInt(n, 10));
  const localDate = new Date(y || new Date().getFullYear(), (mo || 1) - 1, d || 1, Number.isNaN(hh) ? 9 : hh, Number.isNaN(mm) ? 0 : mm, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${localDate.getUTCFullYear()}${pad(localDate.getUTCMonth() + 1)}${pad(localDate.getUTCDate())}T${pad(localDate.getUTCHours())}${pad(localDate.getUTCMinutes())}00Z`;
}

export function getUserIanaTimezone(): string {
  try {
    const saved = localStorage.getItem('nook_user_timezone') || '';
    if (/^[A-Za-z_]+\/[A-Za-z0-9_+-]+$/.test(saved.trim())) return saved.trim();
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo';
  } catch {
    return 'Africa/Cairo';
  }
}

export function getLiveCalendarFeedUrl(userId?: string, email?: string): string {
  if (typeof window === 'undefined' || !userId) return '';
  const tz = getUserIanaTimezone();
  const emailPart = email ? `&email=${encodeURIComponent(email)}` : '';
  return `${window.location.origin}/api/calendar/ics?userId=${encodeURIComponent(userId)}&tz=${encodeURIComponent(tz)}${emailPart}`;
}

export function getGoogleCalendarSubscribeUrl(feedUrl: string): string {
  const webcalUrl = feedUrl.replace(/^https?:\/\//i, 'webcal://');
  return `https://calendar.google.com/calendar/u/0/r?cid=${encodeURIComponent(webcalUrl)}`;
}

export function getGoogleCalendarAddByUrlPage(): string {
  return 'https://calendar.google.com/calendar/u/0/r/settings/addbyurl';
}

function nextDateForWeekday(targetDayIndex: number): string {
  const d = new Date();
  const diff = (targetDayIndex - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + diff);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function downloadStudyPlannerIcs(params: {
  courses: Course[];
  exams: Exam[];
  assignments: Assignment[];
  events: CalendarEvent[];
}): void {
  const tz = getUserIanaTimezone();
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const dtStamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nook StudyPlanner//Calendar Export//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:StudyPlanner Schedule',
    `X-WR-TIMEZONE:${tz}`
  ];

  // Upcoming Exams & Quizzes
  for (const ex of params.exams) {
    const d = (ex.date || '').slice(0, 10);
    if (!d || d < todayKey) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:exam-${ex.id}@studyplanner`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatLocalDateTimeToUtcIcs(d, ex.startTime || '09:00')}`,
      `DTEND:${formatLocalDateTimeToUtcIcs(d, ex.endTime || '11:00')}`,
      `SUMMARY:${escapeIcs(`Exam: ${ex.name}`)}`,
      ...(ex.room ? [`LOCATION:${escapeIcs(ex.room)}`] : []),
      ...(ex.description ? [`DESCRIPTION:${escapeIcs(ex.description)}`] : []),
      'END:VEVENT'
    );
  }

  // Open Assignments
  for (const asg of params.assignments) {
    if (asg.status === 'completed' || !asg.dueDate) continue;
    const d = asg.dueDate.slice(0, 10);
    if (!d || d < todayKey) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:asg-${asg.id}@studyplanner`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;VALUE=DATE:${formatIcsDate(d)}`,
      `SUMMARY:${escapeIcs(`Due: ${asg.title}`)}`,
      ...(asg.description ? [`DESCRIPTION:${escapeIcs(asg.description)}`] : []),
      'END:VEVENT'
    );
  }

  // Calendar Events
  for (const ev of params.events) {
    if (!ev.start || ev.provider === 'google' || ev.provider === 'ics') continue;
    const d = ev.start.slice(0, 10);
    const st = ev.start.length >= 16 ? ev.start.slice(11, 16) : '09:00';
    const ed = ev.end ? ev.end.slice(0, 10) : d;
    const et = ev.end && ev.end.length >= 16 ? ev.end.slice(11, 16) : '10:00';
    lines.push(
      'BEGIN:VEVENT',
      `UID:evt-${ev.id}@studyplanner`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatLocalDateTimeToUtcIcs(d, st)}`,
      `DTEND:${formatLocalDateTimeToUtcIcs(ed, et)}`,
      `SUMMARY:${escapeIcs(ev.title)}`,
      ...(ev.location ? [`LOCATION:${escapeIcs(ev.location)}`] : []),
      ...(ev.description ? [`DESCRIPTION:${escapeIcs(ev.description)}`] : []),
      'END:VEVENT'
    );
  }

  // Weekly Classes (anchored to exact weekday + exact UTC conversion)
  const dayMap: Record<number, string> = { 0: 'SU', 1: 'MO', 2: 'TU', 3: 'WE', 4: 'TH', 5: 'FR', 6: 'SA' };
  for (const c of params.courses) {
    if (c.isArchived) continue;
    (c.meetingSlots || []).forEach((slot, idx) => {
      const byDay = dayMap[slot.day];
      if (!byDay) return;
      const firstDayStr = nextDateForWeekday(slot.day);
      lines.push(
        'BEGIN:VEVENT',
        `UID:class-${c.id}-${idx}@studyplanner`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${formatLocalDateTimeToUtcIcs(firstDayStr, slot.startTime || '09:00')}`,
        `DTEND:${formatLocalDateTimeToUtcIcs(firstDayStr, slot.endTime || '10:00')}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
        `SUMMARY:${escapeIcs(`${c.code}: ${c.name}`)}`,
        ...(slot.location || c.location ? [`LOCATION:${escapeIcs(slot.location || c.location || '')}`] : []),
        'END:VEVENT'
      );
    });
  }

  lines.push('END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `StudyPlanner-Schedule-${todayKey}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface ImportedExternalEvent {
  uid: string;
  title: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  allDay: boolean;
}

export function parseIcsTextToEvents(icsText: string): ImportedExternalEvent[] {
  // Unfold RFC 5545 folded lines
  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const blocks = unfolded.split('BEGIN:VEVENT').slice(1);
  const pad = (n: number) => String(n).padStart(2, '0');

  const parseIcsDateVal = (rawKey: string, rawVal: string): { isoLocal: string; allDay: boolean } | null => {
    const val = rawVal.trim();
    if (/^\d{8}$/.test(val)) {
      const iso = `${val.slice(0, 4)}-${val.slice(4, 6)}-${val.slice(6, 8)}T09:00`;
      return { isoLocal: iso, allDay: true };
    }
    const m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
    if (!m) return null;
    const [, y, mo, d, h, mi, , isUtc] = m;
    if (isUtc === 'Z') {
      const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi)));
      return {
        isoLocal: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
        allDay: false
      };
    }
    // Floating or TZID local time — keep exact wall clock time
    void rawKey;
    return {
      isoLocal: `${y}-${mo}-${d}T${h}:${mi}`,
      allDay: false
    };
  };

  const unescapeIcs = (s: string) =>
    s.replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();

  const results: ImportedExternalEvent[] = [];
  const cutoffPast = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  for (const block of blocks) {
    const body = block.split('END:VEVENT')[0] || '';
    const lines = body.split(/\r?\n/);
    let uid = '';
    let title = '';
    let description = '';
    let location = '';
    let startParsed: { isoLocal: string; allDay: boolean } | null = null;
    let endParsed: { isoLocal: string; allDay: boolean } | null = null;

    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;
      const keyPart = line.slice(0, colonIdx).toUpperCase();
      const valPart = line.slice(colonIdx + 1);
      if (keyPart === 'UID') uid = valPart.trim();
      else if (keyPart.startsWith('SUMMARY')) title = unescapeIcs(valPart);
      else if (keyPart.startsWith('DESCRIPTION')) description = unescapeIcs(valPart);
      else if (keyPart.startsWith('LOCATION')) location = unescapeIcs(valPart);
      else if (keyPart.startsWith('DTSTART')) startParsed = parseIcsDateVal(keyPart, valPart);
      else if (keyPart.startsWith('DTEND')) endParsed = parseIcsDateVal(keyPart, valPart);
    }

    if (!title || !startParsed) continue;
    // Skip events that came from StudyPlanner's own export so we never loop-duplicate
    if (uid.endsWith('@studyplanner')) continue;
    if (startParsed.isoLocal.slice(0, 10) < cutoffPast) continue;

    const endIso = endParsed?.isoLocal || startParsed.isoLocal;
    results.push({
      uid: uid || `${title}_${startParsed.isoLocal}`,
      title,
      description: description || undefined,
      location: location || undefined,
      start: startParsed.isoLocal,
      end: endIso,
      allDay: startParsed.allDay
    });
  }

  return results;
}

export async function fetchExternalGoogleOrSamsungIcs(icsUrl: string): Promise<ImportedExternalEvent[]> {
  const resp = await fetch('/api/calendar/import-ics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: icsUrl.trim() })
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok || typeof data?.icsText !== 'string') {
    throw new Error(data?.error || 'Could not fetch external calendar URL.');
  }
  return parseIcsTextToEvents(data.icsText);
}
