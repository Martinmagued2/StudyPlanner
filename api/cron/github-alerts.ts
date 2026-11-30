import { sbInsert, sbSelect } from '../_lib/supabaseAdmin.js';
import { sendViaGmailSmtp } from '../_lib/gmailMailer.js';
import { GitHubEmailPayload, renderClearGitHubEmail } from '../_lib/githubEmailRenderer.js';

/**
 * Webhook-Free GitHub Activity Email Poller (works on ALL repos you can read, even without Admin/Webhook access!)
 * Triggered via cron-job.org every 5-15 minutes:
 *   GET /api/cron/github-alerts?secret=YOUR_CRON_SECRET
 */

interface AlertEvent extends Omit<GitHubEmailPayload, 'appUrl'> {
  uid: string;
  createdAt: string;
}

async function ghGet<T = any>(pathOrUrl: string, token: string): Promise<T | null> {
  try {
    const url = pathOrUrl.startsWith('http') ? pathOrUrl : `https://api.github.com${pathOrUrl}`;
    const resp = await fetch(url, {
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

    const existingLogs = await sbSelect<any>(
      'email_notification_logs',
      `notification_type=eq.github_activity&select=entity_id&order=sent_at.desc&limit=500`
    ).catch(() => []);
    const alreadySent = new Set<string>(existingLogs.map(l => String(l.entity_id || '')));

    const candidates: AlertEvent[] = [];

    // 1. Open PR Review Requests assigned to me
    const rrSearch = await ghGet<any>(
      `/search/issues?q=${encodeURIComponent('is:pr is:open review-requested:@me')}&sort=updated&order=desc&per_page=15`,
      ghToken
    );
    for (const item of rrSearch?.items || []) {
      const updatedMs = new Date(item.updated_at || 0).getTime();
      if (updatedMs < cutoffMs) continue;
      const repo = String(item.repository_url || '').replace('https://api.github.com/repos/', '');
      const author = item.user?.login || 'teammate';
      candidates.push({
        uid: `rr_${item.id}_${String(item.updated_at).slice(0, 16)}`,
        actionHeadline: 'Code Review Requested',
        title: `${item.title}`,
        summary: `@${author} explicitly requested your review on Pull Request #${item.number} in ${repo}.`,
        whatToDo: 'Inspect the code diff, check CI status, and either Approve or Request Changes.',
        repoFullName: repo,
        prOrIssueRef: `PR #${item.number}`,
        actorLogin: author,
        priority: 'urgent',
        htmlUrl: item.html_url || `https://github.com/${repo}`,
        ctaLabel: 'Review Pull Request →',
        bodyPreview: String(item.body || '').trim() || undefined,
        timestampIso: item.updated_at,
        createdAt: item.updated_at
      });
    }

    // 2. GitHub Notifications inbox (enriched with live subject details when available)
    const notifs = await ghGet<any[]>('/notifications?all=false&per_page=20', ghToken);
    for (const n of notifs || []) {
      const updatedMs = new Date(n.updated_at || 0).getTime();
      if (updatedMs < cutoffMs) continue;
      const repo = String(n.repository?.full_name || '');
      const reason = String(n.reason || 'update');
      const subjectUrl = String(n.subject?.url || '');
      const numMatch = subjectUrl.match(/\/(pulls|issues)\/(\d+)$/);
      const isPr = numMatch?.[1] === 'pulls';
      const itemNum = numMatch?.[2];
      const webUrl = itemNum
        ? `https://github.com/${repo}/${isPr ? 'pull' : 'issues'}/${itemNum}`
        : `https://github.com/${repo}`;

      const detail = subjectUrl ? await ghGet<any>(subjectUrl, ghToken) : null;
      const actor = detail?.user?.login || 'teammate';
      const branchOrRef =
        isPr && detail?.head?.ref && detail?.base?.ref
          ? `${detail.head.ref} → ${detail.base.ref}`
          : undefined;

      const reasonLabelMap: Record<string, { headline: string; summary: string; whatToDo: string; priority: 'urgent' | 'high' | 'medium' }> = {
        review_requested: {
          headline: 'Code Review Requested',
          summary: `@${actor} requested your review on ${isPr ? `PR #${itemNum}` : 'this item'} in ${repo}.`,
          whatToDo: 'Open the Pull Request to review the changed files and submit your feedback.',
          priority: 'urgent'
        },
        mention: {
          headline: 'You Were Mentioned (@)',
          summary: `Someone mentioned @${myLogin} in "${n.subject?.title || repo}".`,
          whatToDo: 'Read the latest comment and reply if your input is needed.',
          priority: 'high'
        },
        team_mention: {
          headline: 'Your Team Was Mentioned',
          summary: `Your team was mentioned in "${n.subject?.title || repo}".`,
          whatToDo: 'Check the discussion to see if any action is required from you.',
          priority: 'high'
        },
        assign: {
          headline: 'Assigned To You',
          summary: `You were assigned to ${isPr ? `PR #${itemNum}` : `Issue #${itemNum || ''}`} in ${repo}.`,
          whatToDo: 'Review the requirements and track it in your StudyPlanner tasks.',
          priority: 'high'
        },
        comment: {
          headline: 'New Discussion Comment',
          summary: `There is a new comment on "${n.subject?.title || repo}".`,
          whatToDo: 'Open the thread to view the latest reply.',
          priority: 'medium'
        }
      };

      const meta = reasonLabelMap[reason] || {
        headline: `GitHub Notification (${reason.replace(/_/g, ' ')})`,
        summary: `New activity on "${n.subject?.title || repo}" in ${repo}.`,
        whatToDo: 'Open on GitHub to inspect the latest changes.',
        priority: 'medium' as const
      };

      candidates.push({
        uid: `notif_${n.id}_${String(n.updated_at).slice(0, 16)}`,
        actionHeadline: meta.headline,
        title: n.subject?.title || repo,
        summary: meta.summary,
        whatToDo: meta.whatToDo,
        repoFullName: repo,
        branchOrRef,
        prOrIssueRef: itemNum ? `${isPr ? 'PR' : 'Issue'} #${itemNum}` : undefined,
        actorLogin: actor,
        priority: meta.priority,
        htmlUrl: webUrl,
        ctaLabel: isPr ? 'Open Pull Request →' : 'Open on GitHub →',
        bodyPreview: String(detail?.body || '').trim() || undefined,
        timestampIso: n.updated_at,
        createdAt: n.updated_at
      });
    }

    // 3. Recent Pushes, Merges, PRs, Issues & Releases across ALL accessible repos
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

        if (ev.type === 'PushEvent') {
          const branch = String(p.ref || '').replace('refs/heads/', '');
          const rawCommits = Array.isArray(p.commits) ? p.commits : [];
          const count = rawCommits.length || 1;
          candidates.push({
            uid: `ev_${ev.id}`,
            actionHeadline: 'New Code Pushed',
            title: `${count} commit${count === 1 ? '' : 's'} pushed to ${branch}`,
            summary: `@${actor} pushed ${count} new commit${count === 1 ? '' : 's'} to the "${branch}" branch in ${repo}.`,
            whatToDo: ['main', 'master', 'production', 'develop'].includes(branch)
              ? `Pull the latest "${branch}" changes before starting new work.`
              : `Check the commits below if you are collaborating on "${branch}".`,
            repoFullName: repo,
            branchOrRef: branch,
            actorLogin: actor,
            priority: ['main', 'master', 'production', 'develop'].includes(branch) ? 'high' : 'medium',
            htmlUrl: `https://github.com/${repo}/commits/${encodeURIComponent(branch)}`,
            ctaLabel: 'View Commits on GitHub →',
            commits: rawCommits.map((c: any) => ({
              sha: String(c.sha || ''),
              message: String(c.message || '').split('\n')[0],
              author: c.author?.name || actor
            })),
            timestampIso: ev.created_at,
            createdAt: ev.created_at
          });
        } else if (ev.type === 'PullRequestEvent' && p.pull_request) {
          const pr = p.pull_request;
          const isMerged = p.action === 'closed' && pr.merged;
          const actLabel = isMerged ? 'Merged' : String(p.action || 'updated');
          candidates.push({
            uid: `ev_${ev.id}`,
            actionHeadline: isMerged ? 'Pull Request Merged' : `Pull Request ${actLabel}`,
            title: pr.title || `PR #${pr.number}`,
            summary: isMerged
              ? `@${actor} merged PR #${pr.number} ("${pr.title}") from "${pr.head?.ref || ''}" into "${pr.base?.ref || ''}".`
              : `@${actor} ${actLabel.toLowerCase()} PR #${pr.number} in ${repo}.`,
            whatToDo: isMerged
              ? `Run git pull on "${pr.base?.ref || 'main'}" to get these merged changes.`
              : 'Inspect the Pull Request details and changed files on GitHub.',
            repoFullName: repo,
            branchOrRef: pr.head?.ref && pr.base?.ref ? `${pr.head.ref} → ${pr.base.ref}` : undefined,
            prOrIssueRef: `PR #${pr.number}`,
            actorLogin: actor,
            priority: isMerged || p.action === 'opened' ? 'high' : 'medium',
            htmlUrl: pr.html_url || `https://github.com/${repo}`,
            ctaLabel: 'Open Pull Request →',
            bodyPreview: String(pr.body || '').trim() || undefined,
            timestampIso: ev.created_at,
            createdAt: ev.created_at
          });
        } else if (ev.type === 'PullRequestReviewEvent' && p.pull_request) {
          const pr = p.pull_request;
          const state = String(p.review?.state || 'reviewed').toLowerCase();
          const isChanges = state.includes('changes');
          const isApproved = state === 'approved';
          candidates.push({
            uid: `ev_${ev.id}`,
            actionHeadline: isApproved ? 'Pull Request Approved' : isChanges ? 'Changes Requested on PR' : 'New PR Review Submitted',
            title: pr.title || `PR #${pr.number}`,
            summary: `@${actor} submitted a review (${state.replace(/_/g, ' ')}) on PR #${pr.number} in ${repo}.`,
            whatToDo: isChanges
              ? 'Address the requested review feedback and push updated commits.'
              : isApproved
                ? 'Checks permitting, this PR is ready to be merged.'
                : 'Read the review comments on GitHub.',
            repoFullName: repo,
            prOrIssueRef: `PR #${pr.number}`,
            actorLogin: actor,
            priority: isChanges ? 'urgent' : 'high',
            htmlUrl: p.review?.html_url || pr.html_url || `https://github.com/${repo}`,
            ctaLabel: 'View Review →',
            bodyPreview: String(p.review?.body || '').trim() || undefined,
            timestampIso: ev.created_at,
            createdAt: ev.created_at
          });
        } else if (ev.type === 'IssuesEvent' && p.issue) {
          candidates.push({
            uid: `ev_${ev.id}`,
            actionHeadline: `Issue ${String(p.action || 'Updated')}`,
            title: p.issue.title || `Issue #${p.issue.number}`,
            summary: `@${actor} ${p.action || 'updated'} Issue #${p.issue.number} in ${repo}.`,
            repoFullName: repo,
            prOrIssueRef: `Issue #${p.issue.number}`,
            actorLogin: actor,
            priority: 'medium',
            htmlUrl: p.issue.html_url || `https://github.com/${repo}`,
            ctaLabel: 'Open Issue →',
            bodyPreview: String(p.issue.body || '').trim() || undefined,
            timestampIso: ev.created_at,
            createdAt: ev.created_at
          });
        } else if (ev.type === 'IssueCommentEvent' && p.issue) {
          const isPr = Boolean(p.issue.pull_request);
          candidates.push({
            uid: `ev_${ev.id}`,
            actionHeadline: isPr ? 'New Comment on Pull Request' : 'New Comment on Issue',
            title: p.issue.title || `#${p.issue.number}`,
            summary: `@${actor} posted a new comment on ${isPr ? 'PR' : 'Issue'} #${p.issue.number} in ${repo}.`,
            repoFullName: repo,
            prOrIssueRef: `${isPr ? 'PR' : 'Issue'} #${p.issue.number}`,
            actorLogin: actor,
            priority: 'medium',
            htmlUrl: p.comment?.html_url || p.issue.html_url || `https://github.com/${repo}`,
            ctaLabel: 'Read & Reply →',
            bodyPreview: String(p.comment?.body || '').trim() || undefined,
            timestampIso: ev.created_at,
            createdAt: ev.created_at
          });
        } else if (ev.type === 'ReleaseEvent' && p.release) {
          candidates.push({
            uid: `ev_${ev.id}`,
            actionHeadline: 'New Release Published',
            title: p.release.name || p.release.tag_name || 'Release',
            summary: `@${actor} published release ${p.release.tag_name} in ${repo}.`,
            repoFullName: repo,
            branchOrRef: p.release.tag_name,
            actorLogin: actor,
            priority: 'high',
            htmlUrl: p.release.html_url || `https://github.com/${repo}`,
            ctaLabel: 'View Release Notes →',
            bodyPreview: String(p.release.body || '').trim() || undefined,
            timestampIso: ev.created_at,
            createdAt: ev.created_at
          });
        } else if (ev.type === 'CreateEvent' || ev.type === 'DeleteEvent') {
          const verb = ev.type === 'CreateEvent' ? 'Created' : 'Deleted';
          candidates.push({
            uid: `ev_${ev.id}`,
            actionHeadline: `${String(p.ref_type || 'Branch')} ${verb}`,
            title: `${p.ref || 'branch'} in ${repo}`,
            summary: `@${actor} ${verb.toLowerCase()} ${p.ref_type || 'branch'} "${p.ref || ''}" in ${repo}.`,
            repoFullName: repo,
            branchOrRef: p.ref || undefined,
            actorLogin: actor,
            priority: 'low',
            htmlUrl: `https://github.com/${repo}`,
            ctaLabel: 'Open Repository →',
            timestampIso: ev.created_at,
            createdAt: ev.created_at
          });
        }
      }
    }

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
      const rendered = renderClearGitHubEmail({ ...ev, appUrl });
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
