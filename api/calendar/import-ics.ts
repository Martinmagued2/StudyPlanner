/**
 * Server-side CORS proxy to import external Google Calendar / Samsung Calendar / Apple iCal (.ics) feeds
 * POST /api/calendar/import-ics { url: "https://calendar.google.com/calendar/ical/..." }
 */
export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let body: any = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  } catch {
    body = {};
  }

  let rawUrl = String(body.url || '').trim();
  if (!rawUrl) {
    return res.status(400).json({ ok: false, error: 'Missing calendar iCal (.ics) URL.' });
  }

  if (rawUrl.toLowerCase().startsWith('webcal://')) {
    rawUrl = 'https://' + rawUrl.slice('webcal://'.length);
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid URL format.' });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return res.status(400).json({ ok: false, error: 'Only HTTP/HTTPS calendar URLs are supported.' });
  }

  // Block SSRF to private/local addresses
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    host.endsWith('.internal')
  ) {
    return res.status(403).json({ ok: false, error: 'Private network URLs are not allowed.' });
  }

  try {
    const resp = await fetch(parsed.toString(), {
      headers: { Accept: 'text/calendar, text/plain, */*' }
    });
    if (!resp.ok) {
      return res.status(400).json({
        ok: false,
        error: `Calendar server returned HTTP ${resp.status}. Make sure you copied the "Secret address in iCal format" from Google Calendar.`
      });
    }
    const text = await resp.text();
    if (!text.includes('BEGIN:VCALENDAR')) {
      return res.status(400).json({
        ok: false,
        error: 'The URL did not return a valid .ics calendar file. Use Google Calendar Settings → Integrate calendar → Secret address in iCal format.'
      });
    }
    return res.status(200).json({ ok: true, icsText: text.slice(0, 1_500_000) });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Failed to download calendar feed.' });
  }
}
