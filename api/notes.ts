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
 * POST /api/notes
 * JARVIS Study With Martin Connector — Create, Update, List, Search, Delete notes
 * Body: { action: "create" | "update" | "list" | "search" | "delete", course, title, content, note_id }
 */
function stripHtml(html: string): string {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function toSafeHtml(content: string): string {
  const raw = String(content || '').trim();
  if (!raw) return '<p></p>';
  if (/<[a-z][\s\S]*>/i.test(raw)) return raw;
  return raw
    .split(/\r?\n\r?\n/)
    .map(p => `<p>${p.replace(/\r?\n/g, '<br/>')}</p>`)
    .join('');
}

export default async function handler(req: any, res: any) {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ status: 'ERROR', error: 'Method not allowed' });
  }
  if (!verifyJarvisAuth(req, res)) return;

  const body = req.method === 'POST' ? parseJsonBody(req) : {};
  const action = String(body.action || (req.method === 'GET' ? 'list' : 'list')).toLowerCase().trim();

  try {
    const userId = await resolveJarvisUserId(req, body);
    const uidEnc = encodeURIComponent(userId);

    const [courses, allNotes] = await Promise.all([
      sbSelect<any>('courses', `user_id=eq.${uidEnc}&select=*`).catch(() => []),
      sbSelect<any>('notes', `user_id=eq.${uidEnc}&select=*&order=updated_at.desc`).catch(() => [])
    ]);

    const courseMap = buildCourseNameMap(courses);
    const activeNotes = allNotes.filter(n => !n.in_trash);

    const formatNote = (n: any) => ({
      id: String(n.id || ''),
      course: courseMap.get(String(n.course_id || '')) || '',
      title: String(n.title || ''),
      content: stripHtml(n.content || ''),
      updated_at: n.updated_at || n.created_at || ''
    });

    if (action === 'list') {
      const courseFilter = String(body.course || req.query?.course || '').trim().toLowerCase();
      const filtered = courseFilter
        ? activeNotes.filter(n => {
            const cname = (courseMap.get(String(n.course_id || '')) || '').toLowerCase();
            return cname.includes(courseFilter) || String(n.course_id || '').toLowerCase() === courseFilter;
          })
        : activeNotes;

      return res.status(200).json({
        status: 'SUCCESS',
        note_id: filtered[0]?.id || '',
        notes: filtered.map(formatNote)
      });
    }

    if (action === 'search') {
      const q = String(body.content || body.title || body.query || '').trim().toLowerCase();
      const matched = activeNotes.filter(n => {
        if (!q) return true;
        return (
          String(n.title || '').toLowerCase().includes(q) ||
          stripHtml(n.content || '').toLowerCase().includes(q) ||
          (courseMap.get(String(n.course_id || '')) || '').toLowerCase().includes(q)
        );
      });

      return res.status(200).json({
        status: 'SUCCESS',
        note_id: matched[0]?.id || '',
        notes: matched.map(formatNote)
      });
    }

    if (action === 'create') {
      const title = String(body.title || '').trim() || 'JARVIS Note';
      const contentHtml = toSafeHtml(String(body.content || ''));
      const courseId = resolveCourseIdByLabel(courses, body.course);
      const noteId = `note_jarvis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();

      const record = {
        id: noteId,
        user_id: userId,
        course_id: courseId,
        title,
        content: contentHtml,
        blocks: [],
        tags: ['jarvis'],
        pinned: false,
        is_favorite: false,
        is_archived: false,
        in_trash: false,
        highlighted_terms: [],
        created_at: nowIso,
        updated_at: nowIso
      };

      const ok = await sbInsert('notes', record);
      if (!ok) {
        return res.status(500).json({ status: 'ERROR', error: 'Failed to save note to Supabase.' });
      }

      return res.status(200).json({
        status: 'SUCCESS',
        note_id: noteId,
        notes: [formatNote(record)]
      });
    }

    if (action === 'update') {
      const targetId =
        String(body.note_id || '').trim() ||
        activeNotes.find(n => String(n.title || '').toLowerCase() === String(body.title || '').trim().toLowerCase())?.id ||
        '';
      if (!targetId) {
        return res.status(404).json({ status: 'ERROR', error: 'Note not found. Provide a valid note_id or exact title.' });
      }

      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (body.title) updates.title = String(body.title).trim();
      if (body.content !== undefined) updates.content = toSafeHtml(String(body.content));
      if (body.course) {
        const cid = resolveCourseIdByLabel(courses, body.course);
        if (cid) updates.course_id = cid;
      }

      const ok = await sbUpdate('notes', `id=eq.${encodeURIComponent(targetId)}&user_id=eq.${uidEnc}`, updates);
      if (!ok) {
        return res.status(500).json({ status: 'ERROR', error: 'Failed to update note in Supabase.' });
      }

      const existing = activeNotes.find(n => n.id === targetId) || { id: targetId };
      return res.status(200).json({
        status: 'SUCCESS',
        note_id: targetId,
        notes: [formatNote({ ...existing, ...updates })]
      });
    }

    if (action === 'delete') {
      const targetId =
        String(body.note_id || '').trim() ||
        activeNotes.find(n => String(n.title || '').toLowerCase() === String(body.title || '').trim().toLowerCase())?.id ||
        '';
      if (!targetId) {
        return res.status(404).json({ status: 'ERROR', error: 'Note not found to delete.' });
      }

      const ok = await sbUpdate('notes', `id=eq.${encodeURIComponent(targetId)}&user_id=eq.${uidEnc}`, {
        in_trash: true,
        updated_at: new Date().toISOString()
      });
      if (!ok) {
        return res.status(500).json({ status: 'ERROR', error: 'Failed to delete note in Supabase.' });
      }

      return res.status(200).json({
        status: 'SUCCESS',
        note_id: targetId,
        notes: []
      });
    }

    return res.status(400).json({ status: 'ERROR', error: `Unsupported action: ${action}` });
  } catch (err: any) {
    return res.status(500).json({ status: 'ERROR', error: err?.message || 'Notes endpoint error.' });
  }
}
