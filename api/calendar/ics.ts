import { getSupabaseAdminConfig, sbSelect } from '../_lib/supabaseAdmin.js';

/**
 * Live RFC 5545 iCalendar (.ics) Subscription Feed for Google Calendar, Samsung Calendar & Apple Calendar
 * GET /api/calendar/ics?userId=<userId>&tz=<IANA_Timezone>
 *
 * Converts local wall-clock times in the user's timezone (e.g. Africa/Cairo) into exact UTC (`...Z`)
 * timestamps — 100% compliant with Google Calendar's strict parser (no VTIMEZONE rejections AND zero hour shift!).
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

/**
 * Convert a wall-clock date+time in `tz` (e.g. "2026-11-30", "14:30", "Africa/Cairo")
 * into exact UTC iCalendar format: "20261130T123000Z"
 */
function localWallClockToUtcIcs(dateStr: string, timeStr: string, tz: string): string {
  const [y, mo, d] = String(dateStr || '').slice(0, 10).split('-').map(n => parseInt(n, 10));
  const [hh, mm] = String(timeStr || '09:00').split(':').map(n => parseInt(n, 10));
  const safeY = y || new Date().getUTCFullYear();
  const safeMo = (mo || 1) - 1;
  const safeD = d || 1;
  const safeH = Number.isNaN(hh) ? 9 : hh;
  const safeM = Number.isNaN(mm) ? 0 : mm;

  const naiveUtcMs = Date.UTC(safeY, safeMo, safeD, safeH, safeM, 0);
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    const parts = dtf.formatToParts(new Date(naiveUtcMs));
    const getNum = (t: string) => parseInt(parts.find(p => p.type === t)?.value || '0', 10);
    const tzAsUtcMs = Date.UTC(
      getNum('year'),
      getNum('month') - 1,
      getNum('day'),
      getNum('hour') % 24,
      getNum('minute'),
      getNum('second')
    );
    const offsetMs = tzAsUtcMs - naiveUtcMs;
    const realUtc = new Date(naiveUtcMs - offsetMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${realUtc.getUTCFullYear()}${pad(realUtc.getUTCMonth() + 1)}${pad(realUtc.getUTCDate())}T${pad(realUtc.getUTCHours())}${pad(realUtc.getUTCMinutes())}00Z`;
  } catch {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${safeY}${pad(safeMo + 1)}${pad(safeD)}T${pad(safeH)}${pad(safeM)}00Z`;
  }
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

  let userId = String(req.query?.userId || '').trim();
  const emailParam = String(req.query?.email || '').trim().toLowerCase();
  if (!userId && !emailParam) {
    return res.status(400).send('Missing userId query parameter.');
  }

  const sbCfg = getSupabaseAdminConfig();
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  try {
    const errors: string[] = [];
    const safeSelect = <T = any>(table: string, q: string) =>
      sbSelect<T>(table, q).catch((e: any) => {
        errors.push(`${table}: ${e?.message || 'error'}`);
        return [] as T[];
      });

    const fetchForUser = async (uid: string) => {
      const uidEnc = encodeURIComponent(uid);
      return Promise.all([
        safeSelect<any>('courses', `user_id=eq.${uidEnc}&select=*`),
        safeSelect<any>('exams', `user_id=eq.${uidEnc}&select=*`),
        safeSelect<any>('assignments', `user_id=eq.${uidEnc}&select=*`),
        safeSelect<any>('calendar_events', `user_id=eq.${uidEnc}&select=*`),
        safeSelect<any>('notification_preferences', `user_id=eq.${uidEnc}&select=timezone`),
        safeSelect<any>('workspaces', `user_id=eq.${uidEnc}&select=data`)
      ]);
    };

    let [coursesTbl, examsTbl, assignmentsTbl, eventsTbl, prefs, workspaces] = userId
      ? await fetchForUser(userId)
      : [[], [], [], [], [], []];

    const isEmptyResult = () =>
      coursesTbl.length === 0 &&
      examsTbl.length === 0 &&
      assignmentsTbl.length === 0 &&
      eventsTbl.length === 0 &&
      workspaces.length === 0;

    // Fallback 1: resolve canonical cloud profile ID via email
    if (isEmptyResult() && emailParam) {
      const profiles = await safeSelect<any>('profiles', `email=ilike.${encodeURIComponent(emailParam)}&select=id`);
      if (profiles?.[0]?.id && profiles[0].id !== userId) {
        userId = String(profiles[0].id);
        [coursesTbl, examsTbl, assignmentsTbl, eventsTbl, prefs, workspaces] = await fetchForUser(userId);
      }
    }

    // Fallback 2: inspect courses/workspaces to match by email or single-owner Supabase project
    let detectedUserIds: string[] = [];
    if (isEmptyResult()) {
      const [allWs, allCourseOwners] = await Promise.all([
        safeSelect<any>('workspaces', 'select=user_id,data&limit=10'),
        safeSelect<any>('courses', 'select=user_id&limit=20')
      ]);
      const idSet = new Set<string>();
      for (const w of allWs) if (w?.user_id) idSet.add(String(w.user_id));
      for (const c of allCourseOwners) if (c?.user_id) idSet.add(String(c.user_id));
      detectedUserIds = Array.from(idSet);

      // Match workspace whose embedded user email matches emailParam, or if there's only 1 non-demo user
      const nonDemoIds = detectedUserIds.filter(id => id !== 'demo');
      const matchedWs = allWs.find(
        w => emailParam && String(w?.data?.user?.email || '').toLowerCase() === emailParam
      );
      const fallbackId = matchedWs?.user_id || (nonDemoIds.length === 1 ? nonDemoIds[0] : '');
      if (fallbackId && fallbackId !== userId) {
        userId = String(fallbackId);
        [coursesTbl, examsTbl, assignmentsTbl, eventsTbl, prefs, workspaces] = await fetchForUser(userId);
      }
    }

    const wsData = workspaces?.[0]?.data || {};
    const courses = coursesTbl.length > 0 ? coursesTbl : Array.isArray(wsData.courses) ? wsData.courses : [];
    const exams = examsTbl.length > 0 ? examsTbl : Array.isArray(wsData.exams) ? wsData.exams : [];
    const assignments = assignmentsTbl.length > 0 ? assignmentsTbl : Array.isArray(wsData.assignments) ? wsData.assignments : [];
    const events = eventsTbl.length > 0 ? eventsTbl : Array.isArray(wsData.events) ? wsData.events : [];

    if (String(req.query?.debug || '') === '1') {
      return res.status(200).json({
        ok: true,
        supabaseConfigured: Boolean(sbCfg),
        resolvedUserId: userId,
        detectedUserIds,
        errors,
        counts: {
          courses: courses.length,
          exams: exams.length,
          assignments: assignments.length,
          events: events.length,
          workspaces: workspaces.length
        }
      });
    }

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
      const startUtc = localWallClockToUtcIcs(dateStr, ex.start_time || ex.startTime || '09:00', tz);
      const endUtc = localWallClockToUtcIcs(dateStr, ex.end_time || ex.endTime || '11:00', tz);
      lines.push(
        'BEGIN:VEVENT',
        `UID:exam-${ex.id}@studyplanner`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${startUtc}`,
        `DTEND:${endUtc}`,
        `SUMMARY:${escapeIcsText(`Exam: ${ex.name || 'Exam'}`)}`,
        ...(ex.room ? [`LOCATION:${escapeIcsText(ex.room)}`] : []),
        ...(ex.description ? [`DESCRIPTION:${escapeIcsText(ex.description)}`] : []),
        'END:VEVENT'
      );
    }

    // 2. Open Assignment Deadlines
    for (const asg of assignments) {
      const dueRaw = asg.due_date || asg.dueDate;
      if (asg.status === 'completed' || asg.status === 'submitted' || !dueRaw) continue;
      const dateStr = String(dueRaw).slice(0, 10);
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

    // 3. Calendar Events (skip externally imported ones)
    for (const ev of events) {
      if (ev.provider === 'google' || ev.provider === 'ics') continue;
      const startRaw = String(ev.start_time || ev.start || '');
      if (!startRaw) continue;
      const dateStr = startRaw.slice(0, 10);
      const timeStr = startRaw.length >= 16 ? startRaw.slice(11, 16) : '09:00';
      const endRaw = String(ev.end_time || ev.end || '');
      const endDateStr = endRaw ? endRaw.slice(0, 10) : dateStr;
      const endTimeStr = endRaw.length >= 16 ? endRaw.slice(11, 16) : '10:00';
      lines.push(
        'BEGIN:VEVENT',
        `UID:evt-${ev.id}@studyplanner`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${localWallClockToUtcIcs(dateStr, timeStr, tz)}`,
        `DTEND:${localWallClockToUtcIcs(endDateStr, endTimeStr, tz)}`,
        `SUMMARY:${escapeIcsText(ev.title || 'Study Event')}`,
        ...(ev.location ? [`LOCATION:${escapeIcsText(ev.location)}`] : []),
        ...(ev.description ? [`DESCRIPTION:${escapeIcsText(ev.description)}`] : []),
        'END:VEVENT'
      );
    }

    // 4. Weekly Recurring University Classes (exact UTC conversion + matching weekday!)
    for (const c of courses) {
      if (c.is_archived || c.archived || c.isArchived) continue;
      const slots = Array.isArray(c.meeting_slots)
        ? c.meeting_slots
        : Array.isArray(c.meetingSlots)
          ? c.meetingSlots
          : [];
      slots.forEach((slot: any, idx: number) => {
        const dayInfo = parseDayInfo(slot.day);
        if (!dayInfo) return;
        const firstDayStr = nextDateForWeekday(dayInfo.dayIndex, baseDate);
        const startUtc = localWallClockToUtcIcs(firstDayStr, slot.startTime || '09:00', tz);
        const endUtc = localWallClockToUtcIcs(firstDayStr, slot.endTime || '10:00', tz);
        lines.push(
          'BEGIN:VEVENT',
          `UID:class-${c.id}-${idx}@studyplanner`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART:${startUtc}`,
          `DTEND:${endUtc}`,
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
