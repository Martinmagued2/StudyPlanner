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

function formatIcsDateTime(dateStr: string, timeStr: string = '09:00'): string {
  const d = formatIcsDate(dateStr);
  const [hh, mm] = String(timeStr || '09:00').split(':');
  return `${d}T${String(parseInt(hh || '9', 10)).padStart(2, '0')}${String(parseInt(mm || '0', 10)).padStart(2, '0')}00`;
}

export function getLiveCalendarFeedUrl(userId?: string): string {
  if (typeof window === 'undefined' || !userId) return '';
  return `${window.location.origin}/api/calendar/ics?userId=${encodeURIComponent(userId)}`;
}

export function getGoogleCalendarSubscribeUrl(feedUrl: string): string {
  const webcalUrl = feedUrl.replace(/^https?:\/\//i, 'webcal://');
  return `https://calendar.google.com/calendar/u/0/r?cid=${encodeURIComponent(webcalUrl)}`;
}

export function getGoogleCalendarAddByUrlPage(): string {
  return 'https://calendar.google.com/calendar/u/0/r/settings/addbyurl';
}

export function downloadStudyPlannerIcs(params: {
  courses: Course[];
  exams: Exam[];
  assignments: Assignment[];
  events: CalendarEvent[];
}): void {
  const todayKey = new Date().toISOString().slice(0, 10);
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nook StudyPlanner//Calendar Export//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:StudyPlanner Schedule'
  ];

  // Upcoming Exams & Quizzes
  for (const ex of params.exams) {
    const d = (ex.date || '').slice(0, 10);
    if (!d || d < todayKey) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:exam-${ex.id}@studyplanner`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatIcsDateTime(d, ex.startTime || '09:00')}`,
      `DTEND:${formatIcsDateTime(d, ex.endTime || '11:00')}`,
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
    if (!ev.start) continue;
    const d = ev.start.slice(0, 10);
    const st = ev.start.length >= 16 ? ev.start.slice(11, 16) : '09:00';
    const ed = ev.end ? ev.end.slice(0, 10) : d;
    const et = ev.end && ev.end.length >= 16 ? ev.end.slice(11, 16) : '10:00';
    lines.push(
      'BEGIN:VEVENT',
      `UID:evt-${ev.id}@studyplanner`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatIcsDateTime(d, st)}`,
      `DTEND:${formatIcsDateTime(ed, et)}`,
      `SUMMARY:${escapeIcs(ev.title)}`,
      ...(ev.location ? [`LOCATION:${escapeIcs(ev.location)}`] : []),
      ...(ev.description ? [`DESCRIPTION:${escapeIcs(ev.description)}`] : []),
      'END:VEVENT'
    );
  }

  // Weekly Classes
  const dayMap: Record<number, string> = { 0: 'SU', 1: 'MO', 2: 'TU', 3: 'WE', 4: 'TH', 5: 'FR', 6: 'SA' };
  for (const c of params.courses) {
    if (c.isArchived) continue;
    (c.meetingSlots || []).forEach((slot, idx) => {
      const byDay = dayMap[slot.day];
      if (!byDay) return;
      lines.push(
        'BEGIN:VEVENT',
        `UID:class-${c.id}-${idx}@studyplanner`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${formatIcsDateTime(todayKey, slot.startTime || '09:00')}`,
        `DTEND:${formatIcsDateTime(todayKey, slot.endTime || '10:00')}`,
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
