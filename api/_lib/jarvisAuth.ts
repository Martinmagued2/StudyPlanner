import { sbSelect } from './supabaseAdmin.js';

export function applyCors(req: any, res: any): boolean {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-API-Key');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

/**
 * Optional Bearer token authentication for JARVIS connector.
 * Checks STUDY_WITH_MARTIN_API_TOKEN / JARVIS_API_TOKEN / JARVIS_API_KEY in Vercel env.
 * If configured, requires matching `Authorization: Bearer <token>` (or `x-api-key`).
 */
export function verifyJarvisAuth(req: any, res: any): boolean {
  const expected = (
    process.env.STUDY_WITH_MARTIN_API_TOKEN ||
    process.env.JARVIS_API_TOKEN ||
    process.env.JARVIS_API_KEY ||
    ''
  ).trim();
  if (!expected) return true;

  const authHeader = String(req.headers?.authorization || req.headers?.Authorization || '').trim();
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
  const xApiKey = String(req.headers?.['x-api-key'] || '').trim();
  const queryToken = String(req.query?.token || '').trim();

  if (bearer === expected || xApiKey === expected || queryToken === expected) {
    return true;
  }

  res.status(401).json({
    status: 'ERROR',
    error: 'Unauthorized: invalid or missing Bearer token.'
  });
  return false;
}

export function parseJsonBody(req: any): Record<string, any> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return typeof req.body === 'object' ? req.body : {};
}

export async function resolveJarvisUserId(req: any, body?: Record<string, any>): Promise<string> {
  const explicit = String(
    body?.user_id || req.query?.userId || process.env.JARVIS_USER_ID || ''
  ).trim();
  if (explicit) return explicit;

  // Auto-resolve the owner's active non-demo user_id from Supabase
  const [courses, workspaces, profiles] = await Promise.all([
    sbSelect<any>('courses', 'select=user_id&limit=10').catch(() => []),
    sbSelect<any>('workspaces', 'select=user_id&limit=10').catch(() => []),
    sbSelect<any>('profiles', 'select=id&limit=10').catch(() => [])
  ]);

  const candidates = [
    ...courses.map(c => String(c.user_id || '')),
    ...workspaces.map(w => String(w.user_id || '')),
    ...profiles.map(p => String(p.id || ''))
  ].filter(id => id && id !== 'demo');

  return candidates[0] || 'usr_martin_40gmail_com';
}

export function resolveCourseIdByLabel(courses: any[], courseLabel?: string): string | null {
  const q = String(courseLabel || '').trim().toLowerCase();
  if (!q) return null;
  const exact = courses.find(
    c =>
      String(c.id || '').toLowerCase() === q ||
      String(c.code || '').toLowerCase() === q ||
      String(c.name || '').toLowerCase() === q
  );
  if (exact) return String(exact.id);
  const partial = courses.find(
    c =>
      String(c.name || '').toLowerCase().includes(q) ||
      String(c.code || '').toLowerCase().includes(q)
  );
  return partial ? String(partial.id) : null;
}

export function buildCourseNameMap(courses: any[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of courses) {
    if (c?.id) map.set(String(c.id), String(c.name || c.code || 'General'));
  }
  return map;
}
