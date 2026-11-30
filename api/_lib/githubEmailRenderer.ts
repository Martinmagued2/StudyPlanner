/**
 * High-clarity, structured HTML email template for all GitHub alerts
 * (used by both /api/cron/github-alerts and /api/github/webhook)
 */
function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface GitHubEmailPayload {
  actionHeadline: string;        // e.g. "Code Review Requested" / "New Commits Pushed" / "Pull Request Merged"
  title: string;                 // e.g. "Fix OAuth callback redirect (#14)"
  summary: string;               // Clear human explanation of what happened
  whatToDo?: string;             // Clear next step for the recipient
  repoFullName: string;          // e.g. "Martinmagued2/StudyPlanner"
  branchOrRef?: string;          // e.g. "feature/auth → main" or "main"
  prOrIssueRef?: string;         // e.g. "PR #14" or "Issue #9"
  actorLogin: string;            // e.g. "teammate"
  priority: 'urgent' | 'high' | 'medium' | 'low';
  htmlUrl: string;
  appUrl: string;
  ctaLabel?: string;             // e.g. "Review Pull Request →" / "View Commits →"
  bodyPreview?: string;          // PR description, comment quote, or issue body
  commits?: Array<{ sha: string; message: string; author?: string }>;
  timestampIso?: string;
}

export function renderClearGitHubEmail(p: GitHubEmailPayload): { subject: string; html: string } {
  const accent =
    p.priority === 'urgent'
      ? { bg: '#fef2f2', border: '#fecaca', pill: '#dc2626', label: 'ACTION REQUIRED' }
      : p.priority === 'high'
        ? { bg: '#eff6ff', border: '#bfdbfe', pill: '#2563eb', label: 'IMPORTANT UPDATE' }
        : { bg: '#f8fafc', border: '#e2e8f0', pill: '#475569', label: 'PROJECT UPDATE' };

  const readableTime = (() => {
    try {
      const d = p.timestampIso ? new Date(p.timestampIso) : new Date();
      return d.toLocaleString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short'
      });
    } catch {
      return new Date().toUTCString();
    }
  })();

  const metaRows = [
    { label: 'Repository', value: p.repoFullName || 'GitHub Project', mono: true },
    ...(p.branchOrRef ? [{ label: 'Branch', value: p.branchOrRef, mono: true }] : []),
    ...(p.prOrIssueRef ? [{ label: 'Reference', value: p.prOrIssueRef, mono: true }] : []),
    { label: 'By', value: `@${p.actorLogin}`, mono: false },
    { label: 'When', value: readableTime, mono: false }
  ];

  const metaTableHtml = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
      ${metaRows
        .map(
          (row, idx) => `
        <tr>
          <td style="padding:8px 14px;width:110px;font-size:12px;font-weight:600;color:#64748b;${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">
            ${escapeHtml(row.label)}
          </td>
          <td style="padding:8px 14px;font-size:13px;color:#0f172a;${row.mono ? 'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;' : 'font-weight:500;'}${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">
            ${escapeHtml(row.value)}
          </td>
        </tr>`
        )
        .join('')}
    </table>`;

  const bodyPreviewHtml = p.bodyPreview?.trim()
    ? `
      <div style="margin:14px 0;padding:12px 14px;background:#ffffff;border-left:3px solid ${accent.pill};border-top:1px solid #f1f5f9;border-right:1px solid #f1f5f9;border-bottom:1px solid #f1f5f9;border-radius:6px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;margin-bottom:6px;">
          Details / Message
        </div>
        <div style="font-size:13px;color:#334155;line-height:1.6;white-space:pre-line;">
          ${escapeHtml(p.bodyPreview.trim().slice(0, 600))}
        </div>
      </div>`
    : '';

  const commitsHtml =
    p.commits && p.commits.length > 0
      ? `
      <div style="margin:14px 0;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;margin-bottom:8px;">
          Commits Included (${p.commits.length})
        </div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          ${p.commits
            .slice(0, 8)
            .map(
              (c, idx) => `
            <tr>
              <td style="padding:8px 10px;width:68px;vertical-align:top;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;font-weight:700;color:#2563eb;background:#f8fafc;${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">
                ${escapeHtml(c.sha.slice(0, 7))}
              </td>
              <td style="padding:8px 12px;font-size:13px;color:#0f172a;line-height:1.45;${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">
                ${escapeHtml(c.message)}
                ${c.author ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">Author: ${escapeHtml(c.author)}</div>` : ''}
              </td>
            </tr>`
            )
            .join('')}
        </table>
      </div>`
      : '';

  const nextStepHtml = p.whatToDo
    ? `
      <div style="margin:14px 0;padding:10px 14px;border-radius:8px;background:${accent.bg};border:1px solid ${accent.border};font-size:13px;color:#0f172a;">
        <strong>Next step:</strong> ${escapeHtml(p.whatToDo)}
      </div>`
    : '';

  const html = `
  <div style="font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;background:#f1f5f9;padding:28px 14px;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
      <!-- Top Header Banner -->
      <div style="padding:18px 24px;background:${accent.bg};border-bottom:1px solid ${accent.border};">
        <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${accent.pill};color:#ffffff;font-size:10px;font-weight:700;letter-spacing:0.06em;">
          ${accent.label}
        </span>
        <div style="margin-top:8px;font-size:12px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:0.04em;">
          ${escapeHtml(p.actionHeadline)}
        </div>
        <h1 style="margin:4px 0 0;font-size:19px;font-weight:700;color:#0f172a;line-height:1.35;">
          ${escapeHtml(p.title)}
        </h1>
      </div>

      <!-- Main Body -->
      <div style="padding:20px 24px;">
        <p style="margin:0;font-size:14px;color:#1e293b;line-height:1.6;">
          ${escapeHtml(p.summary)}
        </p>

        ${metaTableHtml}
        ${bodyPreviewHtml}
        ${commitsHtml}
        ${nextStepHtml}

        <!-- Action Buttons -->
        <div style="margin-top:22px;padding-top:16px;border-top:1px solid #e2e8f0;">
          ${
            p.htmlUrl
              ? `<a href="${escapeHtml(p.htmlUrl)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#0f172a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;margin-right:8px;">${escapeHtml(p.ctaLabel || 'Open on GitHub →')}</a>`
              : ''
          }
          <a href="${escapeHtml(p.appUrl)}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#f1f5f9;color:#0f172a;text-decoration:none;font-size:13px;font-weight:600;">Open StudyPlanner</a>
        </div>
      </div>

      <!-- Footer -->
      <div style="padding:12px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        Sent by Nook StudyPlanner · GitHub Activity Alerts
      </div>
    </div>
  </div>`;

  return {
    subject: `[GitHub · ${p.repoFullName}] ${p.actionHeadline}: ${p.title}`,
    html
  };
}
