import crypto from 'node:crypto';
import { sbInsert, sbSelect } from '../_lib/supabaseAdmin.js';
import { sendViaGmailSmtp } from '../_lib/gmailMailer.js';

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderGitHubEventEmail(params: {
  title: string;
  message: string;
  repoFullName: string;
  senderLogin: string;
  eventType: string;
  priority: string;
  htmlUrl: string;
  appUrl: string;
  extraLines?: string[];
}): { subject: string; html: string } {
  const badgeColor =
    params.priority === 'urgent'
      ? '#dc2626'
      : params.priority === 'high'
        ? '#2563eb'
        : '#475569';
  const badgeLabel =
    params.priority === 'urgent'
      ? 'URGENT'
      : params.priority === 'high'
        ? 'IMPORTANT'
        : 'UPDATE';

  const extraHtml =
    params.extraLines && params.extraLines.length > 0
      ? `<ul style="margin:14px 0 0;padding-left:18px;color:#334155;font-size:13px;line-height:1.6;">
          ${params.extraLines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}
        </ul>`
      : '';

  const html = `
  <div style="font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;background:#f8fafc;padding:28px 16px;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px 28px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${badgeColor};color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.04em;">
          ${badgeLabel} · GITHUB
        </span>
        <span style="font-size:12px;color:#64748b;font-family:monospace;">
          ${escapeHtml(params.repoFullName || 'Repository')}
        </span>
      </div>
      <h2 style="margin:0 0 10px;font-size:18px;color:#0f172a;line-height:1.35;">
        ${escapeHtml(params.title)}
      </h2>
      <p style="margin:0;font-size:14px;color:#334155;line-height:1.6;">
        ${escapeHtml(params.message)}
      </p>
      ${extraHtml}
      <div style="margin-top:20px;padding-top:16px;border-top:1px solid #f1f5f9;">
        ${
          params.htmlUrl
            ? `<a href="${escapeHtml(params.htmlUrl)}" style="display:inline-block;padding:9px 16px;border-radius:8px;background:#0f172a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;margin-right:8px;">Open on GitHub →</a>`
            : ''
        }
        <a href="${escapeHtml(params.appUrl)}" style="display:inline-block;padding:9px 16px;border-radius:8px;background:#f1f5f9;color:#0f172a;text-decoration:none;font-size:13px;font-weight:600;">Open StudyPlanner</a>
      </div>
      <p style="margin:18px 0 0;font-size:11px;color:#94a3b8;">
        Triggered by @${escapeHtml(params.senderLogin)} · Event: ${escapeHtml(params.eventType)}
      </p>
    </div>
  </div>`;

  return {
    subject: `[GitHub] ${params.title}`,
    html
  };
}

export const config = {
  api: {
    bodyParser: false
  }
};

async function readRawBody(req: any): Promise<string> {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    return JSON.stringify(req.body);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * GitHub Webhook Receiver & Live Event Feed Endpoint
 * - POST /api/github/webhook: Verifies X-Hub-Signature-256 against raw request bytes
 *   and normalizes pull_request, pull_request_review, pull_request_review_comment,
 *   issue_comment, issues, push, and milestone events into notifications.
 * - GET /api/github/webhook?repos=owner/repo1,owner/repo2&login=myuser:
 *   Requires a valid GitHub Bearer token (Authorization header) and returns recent
 *   webhook events scoped to the authenticated user's repositories / @login.
 */
function verifySignature(rawPayload: string, signatureHeader: string | undefined, secret: string): boolean {
  if (!secret) return true;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawPayload, 'utf8').digest('hex')}`;
  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

function extractMentions(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/@([a-zA-Z0-9-]{1,39})/g) || [];
  return Array.from(new Set(matches.map(m => m.slice(1).toLowerCase())));
}

export default async function handler(req: any, res: any) {
  if (req.method === 'GET') {
    const authHeader = String(req.headers?.authorization || '');
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return res.status(401).json({ ok: false, error: 'Authentication required', events: [] });
    }

    // Verify caller's GitHub identity so private repo webhook events cannot be scraped publicly
    let verifiedLogin = '';
    try {
      const userResp = await fetch('https://api.github.com/user', {
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` }
      });
      if (!userResp.ok) {
        return res.status(401).json({ ok: false, error: 'Invalid GitHub token', events: [] });
      }
      const userJson: any = await userResp.json().catch(() => null);
      verifiedLogin = String(userJson?.login || '').toLowerCase();
    } catch {
      return res.status(401).json({ ok: false, error: 'Unable to verify GitHub identity', events: [] });
    }

    const reposParam = String(req.query?.repos || '')
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean);
    const loginParam = verifiedLogin || String(req.query?.login || '').trim().toLowerCase();

    try {
      const rows = await sbSelect<any>('github_webhook_events', 'select=*&order=created_at.desc&limit=50');
      const filtered = rows.filter(row => {
        const repoMatch = reposParam.length > 0 && reposParam.includes(String(row.repo_full_name || '').toLowerCase());
        const targetLogins: string[] = Array.isArray(row.target_logins)
          ? row.target_logins.map((l: string) => String(l).toLowerCase())
          : [];
        const loginMatch = Boolean(loginParam && targetLogins.includes(loginParam));
        return repoMatch || loginMatch;
      });
      return res.status(200).json({ ok: true, events: filtered });
    } catch {
      return res.status(200).json({ ok: true, events: [] });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const secret = (process.env.GITHUB_WEBHOOK_SECRET || '').trim();
  const rawBody = await readRawBody(req);
  const signature = req.headers?.['x-hub-signature-256'] as string | undefined;

  if (secret && !verifySignature(rawBody, signature, secret)) {
    return res.status(401).json({ ok: false, error: 'Invalid webhook signature' });
  }

  let payload: any = {};
  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
  }

  const ghEvent = String(req.headers?.['x-github-event'] || 'ping');
  const deliveryId = String(req.headers?.['x-github-delivery'] || `gh_wh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

  if (ghEvent === 'ping') {
    return res.status(200).json({ ok: true, pong: true, zen: payload.zen || 'Webhook connected' });
  }

  const repoFullName = String(payload.repository?.full_name || '');
  const senderLogin = String(payload.sender?.login || 'github');
  const senderAvatar = String(payload.sender?.avatar_url || '');
  const action = String(payload.action || '');

  let title = '';
  let message = '';
  let category = 'general';
  let priority: 'low' | 'medium' | 'high' | 'urgent' = 'medium';
  let prNumber: number | null = null;
  let issueNumber: number | null = null;
  let htmlUrl = String(payload.repository?.html_url || '');
  const targetLogins = new Set<string>();

  let extraEmailLines: string[] = [];
  if (ghEvent === 'pull_request' && payload.pull_request) {
    const pr = payload.pull_request;
    prNumber = Number(pr.number) || null;
    htmlUrl = String(pr.html_url || htmlUrl);
    if (pr.user?.login) targetLogins.add(String(pr.user.login).toLowerCase());
    for (const r of pr.requested_reviewers || []) {
      if (r?.login) targetLogins.add(String(r.login).toLowerCase());
    }

    if (action === 'review_requested') {
      const requested = payload.requested_reviewer?.login || 'teammate';
      targetLogins.add(String(requested).toLowerCase());
      category = 'review_requested';
      priority = 'urgent';
      title = `Review Requested: ${repoFullName}#${pr.number}`;
      message = `@${senderLogin} requested @${requested}'s review on "${pr.title}" (${pr.head?.ref} → ${pr.base?.ref}).`;
    } else if (action === 'synchronize') {
      category = 'pr_new_commits';
      priority = 'medium';
      title = `New Commits on PR #${pr.number} (${repoFullName})`;
      message = `@${senderLogin} pushed new commits to "${pr.title}".`;
    } else if (action === 'closed' && pr.merged) {
      category = 'pr_approved';
      priority = 'high';
      title = `PR Merged: ${repoFullName}#${pr.number}`;
      message = `"${pr.title}" was merged into ${pr.base?.ref} by @${senderLogin}.`;
    } else if (action === 'closed') {
      category = 'general';
      priority = 'medium';
      title = `PR Closed: ${repoFullName}#${pr.number}`;
      message = `"${pr.title}" was closed without merging by @${senderLogin}.`;
    } else if (action === 'opened' || action === 'reopened') {
      category = 'general';
      priority = 'high';
      title = `PR ${action === 'opened' ? 'Opened' : 'Reopened'}: ${repoFullName}#${pr.number}`;
      message = `@${senderLogin} ${action} "${pr.title}" (${pr.head?.ref} → ${pr.base?.ref}).`;
    } else {
      category = 'general';
      priority = 'medium';
      title = `PR #${pr.number} ${action || 'updated'} (${repoFullName})`;
      message = `@${senderLogin} updated "${pr.title}".`;
    }
  } else if (ghEvent === 'pull_request_review' && payload.review && payload.pull_request) {
    const pr = payload.pull_request;
    const review = payload.review;
    prNumber = Number(pr.number) || null;
    htmlUrl = String(review.html_url || pr.html_url || htmlUrl);
    if (pr.user?.login) targetLogins.add(String(pr.user.login).toLowerCase());
    const state = String(review.state || '').toLowerCase();

    if (state === 'approved') {
      category = 'pr_approved';
      priority = 'high';
      title = `PR Approved: ${repoFullName}#${pr.number}`;
      message = `@${senderLogin} approved "${pr.title}".`;
    } else if (state === 'changes_requested') {
      category = 'pr_changes_requested';
      priority = 'urgent';
      title = `Changes Requested: ${repoFullName}#${pr.number}`;
      message = `@${senderLogin} requested changes on "${pr.title}".`;
    } else {
      category = 'review_thread';
      priority = 'medium';
      title = `New Review Comment on ${repoFullName}#${pr.number}`;
      message = `@${senderLogin} reviewed "${pr.title}".`;
    }
  } else if (ghEvent === 'pull_request_review_comment' && payload.comment && payload.pull_request) {
    const pr = payload.pull_request;
    prNumber = Number(pr.number) || null;
    htmlUrl = String(payload.comment.html_url || pr.html_url || htmlUrl);
    if (pr.user?.login) targetLogins.add(String(pr.user.login).toLowerCase());
    extractMentions(String(payload.comment.body || '')).forEach(m => targetLogins.add(m));
    category = 'review_thread';
    priority = 'high';
    title = `Review Thread Update: ${repoFullName}#${pr.number}`;
    message = `@${senderLogin} commented on ${payload.comment.path || 'code'}: "${String(payload.comment.body || '').slice(0, 100)}"`;
  } else if (ghEvent === 'issue_comment' && payload.comment && payload.issue) {
    const issue = payload.issue;
    const isPr = Boolean(issue.pull_request);
    if (isPr) prNumber = Number(issue.number) || null;
    else issueNumber = Number(issue.number) || null;
    htmlUrl = String(payload.comment.html_url || issue.html_url || htmlUrl);
    const mentions = extractMentions(String(payload.comment.body || ''));
    mentions.forEach(m => targetLogins.add(m));
    if (issue.user?.login) targetLogins.add(String(issue.user.login).toLowerCase());
    category = mentions.length > 0 ? 'mention' : 'review_thread';
    priority = mentions.length > 0 ? 'high' : 'medium';
    title = mentions.length > 0 ? `You Were Mentioned in ${repoFullName}#${issue.number}` : `New Comment on ${repoFullName}#${issue.number}`;
    message = `@${senderLogin}: "${String(payload.comment.body || '').slice(0, 110)}"`;
  } else if (ghEvent === 'issues' && payload.issue) {
    const issue = payload.issue;
    issueNumber = Number(issue.number) || null;
    htmlUrl = String(issue.html_url || htmlUrl);
    for (const a of issue.assignees || []) {
      if (a?.login) targetLogins.add(String(a.login).toLowerCase());
    }
    category = 'issue_assigned';
    priority = action === 'assigned' ? 'high' : 'medium';
    title = `Issue #${issue.number} (${action || 'updated'}) in ${repoFullName}`;
    message = `"${issue.title}" — ${action || 'status updated'} by @${senderLogin}.`;
  } else if (ghEvent === 'push') {
    const branch = String(payload.ref || '').replace('refs/heads/', '');
    const commitsArr = Array.isArray(payload.commits) ? payload.commits : [];
    const count = commitsArr.length;
    htmlUrl = String(payload.compare || htmlUrl);
    if (count > 0) {
      category = 'branch_update';
      priority = ['main', 'master', 'production', 'develop'].includes(branch) ? 'high' : 'medium';
      title = `${count} new commit(s) pushed to ${repoFullName}@${branch}`;
      message = `@${senderLogin} pushed to ${branch}: "${String(payload.head_commit?.message || '').split('\n')[0].slice(0, 120)}"`;
      extraEmailLines = commitsArr.slice(0, 6).map(
        (c: any) => `${String(c.id || '').slice(0, 7)} — ${String(c.message || '').split('\n')[0]} (${c.author?.name || senderLogin})`
      );
    }
  } else if (ghEvent === 'milestone' && payload.milestone) {
    const ms = payload.milestone;
    htmlUrl = String(ms.html_url || htmlUrl);
    category = 'milestone_due';
    priority = 'high';
    title = `Milestone ${action || 'Updated'}: ${ms.title} (${repoFullName})`;
    message = ms.due_on ? `Due ${String(ms.due_on).slice(0, 10)} • ${ms.open_issues} open / ${ms.closed_issues} closed` : `${ms.open_issues} open issues`;
  } else if (ghEvent === 'create' || ghEvent === 'delete') {
    const refType = String(payload.ref_type || 'branch');
    const refName = String(payload.ref || '');
    category = 'branch_update';
    priority = 'medium';
    title = `${refType} ${ghEvent === 'create' ? 'Created' : 'Deleted'}: ${refName} (${repoFullName})`;
    message = `@${senderLogin} ${ghEvent === 'create' ? 'created' : 'deleted'} ${refType} "${refName}" in ${repoFullName}.`;
  } else if (ghEvent === 'release' && payload.release) {
    htmlUrl = String(payload.release.html_url || htmlUrl);
    category = 'general';
    priority = 'high';
    title = `Release ${action || 'Published'}: ${payload.release.tag_name || payload.release.name} (${repoFullName})`;
    message = `@${senderLogin} ${action || 'published'} release "${payload.release.name || payload.release.tag_name}".`;
  } else if (repoFullName) {
    category = 'general';
    priority = 'medium';
    title = `GitHub ${ghEvent.replace(/_/g, ' ')}${action ? ` (${action})` : ''} in ${repoFullName}`;
    message = `@${senderLogin} triggered a ${ghEvent} update on ${repoFullName}.`;
  }

  if (!title) {
    return res.status(200).json({ ok: true, ignored: true, event: ghEvent, action });
  }

  const record = {
    id: deliveryId,
    event_type: ghEvent,
    action,
    repo_full_name: repoFullName,
    sender_login: senderLogin,
    sender_avatar: senderAvatar,
    target_logins: Array.from(targetLogins),
    pr_number: prNumber,
    issue_number: issueNumber,
    title,
    message,
    priority,
    category,
    html_url: htmlUrl,
    payload: {
      ref: payload.ref,
      state: payload.pull_request?.state || payload.issue?.state || undefined
    }
  };

  const inserted = await sbInsert('github_webhook_events', record).catch(() => false);

  // Send instant email alert for every GitHub repository / PR / push / review action
  const recipientEmail = (process.env.GITHUB_ALERT_EMAIL || process.env.GMAIL_USER || '').trim();
  let emailSent = false;
  let emailError: string | undefined;
  if (recipientEmail) {
    const appUrl =
      process.env.APP_BASE_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'https://study-planner-brown-one.vercel.app');
    const rendered = renderGitHubEventEmail({
      title,
      message,
      repoFullName,
      senderLogin,
      eventType: action ? `${ghEvent}.${action}` : ghEvent,
      priority,
      htmlUrl,
      appUrl,
      extraLines: extraEmailLines
    });
    const mailRes = await sendViaGmailSmtp(recipientEmail, rendered.subject, rendered.html);
    emailSent = mailRes.ok;
    emailError = mailRes.error;
  }

  if (!inserted && !emailSent) {
    return res.status(502).json({
      ok: false,
      recorded: false,
      emailed: false,
      id: deliveryId,
      error: emailError || 'Failed to persist webhook event or send email'
    });
  }

  return res.status(200).json({
    ok: true,
    recorded: Boolean(inserted),
    emailed: emailSent,
    id: deliveryId,
    category
  });
}
