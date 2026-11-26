import { queryGemini } from './fileAiService';
import {
  GitHubCommitData,
  GitHubContributor,
  GitHubIssueItem,
  GitHubMilestone,
  GitHubPRDetail,
  GitHubPRFile
} from './githubService';

export interface PrAiAnalysisResult {
  summary: string;
  keyChanges: string[];
  potentialRisks: Array<{ severity: 'high' | 'medium' | 'low'; file?: string; detail: string }>;
  reviewChecklist: string[];
  rawMarkdown: string;
  usedAi: boolean;
}

export async function summarizePullRequestWithAi(
  pr: GitHubPRDetail,
  files: GitHubPRFile[]
): Promise<PrAiAnalysisResult> {
  const fileBrief = files
    .slice(0, 14)
    .map(
      f =>
        `File: ${f.filename} (${f.status}, +${f.additions}/-${f.deletions})\n` +
        (f.patch ? `\`\`\`diff\n${f.patch.slice(0, 1800)}\n\`\`\`` : '(Binary or large diff omitted)')
    )
    .join('\n\n');

  const prompt = `You are a Principal Software Engineer reviewing a GitHub Pull Request.
Analyze this Pull Request thoroughly and identify concrete risks, edge cases, bugs, security issues, or breaking changes.

Repository: ${pr.repoFullName}
PR #${pr.number}: ${pr.title}
Author: @${pr.author.login}
Branches: ${pr.headRef} -> ${pr.baseRef}
Stats: +${pr.additions} / -${pr.deletions} across ${pr.changedFiles} file(s)
Description:
${(pr.body || 'No description provided.').slice(0, 2000)}

Changed Files & Diffs:
${fileBrief}

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "summary": "2-3 sentence executive summary of what this PR accomplishes and why.",
  "keyChanges": ["Bullet 1 explaining a major change", "Bullet 2"],
  "potentialRisks": [
    { "severity": "high", "file": "path/to/file.ts", "detail": "Concrete bug, edge case, security flaw, or regression risk" }
  ],
  "reviewChecklist": ["Actionable check 1 for the human reviewer", "Actionable check 2"]
}`;

  const aiRaw = await queryGemini(
    prompt,
    'You are an expert code reviewer outputting strictly valid JSON. Be specific about real code issues in the diff.'
  );

  if (aiRaw) {
    try {
      const cleaned = aiRaw.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
      const match = cleaned.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(match ? match[0] : cleaned);

      const summary = String(parsed.summary || `Pull Request #${pr.number}: ${pr.title}`);
      const keyChanges: string[] = Array.isArray(parsed.keyChanges) ? parsed.keyChanges.map(String) : [];
      const potentialRisks: PrAiAnalysisResult['potentialRisks'] = Array.isArray(parsed.potentialRisks)
        ? parsed.potentialRisks.map((r: any) => ({
            severity: (['high', 'medium', 'low'].includes(String(r.severity).toLowerCase())
              ? String(r.severity).toLowerCase()
              : 'medium') as 'high' | 'medium' | 'low',
            file: r.file ? String(r.file) : undefined,
            detail: String(r.detail || r)
          }))
        : [];
      const reviewChecklist: string[] = Array.isArray(parsed.reviewChecklist) ? parsed.reviewChecklist.map(String) : [];

      const rawMarkdown = [
        `### PR #${pr.number} Executive Summary`,
        summary,
        '',
        '### Key Code Changes',
        ...keyChanges.map(c => `- ${c}`),
        '',
        '### Potential Risks & Watchouts',
        ...(potentialRisks.length > 0
          ? potentialRisks.map(r => `- **[${r.severity.toUpperCase()}]**${r.file ? ` \`${r.file}\`:` : ''} ${r.detail}`)
          : ['- No critical risks flagged in the analyzed diff.']),
        '',
        '### Reviewer Verification Checklist',
        ...reviewChecklist.map(item => `- [ ] ${item}`)
      ].join('\n');

      return { summary, keyChanges, potentialRisks, reviewChecklist, rawMarkdown, usedAi: true };
    } catch {
      // Fallback below
    }
  }

  // Deterministic static diff heuristic fallback (never uses fake data — derives strictly from actual diff metadata)
  const riskItems: PrAiAnalysisResult['potentialRisks'] = [];
  for (const f of files) {
    const patch = f.patch || '';
    if (/dangerouslySetInnerHTML|eval\(|innerHTML\s*=|SELECT\s+\*.*\$\{/i.test(patch)) {
      riskItems.push({
        severity: 'high',
        file: f.filename,
        detail: 'Detected potentially unsafe dynamic HTML/SQL/eval pattern in added lines; verify sanitization.'
      });
    }
    if (/TODO|FIXME|console\.log\(/i.test(patch)) {
      riskItems.push({
        severity: 'low',
        file: f.filename,
        detail: 'Contains TODO/FIXME or console.log debug statements.'
      });
    }
    if (f.additions + f.deletions > 300) {
      riskItems.push({
        severity: 'medium',
        file: f.filename,
        detail: `Large file modification (+${f.additions}/-${f.deletions}); inspect carefully for unintended side effects.`
      });
    }
  }
  if (pr.mergeableState === 'dirty') {
    riskItems.unshift({
      severity: 'high',
      detail: 'Merge conflicts detected against target branch — rebase or merge target branch before approving.'
    });
  }

  const keyChanges = files
    .slice(0, 8)
    .map(f => `${f.status.toUpperCase()} \`${f.filename}\` (+${f.additions} / -${f.deletions})`);
  const summary = `PR #${pr.number} ("${pr.title}") merges \`${pr.headRef}\` into \`${pr.baseRef}\` with +${pr.additions}/-${pr.deletions} lines across ${pr.changedFiles} file(s).`;
  const reviewChecklist = [
    `Verify behavior of modified files (${files.slice(0, 3).map(f => f.filename).join(', ') || 'changed files'})`,
    'Confirm CI checks pass and branch protection rules are satisfied',
    'Confirm no unintended breaking API or schema changes'
  ];

  return {
    summary,
    keyChanges,
    potentialRisks: riskItems,
    reviewChecklist,
    rawMarkdown: [
      `### PR #${pr.number} Summary`,
      summary,
      '',
      '### Changed Files',
      ...keyChanges.map(k => `- ${k}`),
      '',
      '### Automated Static Checks',
      ...(riskItems.length > 0
        ? riskItems.map(r => `- **[${r.severity.toUpperCase()}]**${r.file ? ` \`${r.file}\`:` : ''} ${r.detail}`)
        : ['- No obvious static diff red flags detected. Connect Gemini API key for deep semantic analysis.'])
    ].join('\n'),
    usedAi: false
  };
}

export async function summarizeCommitHistoryWithAi(
  repoFullName: string,
  commits: GitHubCommitData[]
): Promise<{ markdown: string; usedAi: boolean }> {
  const listText = commits
    .slice(0, 25)
    .map(c => `- [${c.shortHash}] ${c.date.slice(0, 10)} (${c.author}): ${c.message}`)
    .join('\n');

  const prompt = `Summarize the recent commit history for GitHub repository "${repoFullName}".
Organize into:
## Development Momentum & Theme
## Major Features & Improvements
## Bug Fixes & Stability Work
## Active Contributors & Next Recommended Actions

Commits:
${listText || 'No commits available.'}`;

  const ai = await queryGemini(
    prompt,
    'You are an engineering manager writing a crisp, factual commit history summary grounded strictly in the provided commits.'
  );
  if (ai) return { markdown: ai, usedAi: true };

  const authors = Array.from(new Set(commits.map(c => c.author)));
  return {
    markdown: [
      `## Commit History Summary — ${repoFullName}`,
      `Analyzed **${commits.length}** recent commit(s) by **${authors.length}** contributor(s): ${authors.slice(0, 6).join(', ') || 'N/A'}.`,
      '',
      '### Recent Highlights',
      ...commits.slice(0, 8).map(c => `- \`${c.shortHash}\` **${c.author}** (${c.date.slice(0, 10)}): ${c.message}`)
    ].join('\n'),
    usedAi: false
  };
}

export async function generateProjectProgressReportWithAi(params: {
  repoFullName: string;
  description: string;
  openPrCount: number;
  openIssues: GitHubIssueItem[];
  milestones: GitHubMilestone[];
  contributors: GitHubContributor[];
  recentCommits: GitHubCommitData[];
}): Promise<{ markdown: string; usedAi: boolean }> {
  const prompt = `Generate a clear, executive **Software Project Progress Report** in clean Markdown for "${params.repoFullName}".
Base everything strictly on the live telemetry below:
- Description: ${params.description || 'N/A'}
- Open Pull Requests: ${params.openPrCount}
- Open Issues (${params.openIssues.length}): ${params.openIssues.slice(0, 10).map(i => `#${i.number} ${i.title}`).join('; ') || 'None'}
- Milestones (${params.milestones.length}): ${params.milestones.map(m => `${m.title} (${m.closedIssues}/${m.openIssues + m.closedIssues} closed, due ${m.dueOn ? m.dueOn.slice(0, 10) : 'unset'})`).join('; ') || 'None'}
- Top Contributors: ${params.contributors.slice(0, 6).map(c => `${c.login} (${c.contributions} commits)`).join(', ') || 'N/A'}
- Recent Commits (${params.recentCommits.length}): ${params.recentCommits.slice(0, 10).map(c => `[${c.shortHash}] ${c.message}`).join(' | ') || 'None'}

Include sections:
## Project Health & Velocity
## Milestone Progress & Delivery Risk
## Active Pull Requests & Bottlenecks
## Recommended Next Sprint Priorities`;

  const ai = await queryGemini(
    prompt,
    'You are a technical lead generating a factual software project progress report.'
  );
  if (ai) return { markdown: ai, usedAi: true };

  return {
    markdown: [
      `## Project Progress Report: ${params.repoFullName}`,
      params.description ? `> ${params.description}` : '',
      '',
      `- **Open Pull Requests:** ${params.openPrCount}`,
      `- **Open Issues:** ${params.openIssues.length}`,
      `- **Active Milestones:** ${params.milestones.length}`,
      `- **Contributors:** ${params.contributors.slice(0, 5).map(c => `${c.login} (${c.contributions})`).join(', ') || 'N/A'}`,
      '',
      '### Milestones',
      ...(params.milestones.length > 0
        ? params.milestones.map(m => {
            const total = m.openIssues + m.closedIssues;
            const pct = total > 0 ? Math.round((m.closedIssues / total) * 100) : 0;
            return `- **${m.title}**: ${pct}% complete (${m.closedIssues}/${total})${m.dueOn ? ` • Due ${m.dueOn.slice(0, 10)}` : ''}`;
          })
        : ['- No open milestones defined.'])
    ].join('\n'),
    usedAi: false
  };
}
