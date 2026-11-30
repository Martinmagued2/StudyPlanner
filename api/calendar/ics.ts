import { sbSelect } from '../_lib/supabaseAdmin.js';

/**
 * Live RFC 5545 iCalendar (.ics) Subscription Feed for Google Calendar, Samsung Calendar & Apple Calendar
 * GET /api/calendar/ics?userId=<userId>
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

function parseDayToRrule(day: any): string | null {
  const map: Record<string, string> = {
    '0': 'SU', sun: 'SU', sunday: 'SU',
    '1': 'MO', mon: 'MO', monday: 'MO',
    '2': 'TU', tue: 'TU', tuesday: 'TU',
    '3': 'WE', wed: 'WE', wednesday: 'WE',
    '4': 'TH', thu: 'TH', thursday: 'TH',
    '5': 'FR', fri: 'FR', friday: 'FR',
    '6': 'SA', sat: 'SA', saturday: 'SA'
  };
  return map[String(day || '').trim().toLowerCase()] || null;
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
  const todayKey = new Date().toISOString().slice(0, 10);

  try {
    const [courses, exams, assignments, events] = await Promise.all([
      sbSelect<any>('courses', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('exams', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('assignments', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('calendar_events', `user_id=eq.${uidEnc}&select=*`).catch(() => [])
    ]);

    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Nook StudyPlanner//Academic Calendar Sync//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:StudyPlanner Schedule',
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
        `DTSTART:${start}`,
        `DTEND:${end}`,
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

    // 3. Calendar Events
    for (const ev of events) {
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
        `DTSTART:${toIcsDateTime(dateStr, timeStr)}`,
        `DTEND:${toIcsDateTime(endRaw ? endRaw.slice(0, 10) : dateStr, endTimeStr)}`,
        `SUMMARY:${escapeIcsText(ev.title || 'Study Event')}`,
        ...(ev.location ? [`LOCATION:${escapeIcsText(ev.location)}`] : []),
        ...(ev.description ? [`DESCRIPTION:${escapeIcsText(ev.description)}`] : []),
        'END:VEVENT'
      );
    }

    // 4. Weekly Recurring University Classes
    for (const c of courses) {
      if (c.is_archived || c.archived) continue;
      const slots = Array.isArray(c.meeting_slots) ? c.meeting_slots : [];
      slots.forEach((slot: any, idx: number) => {
        const byDay = parseDayToRrule(slot.day);
        if (!byDay) return;
        const start = toIcsDateTime(todayKey, slot.startTime || '09:00');
        const end = toIcsDateTime(todayKey, slot.endTime || '10:00');
        lines.push(
          'BEGIN:VEVENT',
          `UID:class-${c.id}-${idx}@studyplanner`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART:${start}`,
          `DTEND:${end}`,
          `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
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
