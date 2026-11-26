import React, { useEffect, useState } from 'react';
import Prism from 'prismjs';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-sql';
import {
  Activity,
  AlertCircle,
  BarChart3,
  BookOpen,
  Code2,
  ExternalLink,
  FileCode2,
  FolderTree,
  GitBranch,
  GitCommit,
  GitCompare,
  GitPullRequest,
  Loader2,
  Milestone,
  Sparkles,
  Star,
  Users
} from 'lucide-react';
import {
  compareBranchesOrCommits,
  fetchRepoBranches,
  fetchRepoCommits,
  fetchRepoContributors,
  fetchRepoEvents,
  fetchRepoFileContent,
  fetchRepoIssues,
  fetchRepoLanguages,
  fetchRepoMilestones,
  fetchRepoPullRequests,
  fetchRepoReadme,
  fetchRepoTree,
  GitHubBranchItem,
  GitHubCommitData,
  GitHubCompareResult,
  GitHubContributor,
  GitHubIssueItem,
  GitHubMilestone,
  GitHubPRSummary,
  GitHubRepoEvent,
  GitHubRepoSummary,
  RepoTreeFile
} from '../../../services/githubService';
import {
  generateProjectProgressReportWithAi,
  summarizeCommitHistoryWithAi
} from '../../../services/githubAiService';
import { CodeDiffViewer } from './CodeDiffViewer';
import { MarkdownRenderer } from '../../common/MarkdownRenderer';

interface ProjectDevDashboardProps {
  repo: GitHubRepoSummary;
  onOpenPullRequest: (repoFullName: string, prNumber: number) => void;
}

export const ProjectDevDashboard: React.FC<ProjectDevDashboardProps> = ({
  repo,
  onOpenPullRequest
}) => {
  const [subTab, setSubTab] = useState<'overview' | 'code' | 'compare' | 'activity'>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [branches, setBranches] = useState<GitHubBranchItem[]>([]);
  const [selectedBranch, setSelectedBranch] = useState(repo.defaultBranch || 'main');
  const [contributors, setContributors] = useState<GitHubContributor[]>([]);
  const [languages, setLanguages] = useState<Record<string, number>>({});
  const [commits, setCommits] = useState<GitHubCommitData[]>([]);
  const [openPrs, setOpenPrs] = useState<GitHubPRSummary[]>([]);
  const [openIssues, setOpenIssues] = useState<GitHubIssueItem[]>([]);
  const [milestones, setMilestones] = useState<GitHubMilestone[]>([]);
  const [events, setEvents] = useState<GitHubRepoEvent[]>([]);
  const [readme, setReadme] = useState('');

  // Code Browser
  const [treeFiles, setTreeFiles] = useState<RepoTreeFile[]>([]);
  const [fileFilter, setFileFilter] = useState('');
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [activeFileContent, setActiveFileContent] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);

  // Branch / Commit Compare
  const [compareBase, setCompareBase] = useState(repo.defaultBranch || 'main');
  const [compareHead, setCompareHead] = useState('');
  const [compareResult, setCompareResult] = useState<GitHubCompareResult | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  // AI Reports
  const [aiReportMd, setAiReportMd] = useState<string | null>(null);
  const [aiReportTitle, setAiReportTitle] = useState('');
  const [runningAiReport, setRunningAiReport] = useState(false);

  useEffect(() => {
    let active = true;
    setSelectedBranch(repo.defaultBranch || 'main');
    setCompareBase(repo.defaultBranch || 'main');
    setCompareResult(null);
    setAiReportMd(null);
    setActiveFilePath(null);

    const loadAll = async () => {
      setLoading(true);
      setError(null);
      try {
        const [brs, contribs, langs, cmts, prs, iss, ms, evs, rd, tree] = await Promise.all([
          fetchRepoBranches(repo.owner, repo.name).catch(() => []),
          fetchRepoContributors(repo.owner, repo.name).catch(() => []),
          fetchRepoLanguages(repo.owner, repo.name).catch(() => ({})),
          fetchRepoCommits(repo.owner, repo.name, repo.defaultBranch).catch(() => []),
          fetchRepoPullRequests(repo.owner, repo.name, 'open').catch(() => []),
          fetchRepoIssues(repo.owner, repo.name).catch(() => []),
          fetchRepoMilestones(repo.owner, repo.name).catch(() => []),
          fetchRepoEvents(repo.owner, repo.name).catch(() => []),
          fetchRepoReadme(repo.owner, repo.name, repo.defaultBranch).catch(() => ''),
          fetchRepoTree(repo.owner, repo.name, repo.defaultBranch).catch(() => ({ branch: repo.defaultBranch, files: [], truncated: false }))
        ]);
        if (!active) return;
        setBranches(brs);
        setContributors(contribs);
        setLanguages(langs);
        setCommits(cmts);
        setOpenPrs(prs);
        setOpenIssues(iss);
        setMilestones(ms);
        setEvents(evs);
        setReadme(rd);
        setTreeFiles(tree.files);
        const nonDefault = brs.find(b => b.name !== repo.defaultBranch);
        setCompareHead(nonDefault ? nonDefault.name : cmts[0]?.hash || repo.defaultBranch);
      } catch (err: any) {
        if (active) setError(err?.message || 'Failed loading repository analytics.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadAll();
    return () => {
      active = false;
    };
  }, [repo.fullName]);

  const handleOpenFile = async (path: string) => {
    setActiveFilePath(path);
    setLoadingFile(true);
    try {
      const content = await fetchRepoFileContent(repo.owner, repo.name, path, selectedBranch);
      setActiveFileContent(content);
    } catch (err: any) {
      setActiveFileContent(`// Unable to load file: ${err?.message || 'Unknown error'}`);
    } finally {
      setLoadingFile(false);
    }
  };

  const handleBranchSwitch = async (branch: string) => {
    setSelectedBranch(branch);
    setActiveFilePath(null);
    const [cmts, tree] = await Promise.all([
      fetchRepoCommits(repo.owner, repo.name, branch).catch(() => []),
      fetchRepoTree(repo.owner, repo.name, branch).catch(() => ({ branch, files: [], truncated: false }))
    ]);
    setCommits(cmts);
    setTreeFiles(tree.files);
  };

  const handleRunCompare = async () => {
    if (!compareBase.trim() || !compareHead.trim()) return;
    setComparing(true);
    setCompareError(null);
    try {
      const res = await compareBranchesOrCommits(repo.owner, repo.name, compareBase.trim(), compareHead.trim());
      setCompareResult(res);
    } catch (err: any) {
      setCompareError(err?.message || 'Failed comparing branches/commits.');
    } finally {
      setComparing(false);
    }
  };

  const handleGenerateProgressReport = async () => {
    setRunningAiReport(true);
    setAiReportTitle('AI Project Progress Report');
    try {
      const res = await generateProjectProgressReportWithAi({
        repoFullName: repo.fullName,
        description: repo.description,
        openPrCount: openPrs.length,
        openIssues,
        milestones,
        contributors,
        recentCommits: commits
      });
      setAiReportMd(res.markdown);
    } finally {
      setRunningAiReport(false);
    }
  };

  const handleSummarizeCommits = async () => {
    setRunningAiReport(true);
    setAiReportTitle('AI Commit History Summary');
    try {
      const res = await summarizeCommitHistoryWithAi(repo.fullName, commits);
      setAiReportMd(res.markdown);
    } finally {
      setRunningAiReport(false);
    }
  };

  const totalLangBytes = Object.values(languages).reduce((sum, v) => sum + v, 0);
  const totalContributions = contributors.reduce((sum, c) => sum + c.contributions, 0) || 1;
  const filteredTree = treeFiles.filter(
    f => !fileFilter.trim() || f.path.toLowerCase().includes(fileFilter.toLowerCase().trim())
  );

  if (loading) {
    return (
      <div className="p-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center flex flex-col items-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        <span>Loading project dashboard for {repo.fullName}...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Project Header Banner */}
      <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">{repo.fullName}</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {repo.visibility}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 font-semibold">
                <Star className="w-3.5 h-3.5" /> {repo.stars}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {repo.description || 'No repository description set.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={selectedBranch}
              onChange={e => handleBranchSwitch(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
            >
              {branches.length > 0 ? (
                branches.map(b => (
                  <option key={b.name} value={b.name}>
                    branch: {b.name} {b.protected ? '🔒' : ''}
                  </option>
                ))
              ) : (
                <option value={selectedBranch}>branch: {selectedBranch}</option>
              )}
            </select>
            <button
              type="button"
              disabled={runningAiReport}
              onClick={handleGenerateProgressReport}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {runningAiReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>AI Progress Report</span>
            </button>
            <button
              type="button"
              disabled={runningAiReport}
              onClick={handleSummarizeCommits}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5"
            >
              <GitCommit className="w-3.5 h-3.5 text-blue-600" />
              <span>Summarize Commits</span>
            </button>
            <a
              href={repo.htmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              title="Open on GitHub"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>

        {/* 4 Live Project KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
            <div className="text-slate-500 flex items-center gap-1"><GitBranch className="w-3.5 h-3.5 text-blue-600" /> Branches</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{branches.length}</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
            <div className="text-slate-500 flex items-center gap-1"><GitPullRequest className="w-3.5 h-3.5 text-emerald-600" /> Open PRs</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{openPrs.length}</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
            <div className="text-slate-500 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5 text-amber-600" /> Open Issues</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{openIssues.length}</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
            <div className="text-slate-500 flex items-center gap-1"><Users className="w-3.5 h-3.5 text-indigo-600" /> Contributors</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{contributors.length}</div>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 text-xs font-semibold">
          {(
            [
              { id: 'overview', label: 'Project Overview & Analytics', icon: <BarChart3 className="w-3.5 h-3.5" /> },
              { id: 'code', label: `Code & README (${treeFiles.length})`, icon: <FolderTree className="w-3.5 h-3.5" /> },
              { id: 'compare', label: 'Compare Branches & Commits', icon: <GitCompare className="w-3.5 h-3.5" /> },
              { id: 'activity', label: `Activity Timeline (${events.length})`, icon: <Activity className="w-3.5 h-3.5" /> }
            ] as const
          ).map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors ${
                subTab === t.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* AI Report Drawer Card */}
      {aiReportMd && (
        <div className="p-5 rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-indigo-900 dark:text-indigo-200">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-indigo-600" /> {aiReportTitle}
            </span>
            <button type="button" onClick={() => setAiReportMd(null)} className="text-slate-400 hover:text-slate-600">
              Dismiss
            </button>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200/70 dark:border-indigo-900">
            <MarkdownRenderer content={aiReportMd} />
          </div>
        </div>
      )}

      {/* TAB 1: Overview, Milestones, Contributors, PRs, Issues, Commits */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
          <div className="lg:col-span-2 space-y-4">
            {/* Open Pull Requests */}
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <GitPullRequest className="w-4 h-4 text-emerald-600" /> Open Pull Requests ({openPrs.length})
              </h3>
              {openPrs.length === 0 ? (
                <p className="text-slate-400">No open pull requests in this repository.</p>
              ) : (
                openPrs.slice(0, 6).map(pr => (
                  <div
                    key={pr.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        #{pr.number} {pr.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        @{pr.author.login} • {pr.headRef} → {pr.baseRef}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenPullRequest(repo.fullName, pr.number)}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shrink-0"
                    >
                      Open Review
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Milestones */}
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Milestone className="w-4 h-4 text-indigo-600" /> Project Milestones ({milestones.length})
              </h3>
              {milestones.length === 0 ? (
                <p className="text-slate-400">No milestones created in this repository yet.</p>
              ) : (
                milestones.map(m => {
                  const total = m.openIssues + m.closedIssues;
                  const pct = total > 0 ? Math.round((m.closedIssues / total) * 100) : 0;
                  return (
                    <div key={m.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-white">{m.title}</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {pct}% ({m.closedIssues}/{total}){m.dueOn ? ` • Due ${m.dueOn.slice(0, 10)}` : ''}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Recent Commits */}
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <GitCommit className="w-4 h-4 text-blue-600" /> Recent Commits ({selectedBranch})
              </h3>
              {commits.length === 0 ? (
                <p className="text-slate-400">No commits loaded on {selectedBranch}.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {commits.slice(0, 10).map(c => (
                    <div key={c.hash} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">{c.message}</div>
                        <div className="text-[11px] text-slate-400">
                          {c.author} • {new Date(c.date).toLocaleDateString()}
                        </div>
                      </div>
                      <a
                        href={c.url || `https://github.com/${repo.fullName}/commit/${c.hash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[11px] text-blue-600 hover:underline shrink-0"
                      >
                        {c.shortHash}
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Contributors Analytics, Languages & Open Issues */}
          <div className="space-y-4">
            {/* Team Contribution Analytics */}
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-indigo-600" /> Team Contribution Analytics
              </h3>
              {contributors.length === 0 ? (
                <p className="text-slate-400">No contributor metrics available.</p>
              ) : (
                contributors.slice(0, 8).map(c => {
                  const share = Math.round((c.contributions / totalContributions) * 100);
                  return (
                    <div key={c.login} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          {c.avatarUrl && <img src={c.avatarUrl} alt={c.login} className="w-5 h-5 rounded-full" />}
                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">@{c.login}</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          {c.contributions} ({share}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-blue-600 rounded-full" style={{ width: `${Math.max(4, share)}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Languages Breakdown */}
            {totalLangBytes > 0 && (
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Code2 className="w-4 h-4 text-emerald-600" /> Languages
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(languages)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 8)
                    .map(([lang, bytes]) => (
                      <span
                        key={lang}
                        className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px]"
                      >
                        {lang} {Math.round((bytes / totalLangBytes) * 100)}%
                      </span>
                    ))}
                </div>
              </div>
            )}

            {/* Open Issues */}
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-600" /> Open Issues ({openIssues.length})
              </h3>
              {openIssues.length === 0 ? (
                <p className="text-slate-400">No open issues.</p>
              ) : (
                openIssues.slice(0, 8).map(iss => (
                  <a
                    key={iss.id}
                    href={iss.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 transition-colors"
                  >
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      #{iss.number} {iss.title}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      @{iss.authorLogin} {iss.milestoneTitle ? `• ${iss.milestoneTitle}` : ''}
                    </div>
                  </a>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Interactive File Structure, Source Code & README Viewer */}
      {subTab === 'code' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2 max-h-[70vh] flex flex-col">
            <input
              type="text"
              value={fileFilter}
              onChange={e => setFileFilter(e.target.value)}
              placeholder="Filter files (e.g. App.tsx, schema)..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setActiveFilePath(null)}
              className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                activeFilePath === null
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" /> README.md Overview
            </button>
            <div className="flex-1 overflow-y-auto space-y-0.5 pr-1">
              {filteredTree.slice(0, 200).map(f => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => handleOpenFile(f.path)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg font-mono text-[11px] flex items-center gap-1.5 truncate ${
                    activeFilePath === f.path
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <FileCode2 className="w-3 h-3 shrink-0 opacity-70" />
                  <span className="truncate">{f.path}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 max-h-[70vh] overflow-auto">
            {activeFilePath === null ? (
              readme ? (
                <MarkdownRenderer content={readme} />
              ) : (
                <p className="text-xs text-slate-400">No README found in this repository. Select any source file on the left to read its code.</p>
              )
            ) : loadingFile ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading {activeFilePath}...
              </div>
            ) : (
              <div className="space-y-2">
                <div className="pb-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{activeFilePath}</span>
                  <span className="text-[11px] text-slate-400 font-mono">@{selectedBranch}</span>
                </div>
                {activeFilePath.toLowerCase().endsWith('.md') ? (
                  <MarkdownRenderer content={activeFileContent} />
                ) : (
                  <div className="rounded-xl bg-slate-950 text-slate-100 font-mono text-[11.5px] leading-relaxed overflow-x-auto p-3">
                    <table className="w-full border-collapse">
                      <tbody>
                        {activeFileContent.split('\n').map((codeLine, lineIdx) => {
                          const ext = activeFilePath.split('.').pop()?.toLowerCase() || '';
                          const langMap: Record<string, string> = {
                            ts: 'typescript', tsx: 'tsx', js: 'javascript', jsx: 'jsx',
                            py: 'python', json: 'json', css: 'css', sh: 'bash', sql: 'sql'
                          };
                          const grammar = Prism.languages[langMap[ext] || ''] || Prism.languages.javascript;
                          const html = grammar ? Prism.highlight(codeLine || ' ', grammar, langMap[ext] || 'javascript') : codeLine;
                          return (
                            <tr key={lineIdx} className="hover:bg-slate-900/70">
                              <td className="w-10 pr-3 text-right select-none text-slate-500 align-top">
                                {lineIdx + 1}
                              </td>
                              <td
                                className="whitespace-pre"
                                dangerouslySetInnerHTML={{ __html: html }}
                              />
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Branch & Commit Comparison */}
      {subTab === 'compare' && (
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Base Branch / SHA</label>
              <input
                list="gh-branches-list"
                value={compareBase}
                onChange={e => setCompareBase(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Compare Head Branch / SHA</label>
              <input
                list="gh-branches-list"
                value={compareHead}
                onChange={e => setCompareHead(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
            </div>
            <button
              type="button"
              disabled={comparing || !compareBase.trim() || !compareHead.trim()}
              onClick={handleRunCompare}
              className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {comparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitCompare className="w-3.5 h-3.5" />}
              <span>Compare Diff</span>
            </button>
          </div>
          <datalist id="gh-branches-list">
            {branches.map(b => (
              <option key={b.name} value={b.name} />
            ))}
          </datalist>

          {compareError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300">{compareError}</div>
          )}

          {compareResult && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Status: <strong className="uppercase">{compareResult.status}</strong> •{' '}
                  <strong>{compareResult.aheadBy}</strong> ahead / <strong>{compareResult.behindBy}</strong> behind •{' '}
                  <strong>{compareResult.totalCommits}</strong> commit(s)
                </span>
                {compareResult.htmlUrl && (
                  <a href={compareResult.htmlUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                    View on GitHub →
                  </a>
                )}
              </div>
              <CodeDiffViewer files={compareResult.files} />
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Project Activity Timeline */}
      {subTab === 'activity' && (
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 text-xs">
          <h3 className="font-bold text-slate-900 dark:text-white">Repository Activity Timeline</h3>
          {events.length === 0 ? (
            <p className="text-slate-400">No recent repository events available.</p>
          ) : (
            events.map(ev => (
              <div key={ev.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {ev.actorAvatar && <img src={ev.actorAvatar} alt={ev.actorLogin} className="w-6 h-6 rounded-full shrink-0" />}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{ev.summary}</div>
                    <div className="text-[11px] text-slate-400">@{ev.actorLogin} • {ev.type}</div>
                  </div>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">{new Date(ev.createdAt).toLocaleString()}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
