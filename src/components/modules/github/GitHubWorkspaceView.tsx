import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Building2,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  GitBranch,
  GitPullRequest,
  KeyRound,
  LayoutGrid,
  Loader2,
  Pin,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Users,
  Webhook,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import {
  checkGitHubOAuthStatus,
  exchangeGitHubOAuthCode,
  fetchAccessibleRepos,
  fetchAssignedIssues,
  fetchAuthenticatedUser,
  fetchTeamRepos,
  fetchUserOrgs,
  fetchUserTeams,
  getGitHubToken,
  getPinnedGitHubRepos,
  GitHubIssueItem,
  GitHubOrgItem,
  GitHubRepoSummary,
  GitHubTeamItem,
  GitHubUserProfile,
  setGitHubToken,
  togglePinnedGitHubRepo
} from '../../../services/githubService';
import { PullRequestsDashboard } from './PullRequestsDashboard';
import { ProjectDevDashboard } from './ProjectDevDashboard';

export const GitHubWorkspaceView: React.FC = () => {
  const {
    courses,
    addGitHubRepo,
    githubRepos,
    githubNavTarget,
    setGithubNavTarget,
    syncGitHubNotificationsNow,
    addAppNotification
  } = useApp();

  const [activeTab, setActiveTab] = useState<'prs' | 'repos' | 'project' | 'issues'>('prs');
  const [tokenInput, setTokenInput] = useState(getGitHubToken());
  const [isConnected, setIsConnected] = useState(Boolean(getGitHubToken()));
  const [oauthAvailable, setOauthAvailable] = useState(false);
  const [checkingOAuth, setCheckingOAuth] = useState(false);
  const [oauthDiag, setOauthDiag] = useState<{
    clientIdConfigured: boolean;
    clientSecretConfigured: boolean;
    error?: string;
  }>({ clientIdConfigured: false, clientSecretConfigured: false });

  const [currentUser, setCurrentUser] = useState<GitHubUserProfile | null>(null);
  const [orgs, setOrgs] = useState<GitHubOrgItem[]>([]);
  const [teams, setTeams] = useState<GitHubTeamItem[]>([]);
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [assignedIssues, setAssignedIssues] = useState<GitHubIssueItem[]>([]);
  const [pinnedRepos, setPinnedRepos] = useState<string[]>(() => getPinnedGitHubRepos());

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showWebhookModal, setShowWebhookModal] = useState(false);

  // Repo explorer filters
  const [repoSearch, setRepoSearch] = useState('');
  const [orgFilter, setOrgFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'public' | 'private'>('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [teamScopedRepos, setTeamScopedRepos] = useState<GitHubRepoSummary[] | null>(null);

  // Selected project & PR target
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepoSummary | null>(null);
  const [targetPr, setTargetPr] = useState<{ repoFullName: string; prNumber: number } | null>(null);

  // Sync deep-link targets from Notification Center or Today Dashboard
  useEffect(() => {
    if (!githubNavTarget) return;
    if (githubNavTarget.tab) setActiveTab(githubNavTarget.tab);
    if (githubNavTarget.repoFullName && githubNavTarget.prNumber) {
      setTargetPr({
        repoFullName: githubNavTarget.repoFullName,
        prNumber: githubNavTarget.prNumber
      });
      setActiveTab('prs');
      setGithubNavTarget(null);
    } else if (githubNavTarget.repoFullName) {
      // Wait for repos to finish loading before resolving non-PR repository deep links
      if (repos.length === 0) return;
      const match = repos.find(r => r.fullName.toLowerCase() === githubNavTarget.repoFullName?.toLowerCase());
      if (match) {
        setSelectedRepo(match);
        setActiveTab('project');
      }
      setGithubNavTarget(null);
    } else {
      setGithubNavTarget(null);
    }
  }, [githubNavTarget, repos]);

  const refreshOAuthStatus = async () => {
    setCheckingOAuth(true);
    try {
      const s = await checkGitHubOAuthStatus();
      setOauthAvailable(s.oauthConfigured);
      setOauthDiag({
        clientIdConfigured: s.clientIdConfigured,
        clientSecretConfigured: s.clientSecretConfigured,
        error: s.error
      });
    } finally {
      setCheckingOAuth(false);
    }
  };

  // Re-check live OAuth status whenever the Auth Modal opens
  useEffect(() => {
    if (showAuthModal) {
      refreshOAuthStatus();
    }
  }, [showAuthModal]);

  // Check OAuth server availability & handle OAuth callback (?code=...&state=nook_gh_...)
  useEffect(() => {
    refreshOAuthStatus();

    try {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const state = params.get('state') || '';
      if (code && state.startsWith('nook_gh_')) {
        const cleanUrl = `${window.location.origin}${window.location.pathname}`;
        window.history.replaceState({}, '', cleanUrl);
        const expectedState = sessionStorage.getItem('nook_gh_oauth_state');
        sessionStorage.removeItem('nook_gh_oauth_state');
        if (expectedState && expectedState !== state) {
          setError('GitHub OAuth state mismatch (CSRF protection). Please try signing in again.');
          return;
        }
        setLoading(true);
        exchangeGitHubOAuthCode(code, cleanUrl)
          .then(res => {
            setGitHubToken(res.accessToken);
            setTokenInput(res.accessToken);
            setIsConnected(true);
            loadGitHubWorkspace(res.accessToken);
          })
          .catch(err => setError(err?.message || 'GitHub OAuth login failed.'))
          .finally(() => setLoading(false));
      }
    } catch { }
  }, []);

  const loadGitHubWorkspace = async (tokenOverride?: string) => {
    const activeToken = (tokenOverride ?? getGitHubToken()).trim();
    if (!activeToken) {
      setIsConnected(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [profile, accessible, userOrgs, userTeams, issues] = await Promise.all([
        fetchAuthenticatedUser(activeToken),
        fetchAccessibleRepos(activeToken),
        fetchUserOrgs(activeToken).catch(() => []),
        fetchUserTeams(activeToken).catch(() => []),
        fetchAssignedIssues(activeToken).catch(() => [])
      ]);
      setCurrentUser(profile);
      setRepos(accessible);
      setOrgs(userOrgs);
      setTeams(userTeams);
      setAssignedIssues(issues);
      setIsConnected(true);
      if (!selectedRepo && accessible.length > 0) {
        const firstPinned = accessible.find(r => pinnedRepos.includes(r.fullName));
        setSelectedRepo(firstPinned || accessible[0]);
      }
      syncGitHubNotificationsNow().catch(() => {});
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to GitHub API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (getGitHubToken()) {
      loadGitHubWorkspace();
    }
  }, []);

  // Load team-specific repos when a team filter is selected
  useEffect(() => {
    if (teamFilter === 'all') {
      setTeamScopedRepos(null);
      return;
    }
    const [orgLogin, slug] = teamFilter.split('/');
    if (!orgLogin || !slug) return;
    fetchTeamRepos(orgLogin, slug)
      .then(list => setTeamScopedRepos(list))
      .catch(() => setTeamScopedRepos([]));
  }, [teamFilter]);

  const handleSaveToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setGitHubToken(tokenInput.trim());
    setShowAuthModal(false);
    await loadGitHubWorkspace(tokenInput.trim());
  };

  const handleStartOAuth = () => {
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const state = `nook_gh_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    try {
      sessionStorage.setItem('nook_gh_oauth_state', state);
    } catch { }
    window.location.href = `/api/github/oauth?action=authorize&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
  };

  const handleDisconnect = () => {
    setGitHubToken('');
    setTokenInput('');
    setIsConnected(false);
    setCurrentUser(null);
    setRepos([]);
    setAssignedIssues([]);
    setSelectedRepo(null);
  };

  const languagesList = useMemo(
    () => Array.from(new Set(repos.map(r => r.language).filter(Boolean))).sort(),
    [repos]
  );

  const filteredRepos = useMemo(() => {
    const base = teamScopedRepos ?? repos;
    const q = repoSearch.toLowerCase().trim();
    return base
      .filter(r => {
        if (onlyPinned && !pinnedRepos.includes(r.fullName)) return false;
        if (visibilityFilter !== 'all' && r.visibility !== visibilityFilter) return false;
        if (languageFilter !== 'all' && r.language !== languageFilter) return false;
        if (orgFilter === 'personal' && r.ownerType !== 'User') return false;
        if (orgFilter !== 'all' && orgFilter !== 'personal' && r.owner.toLowerCase() !== orgFilter.toLowerCase()) {
          return false;
        }
        if (
          q &&
          !r.fullName.toLowerCase().includes(q) &&
          !r.description.toLowerCase().includes(q) &&
          !r.language.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aPin = pinnedRepos.includes(a.fullName) ? 1 : 0;
        const bPin = pinnedRepos.includes(b.fullName) ? 1 : 0;
        if (aPin !== bPin) return bPin - aPin;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [repos, teamScopedRepos, repoSearch, orgFilter, visibilityFilter, languageFilter, onlyPinned, pinnedRepos]);

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/github/webhook`
      : 'https://your-app.vercel.app/api/github/webhook';

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
      {/* Header Bar */}
      <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center shrink-0">
            <FolderGit2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                GitHub Engineering Hub &amp; Pull Request Studio
              </h1>
              {currentUser && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold">
                  {currentUser.avatarUrl && <img src={currentUser.avatarUrl} alt={currentUser.login} className="w-3.5 h-3.5 rounded-full" />}
                  @{currentUser.login}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Centralized repositories, organizations, pull request code diffs, inline reviews, CI checks, project analytics, and webhook notifications.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowWebhookModal(true)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5"
          >
            <Webhook className="w-3.5 h-3.5 text-indigo-600" />
            <span>Webhook Setup</span>
          </button>

          {isConnected ? (
            <>
              <button
                type="button"
                disabled={loading}
                onClick={() => loadGitHubWorkspace()}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Sync GitHub</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200"
              >
                Auth Settings
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Connect GitHub Account</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Not Connected Empty State */}
      {!isConnected ? (
        <div className="p-8 sm:p-10 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center space-y-4">
          <FolderGit2 className="w-12 h-12 mx-auto text-slate-400" />
          <div className="space-y-1 max-w-lg mx-auto">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Connect Your GitHub Account
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Sign in with GitHub OAuth or paste a GitHub Personal Access Token (`repo`, `read:org`, `notifications` scopes) to access all your repositories, organizations, open pull requests, inline code diffs, CI checks, and project analytics.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            {oauthAvailable && (
              <button
                type="button"
                onClick={handleStartOAuth}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-bold flex items-center gap-2 shadow-sm"
              >
                <ShieldCheck className="w-4 h-4" /> Continue with GitHub OAuth
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm"
            >
              <KeyRound className="w-4 h-4" /> Connect with GitHub Token / OAuth
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Main Hub Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs font-semibold">
            {(
              [
                { id: 'prs', label: 'Pull Requests & Reviews', icon: <GitPullRequest className="w-3.5 h-3.5" /> },
                { id: 'repos', label: `Repositories (${repos.length})`, icon: <FolderGit2 className="w-3.5 h-3.5" /> },
                { id: 'project', label: selectedRepo ? `Project: ${selectedRepo.name}` : 'Project Dashboard', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
                { id: 'issues', label: `Assigned Issues (${assignedIssues.length})`, icon: <AlertCircle className="w-3.5 h-3.5" /> }
              ] as const
            ).map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all ${
                  activeTab === t.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* TAB: Pull Requests Dashboard */}
          {activeTab === 'prs' && (
            <PullRequestsDashboard
              currentUser={currentUser}
              repos={repos}
              initialTargetPr={targetPr}
              onClearInitialTarget={() => setTargetPr(null)}
              onReviewSubmitted={(repoFullName, prNumber, actionLabel) => {
                addAppNotification({
                  title: `Review Submitted: ${repoFullName}#${prNumber}`,
                  message: `You submitted ${actionLabel} on ${repoFullName}#${prNumber}.`,
                  type: 'github',
                  priority: 'medium',
                  githubCategory: actionLabel === 'APPROVE' ? 'pr_approved' : 'pr_changes_requested',
                  repoFullName,
                  prNumber,
                  link: 'github'
                });
              }}
            />
          )}

          {/* TAB: Repositories Explorer */}
          {activeTab === 'repos' && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs shadow-sm">
                <div className="relative lg:col-span-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={repoSearch}
                    onChange={e => setRepoSearch(e.target.value)}
                    placeholder="Search repos, descriptions, languages..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none"
                  />
                </div>
                <select
                  value={orgFilter}
                  onChange={e => {
                    setOrgFilter(e.target.value);
                    setTeamFilter('all');
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="all">All Owners &amp; Orgs</option>
                  <option value="personal">Personal Repositories</option>
                  {orgs.map(o => (
                    <option key={o.id} value={o.login}>
                      Org: {o.login}
                    </option>
                  ))}
                </select>
                <select
                  value={teamFilter}
                  onChange={e => setTeamFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="all">All Teams ({teams.length})</option>
                  {teams.map(t => (
                    <option key={t.id} value={`${t.orgLogin}/${t.slug}`}>
                      {t.orgLogin} / {t.name}
                    </option>
                  ))}
                </select>
                <select
                  value={languageFilter}
                  onChange={e => setLanguageFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="all">All Languages</option>
                  {languagesList.map(l => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5">
                  <select
                    value={visibilityFilter}
                    onChange={e => setVisibilityFilter(e.target.value as any)}
                    className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="all">All</option>
                    <option value="public">Public</option>
                    <option value="private">Private</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setOnlyPinned(p => !p)}
                    className={`px-2.5 py-1.5 rounded-lg border font-semibold flex items-center gap-1 ${
                      onlyPinned
                        ? 'bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-950 dark:border-amber-800 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                    title="Show pinned favorites only"
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Repo Cards */}
              {loading && repos.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  <span>Loading your repositories...</span>
                </div>
              ) : filteredRepos.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                  No repositories match your current filters.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredRepos.map(r => {
                    const isPinned = pinnedRepos.includes(r.fullName);
                    const isLinkedToCourse = githubRepos.some(
                      gr => gr.owner.toLowerCase() === r.owner.toLowerCase() && gr.repo.toLowerCase() === r.name.toLowerCase()
                    );
                    return (
                      <div
                        key={r.id}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hover:border-blue-400 dark:hover:border-blue-600 transition-all flex flex-col justify-between gap-3 text-xs"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {r.ownerType === 'Organization' ? (
                                  <Building2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                ) : (
                                  <FolderGit2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                )}
                                <span className="font-bold text-slate-900 dark:text-white truncate">{r.fullName}</span>
                              </div>
                              <div className="flex items-center gap-1.5 mt-1 text-[10px] text-slate-500">
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 uppercase font-semibold">
                                  {r.visibility}
                                </span>
                                <span className="font-mono">{r.language}</span>
                                <span className="inline-flex items-center gap-0.5"><Star className="w-3 h-3 text-amber-500" /> {r.stars}</span>
                                <span className="inline-flex items-center gap-0.5"><GitBranch className="w-3 h-3" /> {r.defaultBranch}</span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPinnedRepos(togglePinnedGitHubRepo(r.fullName))}
                              className={`p-1 rounded-lg transition-colors ${
                                isPinned
                                  ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/40'
                                  : 'text-slate-400 hover:text-amber-500'
                              }`}
                              title={isPinned ? 'Unpin favorite repository' : 'Pin favorite repository'}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 min-h-[2rem]">
                            {r.description || 'No description provided.'}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRepo(r);
                              setActiveTab('project');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold hover:opacity-90"
                          >
                            Open Project Dashboard
                          </button>
                          <div className="flex items-center gap-1.5">
                            {!isLinkedToCourse && courses[0] && (
                              <button
                                type="button"
                                onClick={() => addGitHubRepo(courses[0].id, r.owner, r.name, r.defaultBranch)}
                                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="Link this repository to your first course for Study Agent access"
                              >
                                + Link Course
                              </button>
                            )}
                            <a
                              href={r.htmlUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-700"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: Development Project Dashboard */}
          {activeTab === 'project' && (
            selectedRepo ? (
              <ProjectDevDashboard
                repo={selectedRepo}
                onOpenPullRequest={(repoFullName, prNumber) => {
                  setTargetPr({ repoFullName, prNumber });
                  setActiveTab('prs');
                }}
              />
            ) : (
              <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                Select any repository in the Repositories tab to open its Development Project Dashboard.
              </div>
            )
          )}

          {/* TAB: Assigned Issues */}
          {activeTab === 'issues' && (
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Open Issues Assigned to You ({assignedIssues.length})
                </h2>
                <button
                  type="button"
                  onClick={() => syncGitHubNotificationsNow()}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1"
                >
                  <Bell className="w-3.5 h-3.5 text-blue-600" /> Sync GitHub Notifications
                </button>
              </div>
              {assignedIssues.length === 0 ? (
                <p className="text-slate-400 py-6 text-center">No open issues currently assigned to @{currentUser?.login}.</p>
              ) : (
                assignedIssues.map(iss => (
                  <a
                    key={iss.id}
                    href={iss.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-blue-400 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] text-slate-500">{iss.repoFullName} #{iss.number}</span>
                        {iss.labels.slice(0, 3).map(l => (
                          <span
                            key={l.name}
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                            style={{ backgroundColor: `#${l.color}25`, color: `#${l.color}` }}
                          >
                            {l.name}
                          </span>
                        ))}
                      </div>
                      <div className="font-bold text-slate-900 dark:text-white">{iss.title}</div>
                      <div className="text-[11px] text-slate-500">
                        Updated {new Date(iss.updatedAt).toLocaleDateString()}
                        {iss.milestoneTitle ? ` • Milestone: ${iss.milestoneTitle}` : ''}
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                  </a>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* Auth / OAuth Connection Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">GitHub Authentication</h3>
              <button type="button" onClick={() => setShowAuthModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            {oauthAvailable ? (
              <button
                type="button"
                onClick={handleStartOAuth}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 font-bold flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" /> Sign in via GitHub OAuth
              </button>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 space-y-2">
                <div>
                  <strong>GitHub OAuth / App:</strong> Add <code className="font-mono">GITHUB_CLIENT_ID</code> &amp; <code className="font-mono">GITHUB_CLIENT_SECRET</code> in Vercel Environment Variables (with <strong>Production</strong> enabled) and <strong>Redeploy</strong> to enable 1-click OAuth, or connect immediately below with a Personal Access Token.
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70">
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className={oauthDiag.clientIdConfigured ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400'}>
                      CLIENT_ID: {oauthDiag.clientIdConfigured ? '✓ Detected' : '✗ Missing'}
                    </span>
                    <span className={oauthDiag.clientSecretConfigured ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400'}>
                      CLIENT_SECRET: {oauthDiag.clientSecretConfigured ? '✓ Detected' : '✗ Missing'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={refreshOAuthStatus}
                    disabled={checkingOAuth}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[10px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${checkingOAuth ? 'animate-spin' : ''}`} />
                    {checkingOAuth ? 'Checking...' : 'Re-check'}
                  </button>
                </div>
                {oauthDiag.error && (
                  <div className="text-[10px] text-rose-600 dark:text-rose-400">
                    Endpoint check: {oauthDiag.error}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSaveToken} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  GitHub Personal Access Token (PAT)
                </label>
                <input
                  type="password"
                  value={tokenInput}
                  onChange={e => setTokenInput(e.target.value)}
                  placeholder="ghp_... or github_pat_..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Recommended scopes: <code>repo</code>, <code>read:org</code>, <code>notifications</code>, <code>read:user</code>.
                </p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                {isConnected ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleDisconnect();
                      setShowAuthModal(false);
                    }}
                    className="text-rose-600 font-semibold hover:underline"
                  >
                    Disconnect
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowAuthModal(false)} className="px-3 py-1.5 rounded-lg text-slate-500">
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold">
                    Save &amp; Connect
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Webhook Configuration Modal */}
      {showWebhookModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Webhook className="w-4 h-4 text-indigo-600" /> Real-Time GitHub Webhook Setup
              </h3>
              <button type="button" onClick={() => setShowWebhookModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Add this Payload URL in your GitHub Repository or Organization → <strong>Settings → Webhooks</strong> to receive instant in-app notifications for PR review requests, approvals, mentions, new commits, issues, and milestones:
            </p>
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-[11px] break-all select-all">
              {webhookUrl}
            </div>
            <ul className="list-disc pl-5 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              <li>Content type: <code>application/json</code></li>
              <li>Secret: Optional — set the same value in Vercel as <code>GITHUB_WEBHOOK_SECRET</code> for HMAC SHA-256 verification.</li>
              <li>Events: <strong>Pull requests</strong>, <strong>Pull request reviews</strong>, <strong>Pull request review comments</strong>, <strong>Issue comments</strong>, <strong>Issues</strong>, <strong>Pushes</strong>, <strong>Milestones</strong>.</li>
            </ul>
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Even without webhooks configured, StudyPlanner also syncs live GitHub Notifications &amp; Review Requests automatically via the GitHub API.</span>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowWebhookModal(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
