import { sbSelect } from './_lib/supabaseAdmin.js';
import {
  applyCors,
  buildCourseNameMap,
  resolveJarvisUserId,
  verifyJarvisAuth
} from './_lib/jarvisAuth.js';

/**
 * GET /api/dashboard
 * JARVIS Study With Martin Connector — Full academic state snapshot
 */
export default async function handler(req: any, res: any) {
  if (applyCors(req, res)) return;
  if (req.method !== 'GET') {
    return res.status(405).json({ status: 'ERROR', error: 'Method not allowed' });
  }
  if (!verifyJarvisAuth(req, res)) return;

  try {
    const userId = await resolveJarvisUserId(req);
    const uidEnc = encodeURIComponent(userId);

    const [coursesTbl, assignmentsTbl, tasksTbl, examsTbl, notesTbl, workspaces] = await Promise.all([
      sbSelect<any>('courses', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('assignments', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('tasks', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('exams', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('notes', `user_id=eq.${uidEnc}&select=*&order=updated_at.desc`).catch(() => []),
      sbSelect<any>('workspaces', `user_id=eq.${uidEnc}&select=data`).catch(() => [])
    ]);

    const ws = workspaces?.[0]?.data || {};
    const rawCourses = coursesTbl.length > 0 ? coursesTbl : Array.isArray(ws.courses) ? ws.courses : [];
    const rawAssignments = assignmentsTbl.length > 0 ? assignmentsTbl : Array.isArray(ws.assignments) ? ws.assignments : [];
    const rawTasks = tasksTbl.length > 0 ? tasksTbl : Array.isArray(ws.tasks) ? ws.tasks : [];
    const rawExams = examsTbl.length > 0 ? examsTbl : Array.isArray(ws.exams) ? ws.exams : [];
    const rawNotes = notesTbl.length > 0 ? notesTbl : Array.isArray(ws.notes) ? ws.notes : [];

    const courseMap = buildCourseNameMap(rawCourses);
    const todayKey = new Date().toISOString().slice(0, 10);

    const courses = rawCourses
      .filter((c: any) => !c.is_archived && !c.isArchived)
      .map((c: any) => ({
        id: String(c.id || ''),
        code: String(c.code || ''),
        name: String(c.name || ''),
        instructor: String(c.instructor || ''),
        meeting_slots: Array.isArray(c.meeting_slots)
          ? c.meeting_slots
          : Array.isArray(c.meetingSlots)
            ? c.meetingSlots
            : []
      }));

    const assignments = rawAssignments.map((a: any) => ({
      id: String(a.id || ''),
      title: String(a.title || ''),
      course: courseMap.get(String(a.course_id || a.courseId || '')) || '',
      status: a.status === 'completed' || a.status === 'submitted' ? 'completed' : 'pending',
      priority: String(a.priority || 'medium'),
      due_date: String(a.due_date || a.dueDate || '').slice(0, 10)
    }));

    const tasks = rawTasks.map((t: any) => ({
      id: String(t.id || ''),
      title: String(t.title || ''),
      course: courseMap.get(String(t.course_id || t.courseId || '')) || '',
      status: t.completed ? 'completed' : 'pending',
      priority: String(t.priority || 'medium'),
      due_date: String(t.due_date || t.dueDate || '').slice(0, 10)
    }));

    const exams = rawExams
      .filter((e: any) => !e.date || String(e.date).slice(0, 10) >= todayKey)
      .sort((a: any, b: any) => String(a.date || '').localeCompare(String(b.date || '')))
      .map((e: any) => ({
        id: String(e.id || ''),
        title: String(e.name || e.title || ''),
        course: courseMap.get(String(e.course_id || e.courseId || '')) || '',
        date: String(e.date || '').slice(0, 10),
        location: String(e.room || e.location || '')
      }));

    const notes = rawNotes
      .filter((n: any) => !n.in_trash && !n.inTrash)
      .map((n: any) => ({
        id: String(n.id || ''),
        course: courseMap.get(String(n.course_id || n.courseId || '')) || '',
        title: String(n.title || ''),
        content: String(n.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      }));

    return res.status(200).json({
      courses,
      assignments,
      tasks,
      exams,
      notes
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      error: err?.message || 'Failed to load dashboard data.'
    });
  }
}
