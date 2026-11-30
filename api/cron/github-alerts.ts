import { sbInsert, sbSelect } from '../_lib/supabaseAdmin.js';
import { sendViaGmailSmtp } from '../_lib/gmailMailer.js';

/**
 * Webhook-Free GitHub Activity Email Poller (works on ALL repos you can read, even without Admin/Webhook access!)
 * Triggered via cron-job.org every 5-15 minutes:
 *   GET /api/cron/github-alerts?secret=YOUR_CRON_SECRET
 *
 * Requires in Vercel Environment Variables:
 *   - CRON_SECRET
 *   - GITHUB_TOKEN (Personal Access Token with scopes: repo, read:org, notifications, read:user)
 *   - GMAIL_USER & GMAIL_APP_PASSWORD (and optional GITHUB_ALERT_EMAIL)
 */

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface AlertEvent {
  uid: string;
  repo: string;
  title: string;
  message: string;
  priority: 'urgent' | 'high' | 'medium';
  actor: string;
  url: string;
  createdAt: string;
  extraLines?: string[];
}

async function ghGet<T = any>(path: string, token: string): Promise<T | null> {
  try {
    const resp = await fetch(`https://api.github.com${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'Nook-StudyPlanner-Alerts'
      }
    });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

function renderAlertEmail(ev: AlertEvent, appUrl: string): { subject: string; html: string } {
  const badgeColor =
    ev.priority === 'urgent' ? '#dc2626' : ev.priority === 'high' ? '#2563eb' : '#475569';
  const badgeLabel =
    ev.priority === 'urgent' ? 'URGENT' : ev.priority === 'high' ? 'IMPORTANT' : 'UPDATE';

  const extraHtml =
    ev.extraLines && ev.extraLines.length > 0
      ? `<ul style="margin:12px 0 0;padding-left:18px;color:#334155;font-size:13px;line-height:1.6;">
          ${ev.extraLines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}
        </ul>`
      : '';

  return {
    subject: `[GitHub] ${ev.title}`,
    html: `
    <div style="font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;background:#f8fafc;padding:28px 16px;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px 28px;">
        <div style="margin-bottom:14px;">
          <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${badgeColor};color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.04em;">
            ${badgeLabel} · GITHUB
          </span>
          <span style="margin-left:10px;font-size:12px;color:#64748b;font-family:monospace;">
            ${escapeHtml(ev.repo)}
          </span>
        </div>
        <h2 style="margin:0 0 10px;font-size:18px;color:#0f172a;line-height:1.35;">
          ${escapeHtml(ev.title)}
        </h2>
        <p style="margin:0;font-size:14px;color:#334155;line-height:1.6;">
          ${escapeHtml(ev.message)}
        </p>
        ${extraHtml}
        <div style="margin-top:20px;padding-top:16px;border-top:1px solid #f1f5f9;">
          ${
            ev.url
              ? `<a href="${escapeHtml(ev.url)}" style="display:inline-block;padding:9px 16px;border-radius:8px;background:#0f172a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;margin-right:8px;">Open on GitHub →</a>`
              : ''
          }
          <a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:9px 16px;border-radius:8px;background:#f1f5f9;color:#0f172a;text-decoration:none;font-size:13px;font-weight:600;">Open StudyPlanner</a>
        </div>
        <p style="margin:18px 0 0;font-size:11px;color:#94a3b8;">
          Actor: @${escapeHtml(ev.actor)} · ${escapeHtml(new Date(ev.createdAt).toUTCString())}
        </p>
      </div>
    </div>`
  };
}

export default async function handler(req: any, res: any) {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (!cronSecret) {
    return res.status(503).json({ ok: false, error: 'CRON_SECRET is not configured in Vercel.' });
  }
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  const querySecret = req.query?.secret || '';
  if (authHeader !== `Bearer ${cronSecret}` && querySecret !== cronSecret) {
    return res.status(401).json({ ok: false, error: 'Unauthorized invocation.' });
  }

  const ghToken = (process.env.GITHUB_TOKEN || process.env.GITHUB_PAT || '').trim();
  if (!ghToken) {
    return res.status(503).json({
      ok: false,
      error: 'GITHUB_TOKEN is missing in Vercel Environment Variables. Add a GitHub Personal Access Token (repo, read:org, notifications, read:user).'
    });
  }

  const recipientEmail = (process.env.GITHUB_ALERT_EMAIL || process.env.GMAIL_USER || '').trim();
  if (!recipientEmail) {
    return res.status(503).json({
      ok: false,
      error: 'GMAIL_USER (or GITHUB_ALERT_EMAIL) is missing in Vercel Environment Variables.'
    });
  }

  // Only consider events from the last N minutes (default 60m) so first run never spams old history
  const lookbackMinutes = Math.min(1440, Math.max(5, Number(req.query?.minutes || 60) || 60));
  const cutoffMs = Date.now() - lookbackMinutes * 60 * 1000;
  const appUrl =
    process.env.APP_BASE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'https://study-planner-brown-one.vercel.app');

  try {
    const me = await ghGet<any>('/user', ghToken);
    if (!me?.login) {
      return res.status(401).json({ ok: false, error: 'GITHUB_TOKEN is invalid or expired.' });
    }
    const myLogin = String(me.login);

    // Load previously emailed GitHub alert IDs for deduplication
    const existingLogs = await sbSelect<any>(
      'email_notification_logs',
      `notification_type=eq.github_activity&select=entity_id&order=sent_at.desc&limit=500`
    ).catch(() => []);
    const alreadySent = new Set<string>(existingLogs.map(l => String(l.entity_id || '')));

    const candidates: AlertEvent[] = [];

    // 1. Open PR Review Requests assigned to me (across ALL repos)
    const rrSearch = await ghGet<any>(
      `/search/issues?q=${encodeURIComponent('is:pr is:open review-requested:@me')}&sort=updated&order=desc&per_page=15`,
      ghToken
    );
    for (const item of rrSearch?.items || []) {
      const updatedMs = new Date(item.updated_at || 0).getTime();
      if (updatedMs < cutoffMs) continue;
      const repo = String(item.repository_url || '').replace('https://api.github.com/repos/', '');
      candidates.push({
        uid: `rr_${item.id}_${String(item.updated_at).slice(0, 16)}`,
        repo,
        title: `Review Requested: ${repo}#${item.number}`,
        message: `@${item.user?.login || 'teammate'} requested your review on "${item.title}".`,
        priority: 'urgent',
        actor: item.user?.login || 'github',
        url: item.html_url || `https://github.com/${repo}`,
        createdAt: item.updated_at
      });
    }

    // 2. GitHub Notifications inbox (mentions, review comments, PR approvals, assignments)
    const notifs = await ghGet<any[]>('/notifications?all=false&per_page=25', ghToken);
    for (const n of notifs || []) {
      const updatedMs = new Date(n.updated_at || 0).getTime();
      if (updatedMs < cutoffMs) continue;
      const repo = String(n.repository?.full_name || '');
      const reason = String(n.reason || 'update');
      const subjectUrl = String(n.subject?.url || '');
      const numMatch = subjectUrl.match(/\/(pulls|issues)\/(\d+)$/);
      const webUrl = numMatch
        ? `https://github.com/${repo}/${numMatch[1] === 'pulls' ? 'pull' : 'issues'}/${numMatch[2]}`
        : `https://github.com/${repo}`;

      candidates.push({
        uid: `notif_${n.id}_${String(n.updated_at).slice(0, 16)}`,
        repo,
        title: `${reason.replace(/_/g, ' ').toUpperCase()}: ${n.subject?.title || repo}`,
        message: `New ${reason.replace(/_/g, ' ')} activity in ${repo}: "${n.subject?.title || 'Update'}".`,
        priority: reason === 'review_requested' ? 'urgent' : reason === 'mention' || reason === 'assign' ? 'high' : 'medium',
        actor: 'github',
        url: webUrl,
        createdAt: n.updated_at
      });
    }

    // 3. Recent Pushes, Merges, PRs, Issues & Releases across ALL accessible repos (even without Admin/Webhooks!)
    const repos = await ghGet<any[]>('/user/repos?sort=pushed&direction=desc&per_page=15', ghToken);
    const recentRepos = (repos || []).filter(r => new Date(r.pushed_at || r.updated_at || 0).getTime() >= cutoffMs).slice(0, 10);

    const eventBatches = await Promise.all(
      recentRepos.map(r => ghGet<any[]>(`/repos/${r.full_name}/events?per_page=8`, ghToken))
    );

    for (const batch of eventBatches) {
      for (const ev of batch || []) {
        const createdMs = new Date(ev.created_at || 0).getTime();
        if (createdMs < cutoffMs) continue;
        const repo = String(ev.repo?.name || '');
        const actor = String(ev.actor?.login || 'teammate');
        const p = ev.payload || {};

        let title = '';
        let message = '';
        let priority: 'urgent' | 'high' | 'medium' = 'medium';
        let url = `https://github.com/${repo}`;
        let extraLines: string[] = [];

        if (ev.type === 'PushEvent') {
          const branch = String(p.ref || '').replace('refs/heads/', '');
          const commits = Array.isArray(p.commits) ? p.commits : [];
          title = `${commits.length || 1} commit(s) pushed to ${repo}@${branch}`;
          message = `@${actor} pushed to ${branch} in ${repo}.`;
          priority = ['main', 'master', 'production', 'develop'].includes(branch) ? 'high' : 'medium';
          extraLines = commits.slice(0, 5).map((c: any) => `${String(c.sha || '').slice(0, 7)} — ${String(c.message || '').split('\n')[0]}`);
          url = `https://github.com/${repo}/commits/${encodeURIComponent(branch)}`;
        } else if (ev.type === 'PullRequestEvent' && p.pull_request) {
          const pr = p.pull_request;
          const act = p.action === 'closed' && pr.merged ? 'merged' : String(p.action || 'updated');
          title = `PR #${pr.number} ${act}: ${pr.title}`;
          message = `@${actor} ${act} PR #${pr.number} in ${repo} (${pr.head?.ref || ''} → ${pr.base?.ref || ''}).`;
          priority = act === 'merged' || act === 'opened' ? 'high' : 'medium';
          url = pr.html_url || url;
        } else if (ev.type === 'PullRequestReviewEvent' && p.pull_request) {
          const pr = p.pull_request;
          const state = String(p.review?.state || 'reviewed').replace(/_/g, ' ');
          title = `PR #${pr.number} ${state} (${repo})`;
          message = `@${actor} submitted a review (${state}) on "${pr.title}".`;
          priority = state.includes('changes') ? 'urgent' : 'high';
          url = p.review?.html_url || pr.html_url || url;
        } else if (ev.type === 'IssuesEvent' && p.issue) {
          title = `Issue #${p.issue.number} ${p.action || 'updated'}: ${p.issue.title}`;
          message = `@${actor} ${p.action || 'updated'} issue #${p.issue.number} in ${repo}.`;
          url = p.issue.html_url || url;
        } else if (ev.type === 'IssueCommentEvent' && p.issue) {
          title = `New Comment on ${repo}#${p.issue.number}`;
          message = `@${actor}: "${String(p.comment?.body || '').slice(0, 140)}"`;
          url = p.comment?.html_url || p.issue.html_url || url;
        } else if (ev.type === 'ReleaseEvent' && p.release) {
          title = `New Release ${p.release.tag_name} in ${repo}`;
          message = `@${actor} published ${p.release.name || p.release.tag_name}.`;
          priority = 'high';
          url = p.release.html_url || url;
        } else if (ev.type === 'CreateEvent' || ev.type === 'DeleteEvent') {
          title = `${p.ref_type || 'branch'} ${ev.type === 'CreateEvent' ? 'created' : 'deleted'}: ${p.ref || ''} (${repo})`;
          message = `@${actor} ${ev.type === 'CreateEvent' ? 'created' : 'deleted'} ${p.ref_type || 'branch'} "${p.ref || ''}" in ${repo}.`;
        }

        if (title) {
          candidates.push({
            uid: `ev_${ev.id}`,
            repo,
            title,
            message,
            priority,
            actor,
            url,
            createdAt: ev.created_at,
            extraLines
          });
        }
      }
    }

    // Deduplicate against Supabase logs & within this batch, cap at 10 emails per run
    const seenBatch = new Set<string>();
    const fresh = candidates
      .filter(c => {
        if (alreadySent.has(c.uid) || seenBatch.has(c.uid)) return false;
        seenBatch.add(c.uid);
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 10);

    const results: Array<{ uid: string; title: string; ok: boolean; error?: string }> = [];
    const todayKey = new Date().toISOString().slice(0, 10);

    for (const ev of fresh) {
      const rendered = renderAlertEmail(ev, appUrl);
      const sent = await sendViaGmailSmtp(recipientEmail, rendered.subject, rendered.html);
      await sbInsert('email_notification_logs', {
        id: `ghlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        user_id: `github_${myLogin}`,
        recipient_email: recipientEmail,
        notification_type: 'github_activity',
        entity_id: ev.uid,
        days_before: 0,
        scheduled_for_date: todayKey,
        subject: rendered.subject,
        status: sent.ok ? 'sent' : 'failed',
        provider_message_id: sent.id || null,
        error_message: sent.error || null,
        retry_count: sent.retries
      }).catch(() => false);

      results.push({ uid: ev.uid, title: ev.title, ok: sent.ok, error: sent.error });
    }

    return res.status(200).json({
      ok: true,
      githubUser: myLogin,
      reposChecked: recentRepos.length,
      eventsFound: candidates.length,
      emailsSent: results.filter(r => r.ok).length,
      details: results
    });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'GitHub alerts poller failed.' });
  }
}
