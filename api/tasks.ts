import { sbInsert, sbSelect, sbUpdate } from './_lib/supabaseAdmin.js';
import {
  applyCors,
  buildCourseNameMap,
  parseJsonBody,
  resolveCourseIdByLabel,
  resolveJarvisUserId,
  verifyJarvisAuth
} from './_lib/jarvisAuth.js';

/**
 * POST /api/tasks
 * JARVIS Study With Martin Connector — Create, Update, Complete, List tasks or assignments
 * Body: { action: "create" | "update" | "complete" | "list", title, course, due_date, priority, status, task_id, item_type: "task" | "assignment" }
 */
export default async function handler(req: any, res: any) {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ status: 'ERROR', error: 'Method not allowed' });
  }
  if (!verifyJarvisAuth(req, res)) return;

  const body = req.method === 'POST' ? parseJsonBody(req) : {};
  const action = String(body.action || (req.method === 'GET' ? 'list' : 'list')).toLowerCase().trim();
  const itemType = String(body.item_type || req.query?.item_type || 'task').toLowerCase().trim() === 'assignment'
    ? 'assignment'
    : 'task';

  try {
    const userId = await resolveJarvisUserId(req, body);
    const uidEnc = encodeURIComponent(userId);

    const [courses, existingRows] = await Promise.all([
      sbSelect<any>('courses', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>(
        itemType === 'assignment' ? 'assignments' : 'tasks',
        `user_id=eq.${uidEnc}&select=*&order=created_at.desc`
      ).catch(() => [])
    ]);

    const courseMap = buildCourseNameMap(courses);

    const formatItem = (row: any) => ({
      id: String(row.id || ''),
      title: String(row.title || ''),
      course: courseMap.get(String(row.course_id || '')) || '',
      due_date: String(row.due_date || '').slice(0, 10),
      priority: String(row.priority || 'medium'),
      status:
        itemType === 'assignment'
          ? row.status === 'completed' || row.status === 'submitted'
            ? 'completed'
            : 'pending'
          : row.completed
            ? 'completed'
            : 'pending',
      item_type: itemType
    });

    if (action === 'list') {
      const courseFilter = String(body.course || req.query?.course || '').trim().toLowerCase();
      const statusFilter = String(body.status || req.query?.status || '').trim().toLowerCase();

      const filtered = existingRows.filter(row => {
        const formatted = formatItem(row);
        if (courseFilter && !formatted.course.toLowerCase().includes(courseFilter)) return false;
        if (statusFilter && formatted.status !== statusFilter) return false;
        return true;
      });

      return res.status(200).json({
        status: 'SUCCESS',
        task_id: filtered[0]?.id || '',
        items: filtered.map(formatItem)
      });
    }

    if (action === 'create') {
      const title = String(body.title || '').trim();
      if (!title) {
        return res.status(400).json({ status: 'ERROR', error: 'Missing required field: title' });
      }
      const courseId = resolveCourseIdByLabel(courses, body.course);
      const priority = ['low', 'medium', 'high'].includes(String(body.priority || '').toLowerCase())
        ? String(body.priority).toLowerCase()
        : 'medium';
      const dueDate = String(body.due_date || '').trim() || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      const isCompleted = String(body.status || '').toLowerCase() === 'completed';

      if (itemType === 'assignment') {
        const asgId = `asg_jarvis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const record = {
          id: asgId,
          user_id: userId,
          course_id: courseId,
          title,
          description: '',
          type: 'homework',
          status: isCompleted ? 'completed' : 'todo',
          priority,
          due_date: dueDate,
          estimated_minutes: 60,
          links: [],
          steps: [],
          is_broken_down: false
        };
        const ok = await sbInsert('assignments', record);
        if (!ok) {
          return res.status(500).json({ status: 'ERROR', error: 'Failed to create assignment in Supabase.' });
        }
        return res.status(200).json({
          status: 'SUCCESS',
          task_id: asgId,
          items: [formatItem(record)]
        });
      } else {
        const taskId = `task_jarvis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const record = {
          id: taskId,
          user_id: userId,
          course_id: courseId,
          title,
          description: '',
          due_date: dueDate,
          priority,
          tags: ['jarvis'],
          completed: isCompleted,
          completed_at: isCompleted ? new Date().toISOString() : null,
          subtasks: [],
          source: 'ai'
        };
        const ok = await sbInsert('tasks', record);
        if (!ok) {
          return res.status(500).json({ status: 'ERROR', error: 'Failed to create task in Supabase.' });
        }
        return res.status(200).json({
          status: 'SUCCESS',
          task_id: taskId,
          items: [formatItem(record)]
        });
      }
    }

    // Locate target item by task_id or fuzzy title match
    const findTarget = () => {
      const idParam = String(body.task_id || '').trim();
      if (idParam) return existingRows.find(r => String(r.id) === idParam);
      const titleParam = String(body.title || '').trim().toLowerCase();
      if (!titleParam) return undefined;
      return existingRows.find(r => String(r.title || '').toLowerCase().includes(titleParam));
    };

    const target = findTarget();
    if (!target) {
      return res.status(404).json({ status: 'ERROR', error: `Matching ${itemType} not found.` });
    }

    const table = itemType === 'assignment' ? 'assignments' : 'tasks';
    const updates: Record<string, any> = {};

    if (action === 'complete') {
      if (itemType === 'assignment') {
        updates.status = 'completed';
      } else {
        updates.completed = true;
        updates.completed_at = new Date().toISOString();
      }
    } else if (action === 'update') {
      if (body.title) updates.title = String(body.title).trim();
      if (body.due_date) updates.due_date = String(body.due_date).trim();
      if (body.priority && ['low', 'medium', 'high'].includes(String(body.priority).toLowerCase())) {
        updates.priority = String(body.priority).toLowerCase();
      }
      if (body.course) {
        const cid = resolveCourseIdByLabel(courses, body.course);
        if (cid) updates.course_id = cid;
      }
      if (body.status) {
        const isDone = String(body.status).toLowerCase() === 'completed';
        if (itemType === 'assignment') {
          updates.status = isDone ? 'completed' : 'todo';
        } else {
          updates.completed = isDone;
          updates.completed_at = isDone ? new Date().toISOString() : null;
        }
      }
    } else {
      return res.status(400).json({ status: 'ERROR', error: `Unsupported action: ${action}` });
    }

    const ok = await sbUpdate(table, `id=eq.${encodeURIComponent(target.id)}&user_id=eq.${uidEnc}`, updates);
    if (!ok) {
      return res.status(500).json({ status: 'ERROR', error: `Failed to update ${itemType} in Supabase.` });
    }

    return res.status(200).json({
      status: 'SUCCESS',
      task_id: String(target.id),
      items: [formatItem({ ...target, ...updates })]
    });
  } catch (err: any) {
    return res.status(500).json({ status: 'ERROR', error: err?.message || 'Tasks endpoint error.' });
  }
}
