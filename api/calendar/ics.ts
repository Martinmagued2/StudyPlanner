import { sbSelect } from '../_lib/supabaseAdmin.js';

/**
 * Live RFC 5545 iCalendar (.ics) Subscription Feed for Google Calendar, Samsung Calendar & Apple Calendar
 * GET /api/calendar/ics?userId=<userId>&tz=<IANA_Timezone>
 * Uses explicit TZID + X-WR-TIMEZONE so Google/Samsung Calendar NEVER shifts times by UTC offset!
 */
function escapeIcsText(input: string): string {
  return String(input || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsDate(dateStr: string): string {
  return String(dateStr || '').slice(0, 10).replace(/-/g, '');
}

function toIcsDateTime(dateStr: string, timeStr: string = '09:00'): string {
  const d = toIcsDate(dateStr);
  const [hh, mm] = String(timeStr || '09:00').split(':');
  const h = String(parseInt(hh || '9', 10)).padStart(2, '0');
  const m = String(parseInt(mm || '0', 10)).padStart(2, '0');
  return `${d}T${h}${m}00`;
}

function parseDayInfo(day: any): { rrule: string; dayIndex: number } | null {
  const map: Record<string, { rrule: string; dayIndex: number }> = {
    '0': { rrule: 'SU', dayIndex: 0 }, sun: { rrule: 'SU', dayIndex: 0 }, sunday: { rrule: 'SU', dayIndex: 0 },
    '1': { rrule: 'MO', dayIndex: 1 }, mon: { rrule: 'MO', dayIndex: 1 }, monday: { rrule: 'MO', dayIndex: 1 },
    '2': { rrule: 'TU', dayIndex: 2 }, tue: { rrule: 'TU', dayIndex: 2 }, tuesday: { rrule: 'TU', dayIndex: 2 },
    '3': { rrule: 'WE', dayIndex: 3 }, wed: { rrule: 'WE', dayIndex: 3 }, wednesday: { rrule: 'WE', dayIndex: 3 },
    '4': { rrule: 'TH', dayIndex: 4 }, thu: { rrule: 'TH', dayIndex: 4 }, thursday: { rrule: 'TH', dayIndex: 4 },
    '5': { rrule: 'FR', dayIndex: 5 }, fri: { rrule: 'FR', dayIndex: 5 }, friday: { rrule: 'FR', dayIndex: 5 },
    '6': { rrule: 'SA', dayIndex: 6 }, sat: { rrule: 'SA', dayIndex: 6 }, saturday: { rrule: 'SA', dayIndex: 6 }
  };
  return map[String(day || '').trim().toLowerCase()] || null;
}

function nextDateForWeekday(targetDayIndex: number, baseDate: Date): string {
  const d = new Date(baseDate.getTime());
  const diff = (targetDayIndex - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + diff);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getTodayKeyInTz(tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const d = parts.find(p => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch { }
  return new Date().toISOString().slice(0, 10);
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const userId = String(req.query?.userId || '').trim();
  if (!userId) {
    return res.status(400).send('Missing userId query parameter.');
  }

  const uidEnc = encodeURIComponent(userId);
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  try {
    const [courses, exams, assignments, events, prefs] = await Promise.all([
      sbSelect<any>('courses', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('exams', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('assignments', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('calendar_events', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('notification_preferences', `user_id=eq.${uidEnc}&select=timezone`).catch(() => [])
    ]);

    const rawTz = String(req.query?.tz || prefs?.[0]?.timezone || 'Africa/Cairo').trim();
    const tz = /^[A-Za-z_]+\/[A-Za-z0-9_+-]+$/.test(rawTz) ? rawTz : 'Africa/Cairo';
    const todayKey = getTodayKeyInTz(tz);
    const baseDate = new Date(`${todayKey}T12:00:00`);

    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Nook StudyPlanner//Academic Calendar Sync//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:StudyPlanner Schedule',
      `X-WR-TIMEZONE:${tz}`,
      'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
      'X-PUBLISHED-TTL:PT1H'
    ];

    // 1. Upcoming Exams & Quizzes (skip past exams)
    for (const ex of exams) {
      const dateStr = String(ex.date || '').slice(0, 10);
      if (!dateStr || dateStr < todayKey) continue;
      const start = toIcsDateTime(dateStr, ex.start_time || ex.startTime || '09:00');
      const end = toIcsDateTime(dateStr, ex.end_time || ex.endTime || '11:00');
      lines.push(
        'BEGIN:VEVENT',
        `UID:exam-${ex.id}@studyplanner`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;TZID=${tz}:${start}`,
        `DTEND;TZID=${tz}:${end}`,
        `SUMMARY:${escapeIcsText(`Exam: ${ex.name || 'Exam'}`)}`,
        ...(ex.room ? [`LOCATION:${escapeIcsText(ex.room)}`] : []),
        ...(ex.description ? [`DESCRIPTION:${escapeIcsText(ex.description)}`] : []),
        'END:VEVENT'
      );
    }

    // 2. Open Assignments Deadlines
    for (const asg of assignments) {
      if (asg.status === 'completed' || asg.status === 'submitted' || !asg.due_date) continue;
      const dateStr = String(asg.due_date).slice(0, 10);
      if (!dateStr || dateStr < todayKey) continue;
      lines.push(
        'BEGIN:VEVENT',
        `UID:asg-${asg.id}@studyplanner`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toIcsDate(dateStr)}`,
        `SUMMARY:${escapeIcsText(`Due: ${asg.title || 'Assignment'}`)}`,
        ...(asg.description ? [`DESCRIPTION:${escapeIcsText(asg.description)}`] : []),
        'END:VEVENT'
      );
    }

    // 3. Calendar Events (skip items already imported from external Google/Samsung calendar to prevent loops)
    for (const ev of events) {
      if (ev.provider === 'google' || ev.provider === 'samsung') continue;
      const startRaw = String(ev.start_time || ev.start || '');
      if (!startRaw) continue;
      const dateStr = startRaw.slice(0, 10);
      const timeStr = startRaw.length >= 16 ? startRaw.slice(11, 16) : '09:00';
      const endRaw = String(ev.end_time || ev.end || '');
      const endTimeStr = endRaw.length >= 16 ? endRaw.slice(11, 16) : '10:00';
      lines.push(
        'BEGIN:VEVENT',
        `UID:evt-${ev.id}@studyplanner`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;TZID=${tz}:${toIcsDateTime(dateStr, timeStr)}`,
        `DTEND;TZID=${tz}:${toIcsDateTime(endRaw ? endRaw.slice(0, 10) : dateStr, endTimeStr)}`,
        `SUMMARY:${escapeIcsText(ev.title || 'Study Event')}`,
        ...(ev.location ? [`LOCATION:${escapeIcsText(ev.location)}`] : []),
        ...(ev.description ? [`DESCRIPTION:${escapeIcsText(ev.description)}`] : []),
        'END:VEVENT'
      );
    }

    // 4. Weekly Recurring University Classes (anchored to exact matching weekday + TZID!)
    for (const c of courses) {
      if (c.is_archived || c.archived) continue;
      const slots = Array.isArray(c.meeting_slots) ? c.meeting_slots : [];
      slots.forEach((slot: any, idx: number) => {
        const dayInfo = parseDayInfo(slot.day);
        if (!dayInfo) return;
        const firstDayStr = nextDateForWeekday(dayInfo.dayIndex, baseDate);
        const start = toIcsDateTime(firstDayStr, slot.startTime || '09:00');
        const end = toIcsDateTime(firstDayStr, slot.endTime || '10:00');
        lines.push(
          'BEGIN:VEVENT',
          `UID:class-${c.id}-${idx}@studyplanner`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART;TZID=${tz}:${start}`,
          `DTEND;TZID=${tz}:${end}`,
          `RRULE:FREQ=WEEKLY;BYDAY=${dayInfo.rrule}`,
          `SUMMARY:${escapeIcsText(`${c.code || 'Class'}: ${c.name || 'Lecture'}`)}`,
          ...(slot.location || c.location ? [`LOCATION:${escapeIcsText(slot.location || c.location)}`] : []),
          'END:VEVENT'
        );
      });
    }

    lines.push('END:VCALENDAR');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="studyplanner.ics"');
    res.setHeader('Cache-Control', 'no-cache, max-age=0');
    return res.status(200).send(lines.join('\r\n'));
  } catch (err: any) {
    return res.status(500).send(`Calendar feed error: ${err?.message || 'Unknown error'}`);
  }
}
