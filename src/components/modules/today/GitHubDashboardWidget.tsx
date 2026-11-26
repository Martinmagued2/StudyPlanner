import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Bell,
  Calendar,
  ExternalLink,
  FolderGit2,
  GitPullRequest,
  Loader2,
  RefreshCw,
  ArrowRight
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import {
  fetchAccessibleRepos,
  fetchAssignedIssues,
  fetchAuthenticatedUser,
  fetchRepoEvents,
  fetchRepoMilestones,
  getGitHubToken,
  GitHubIssueItem,
  GitHubMilestone,
  GitHubPRSummary,
  GitHubRepoEvent,
  searchGitHubPullRequests
} from '../../../services/githubService';

export const GitHubDashboardWidget: React.FC = () => {
  const {
    assignments,
    notifications,
    setActiveView,
    setGithubNavTarget,
    markNotificationRead
  } = useApp();

  const [hasToken, setHasToken] = useState(Boolean(getGitHubToken()));
  const [loading, setLoading] = useState(false);
  const [prsNeedingAttention, setPrsNeedingAttention] = useState<GitHubPRSummary[]>([]);
  const [assignedIssues, setAssignedIssues] = useState<GitHubIssueItem[]>([]);
  const [recentEvents, setRecentEvents] = useState<GitHubRepoEvent[]>([]);
  const [upcomingMilestones, setUpcomingMilestones] = useState<Array<GitHubMilestone & { repoFullName: string }>>([]);

  const loadWidgetData = async () => {
    const token = getGitHubToken().trim();
    if (!token) {
      setHasToken(false);
      return;
    }
    setHasToken(true);
    setLoading(true);
    try {
      const [user, requestedPrs, assigned, repos] = await Promise.all([
        fetchAuthenticatedUser(token).catch(() => null),
        searchGitHubPullRequests('is:pr is:open review-requested:@me', undefined, token).catch(() => []),
        fetchAssignedIssues(token).catch(() => []),
        fetchAccessibleRepos(token).catch(() => [])
      ]);

      let attentionPrs = requestedPrs;
      if (attentionPrs.length === 0 && user) {
        attentionPrs = await searchGitHubPullRequests('is:pr is:open involves:@me', user.login, token).catch(() => []);
      }
      setPrsNeedingAttention(attentionPrs.slice(0, 5));
      setAssignedIssues(assigned.slice(0, 5));

      const topRepos = repos.slice(0, 3);
      const [eventBatches, milestoneBatches] = await Promise.all([
        Promise.all(topRepos.map(r => fetchRepoEvents(r.owner, r.name, token).catch(() => []))),
        Promise.all(
          topRepos.map(async r => {
            const ms = await fetchRepoMilestones(r.owner, r.name, token).catch(() => []);
            return ms.filter(m => m.state === 'open').map(m => ({ ...m, repoFullName: r.fullName }));
          })
        )
      ]);

      setRecentEvents(
        eventBatches
          .flat()
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(0, 5)
      );
      setUpcomingMilestones(
        milestoneBatches
          .flat()
          .sort((a, b) => {
            const da = a.dueOn ? new Date(a.dueOn).getTime() : Number.MAX_SAFE_INTEGER;
            const db = b.dueOn ? new Date(b.dueOn).getTime() : Number.MAX_SAFE_INTEGER;
            return da - db;
          })
          .slice(0, 5)
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (getGitHubToken()) {
      loadWidgetData();
    }
  }, []);

  const importantNotifications = notifications
    .filter(n => !n.read && (n.priority === 'urgent' || n.priority === 'high' || n.type === 'github'))
    .slice(0, 4);

  const projectDeadlines = assignments
    .filter(a => a.status !== 'completed' && a.dueDate && (a.type === 'project' || a.type === 'lab'))
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
    .slice(0, 4);

  return (
    <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center">
            <FolderGit2 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              Engineering &amp; GitHub Command Center
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Pull requests needing your review, assigned issues, recent repository activity, priority alerts, and project deadlines.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasToken && (
            <button
              type="button"
              disabled={loading}
              onClick={loadWidgetData}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveView('github')}
            className="px-3 py-1 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-semibold flex items-center gap-1 hover:opacity-90"
          >
            <span>Open GitHub Hub</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {!hasToken ? (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-300 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-bold text-slate-900 dark:text-white">Connect GitHub to activate live PR &amp; Project telemetry</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Connect via GitHub OAuth or Personal Access Token to review PRs, track assigned issues, and see repo activity right here.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveView('github')}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold shrink-0"
          >
            Connect GitHub
          </button>
        </div>
      ) : loading && prsNeedingAttention.length === 0 && assignedIssues.length === 0 ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>Syncing live GitHub pull requests, issues, and repository activity...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {/* 1. Pull Requests Requiring My Attention */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2">
            <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <GitPullRequest className="w-3.5 h-3.5 text-purple-600" />
                PRs Requiring Attention ({prsNeedingAttention.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setGithubNavTarget({ tab: 'prs' });
                  setActiveView('github');
                }}
                className="text-[11px] text-blue-600 hover:underline font-medium"
              >
                Review All
              </button>
            </div>
            {prsNeedingAttention.length === 0 ? (
              <p className="text-[11px] text-slate-400">No open pull requests awaiting your review.</p>
            ) : (
              prsNeedingAttention.map(pr => (
                <div
                  key={`${pr.repoFullName}#${pr.number}`}
                  onClick={() => {
                    setGithubNavTarget({ tab: 'prs', repoFullName: pr.repoFullName, prNumber: pr.number });
                    setActiveView('github');
                  }}
                  className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-purple-400 cursor-pointer transition-colors space-y-0.5"
                >
                  <div className="font-semibold text-slate-900 dark:text-white truncate">{pr.title}</div>
                  <div className="text-[10px] text-slate-500 flex items-center justify-between">
                    <span className="font-mono truncate">{pr.repoFullName} #{pr.number}</span>
                    <span className="text-purple-600 dark:text-purple-400 font-semibold shrink-0 ml-1">Review →</span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* 2. Issues Assigned to Me */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2">
            <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                Issues Assigned to Me ({assignedIssues.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setGithubNavTarget({ tab: 'issues' });
                  setActiveView('github');
                }}
                className="text-[11px] text-blue-600 hover:underline font-medium"
              >
                View All
              </button>
            </div>
            {assignedIssues.length === 0 ? (
              <p className="text-[11px] text-slate-400">No open GitHub issues assigned to you.</p>
            ) : (
              assignedIssues.map(iss => (
                <a
                  key={iss.id}
                  href={iss.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-amber-400 transition-colors space-y-0.5"
                >
                  <div className="font-semibold text-slate-900 dark:text-white truncate">{iss.title}</div>
                  <div className="text-[10px] text-slate-500 flex items-center justify-between">
                    <span className="font-mono truncate">{iss.repoFullName} #{iss.number}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </div>
                </a>
              ))
            )}
          </div>

          {/* 3. Recent Repo Activity, Important Notifications & Upcoming Project Deadlines */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3">
            <div className="space-y-1.5">
              <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-blue-600" />
                Recent Repository Activity
              </div>
              {recentEvents.length === 0 ? (
                <p className="text-[11px] text-slate-400">No recent repository events.</p>
              ) : (
                recentEvents.slice(0, 3).map(ev => (
                  <div key={ev.id} className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    <strong className="text-slate-900 dark:text-white">@{ev.actorLogin}</strong> {ev.summary}
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
              <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-rose-500" />
                Important Notifications ({importantNotifications.length})
              </div>
              {importantNotifications.length === 0 ? (
                <p className="text-[11px] text-slate-400">No unread high-priority alerts.</p>
              ) : (
                importantNotifications.slice(0, 2).map(n => (
                  <div
                    key={n.id}
                    onClick={() => {
                      markNotificationRead(n.id);
                      if (n.type === 'github') {
                        setGithubNavTarget({
                          tab: n.prNumber ? 'prs' : n.repoFullName ? 'project' : 'prs',
                          repoFullName: n.repoFullName,
                          prNumber: n.prNumber
                        });
                        setActiveView('github');
                      } else if (n.link) {
                        setActiveView(n.link as any);
                      }
                    }}
                    className="text-[11px] text-slate-700 dark:text-slate-300 truncate cursor-pointer hover:text-blue-600"
                  >
                    • <strong>{n.title}</strong>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
              <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                Upcoming Project Deadlines &amp; Milestones
              </div>
              {upcomingMilestones.length === 0 && projectDeadlines.length === 0 ? (
                <p className="text-[11px] text-slate-400">No upcoming project milestones or lab deadlines.</p>
              ) : (
                <>
                  {upcomingMilestones.slice(0, 2).map(m => (
                    <div key={m.id} className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                      • <strong>{m.title}</strong> ({m.repoFullName}){m.dueOn ? ` — ${m.dueOn.slice(0, 10)}` : ''}
                    </div>
                  ))}
                  {projectDeadlines.slice(0, 2).map(a => (
                    <div key={a.id} className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                      • <strong>{a.title}</strong> — due {a.dueDate.slice(0, 10)}
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
