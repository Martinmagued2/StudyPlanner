import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileDiff,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
  XCircle
} from 'lucide-react';
import {
  addPullRequestGeneralComment,
  addPullRequestInlineComment,
  dismissPullRequestReview,
  fetchBranchProtection,
  fetchPullRequestChecks,
  fetchPullRequestDetail,
  fetchPullRequestFiles,
  fetchPullRequestIssueComments,
  fetchPullRequestReviewComments,
  fetchPullRequestReviews,
  fetchRepoPullRequests,
  GitHubBranchProtectionInfo,
  GitHubIssueComment,
  GitHubPRChecksSummary,
  GitHubPRDetail,
  GitHubPRFile,
  GitHubPRReview,
  GitHubPRReviewComment,
  GitHubPRSummary,
  GitHubRepoSummary,
  GitHubUserProfile,
  mergePullRequest,
  replyToPullRequestReviewComment,
  searchGitHubPullRequests,
  submitPullRequestReview
} from '../../../services/githubService';
import {
  PrAiAnalysisResult,
  summarizePullRequestWithAi
} from '../../../services/githubAiService';
import { CodeDiffViewer } from './CodeDiffViewer';
import { MarkdownRenderer } from '../../common/MarkdownRenderer';

export type PrFilterTab =
  | 'requested_from_me'
  | 'awaiting_my_review'
  | 'approved_by_me'
  | 'changes_requested'
  | 'open'
  | 'merged'
  | 'closed'
  | 'recently_updated';

interface PullRequestsDashboardProps {
  currentUser: GitHubUserProfile | null;
  repos: GitHubRepoSummary[];
  initialTargetPr?: { repoFullName: string; prNumber: number } | null;
  onClearInitialTarget?: () => void;
  onReviewSubmitted?: (repoFullName: string, prNumber: number, actionLabel: string) => void;
}

function formatAge(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export const PullRequestsDashboard: React.FC<PullRequestsDashboardProps> = ({
  currentUser,
  repos,
  initialTargetPr,
  onClearInitialTarget,
  onReviewSubmitted
}) => {
  const [prs, setPrs] = useState<GitHubPRSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [filterTab, setFilterTab] = useState<PrFilterTab>('open');
  const [searchQuery, setSearchQuery] = useState('');
  const [repoFilter, setRepoFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'updated' | 'oldest' | 'comments'>('updated');

  // Selected PR Full Review Studio State
  const [selectedPrRef, setSelectedPrRef] = useState<{ owner: string; repo: string; number: number } | null>(null);
  const [prDetail, setPrDetail] = useState<GitHubPRDetail | null>(null);
  const [prFiles, setPrFiles] = useState<GitHubPRFile[]>([]);
  const [prReviews, setPrReviews] = useState<GitHubPRReview[]>([]);
  const [prInlineComments, setPrInlineComments] = useState<GitHubPRReviewComment[]>([]);
  const [prIssueComments, setPrIssueComments] = useState<GitHubIssueComment[]>([]);
  const [prChecks, setPrChecks] = useState<GitHubPRChecksSummary | null>(null);
  const [branchProtection, setBranchProtection] = useState<GitHubBranchProtectionInfo | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'diff' | 'checks'>('overview');

  // General comment & AI analysis
  const [generalComment, setGeneralComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<PrAiAnalysisResult | null>(null);
  const [runningAi, setRunningAi] = useState(false);

  // Explicit Confirmation Modals (NEVER auto-approve or auto-merge)
  const [reviewModal, setReviewModal] = useState<'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT' | null>(null);
  const [reviewBody, setReviewBody] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [dismissTarget, setDismissTarget] = useState<GitHubPRReview | null>(null);
  const [dismissReason, setDismissReason] = useState('');
  const [submittingDismiss, setSubmittingDismiss] = useState(false);

  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeMethod, setMergeMethod] = useState<'merge' | 'squash' | 'rebase'>('squash');
  const [mergeTitle, setMergeTitle] = useState('');
  const [mergeMessage, setMergeMessage] = useState('');
  const [submittingMerge, setSubmittingMerge] = useState(false);

  const [actionToast, setActionToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = (ok: boolean, text: string) => {
    setActionToast({ ok, text });
    setTimeout(() => setActionToast(null), 4500);
  };

  const loadPullRequests = async () => {
    if (!currentUser && repos.length === 0) return;
    setLoadingList(true);
    setListError(null);
    try {
      const mergedMap = new Map<string, GitHubPRSummary>();

      // 1. Cross-repo GitHub search for PRs involving / requested from the authenticated user
      if (currentUser) {
        const [requested, reviewed, authored] = await Promise.all([
          searchGitHubPullRequests('is:pr is:open review-requested:@me', currentUser.login).catch(() => []),
          searchGitHubPullRequests('is:pr reviewed-by:@me', currentUser.login).catch(() => []),
          searchGitHubPullRequests('is:pr author:@me', currentUser.login).catch(() => [])
        ]);

        for (const pr of [...requested, ...reviewed, ...authored]) {
          const key = `${pr.repoFullName}#${pr.number}`;
          const prev = mergedMap.get(key);
          mergedMap.set(key, {
            ...pr,
            reviewRequestedFromMe: Boolean(prev?.reviewRequestedFromMe || pr.reviewRequestedFromMe)
          });
        }
      }

      // 2. Live PRs from top active/connected repositories (includes branch names + requested_reviewers)
      const repoSlice = repos.slice(0, 20);
      const repoPrBatches = await Promise.all(
        repoSlice.map(r =>
          fetchRepoPullRequests(r.owner, r.name, 'all', currentUser?.login).catch(() => [])
        )
      );

      for (const batch of repoPrBatches) {
        for (const pr of batch) {
          const key = `${pr.repoFullName}#${pr.number}`;
          const prev = mergedMap.get(key);
          mergedMap.set(key, {
            ...pr,
            reviewRequestedFromMe: Boolean(prev?.reviewRequestedFromMe || pr.reviewRequestedFromMe)
          });
        }
      }

      const list = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );

      // 3. Hydrate myReviewState for recent PRs so Approved / Changes Requested / Awaiting filters work immediately
      if (currentUser && list.length > 0) {
        const toHydrate = list.slice(0, 18);
        const reviewStates = await Promise.all(
          toHydrate.map(async pr => {
            const revs = await fetchPullRequestReviews(pr.owner, pr.repo, pr.number).catch(() => []);
            const mine = [...revs]
              .reverse()
              .find(r => r.userLogin.toLowerCase() === currentUser.login.toLowerCase() && r.state !== 'PENDING');
            return { key: `${pr.repoFullName}#${pr.number}`, state: mine?.state || null };
          })
        );
        const stateMap = new Map(reviewStates.map(x => [x.key, x.state]));
        list.forEach(pr => {
          const st = stateMap.get(`${pr.repoFullName}#${pr.number}`);
          if (st) pr.myReviewState = st;
        });
      }

      setPrs(list);
    } catch (err: any) {
      setListError(err?.message || 'Failed loading pull requests from GitHub.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadPullRequests();
  }, [currentUser?.login, repos.length]);

  // Support direct deep-link opening from Notification Center or Today Dashboard
  useEffect(() => {
    if (!initialTargetPr) return;
    const [owner, repo] = initialTargetPr.repoFullName.split('/');
    if (owner && repo && initialTargetPr.prNumber) {
      setSelectedPrRef({ owner, repo, number: initialTargetPr.prNumber });
      onClearInitialTarget?.();
    }
  }, [initialTargetPr]);

  const loadSelectedPrDetail = async (ref: { owner: string; repo: string; number: number }) => {
    setLoadingDetail(true);
    setDetailError(null);
    setAiAnalysis(null);
    try {
      const [detail, files, reviews, reviewComments, issueComments] = await Promise.all([
        fetchPullRequestDetail(ref.owner, ref.repo, ref.number, currentUser?.login),
        fetchPullRequestFiles(ref.owner, ref.repo, ref.number),
        fetchPullRequestReviews(ref.owner, ref.repo, ref.number),
        fetchPullRequestReviewComments(ref.owner, ref.repo, ref.number),
        fetchPullRequestIssueComments(ref.owner, ref.repo, ref.number)
      ]);
      setPrDetail(detail);
      setPrFiles(files);
      setPrReviews(reviews);
      setPrInlineComments(reviewComments);
      setPrIssueComments(issueComments);
      setMergeTitle(`${detail.title} (#${detail.number})`);
      setMergeMethod(
        detail.allowSquashMerge ? 'squash' : detail.allowMergeCommit ? 'merge' : 'rebase'
      );

      // Enrich list item with myReviewState
      if (currentUser) {
        const myLatestReview = [...reviews]
          .reverse()
          .find(r => r.userLogin.toLowerCase() === currentUser.login.toLowerCase());
        if (myLatestReview) {
          setPrs(prev =>
            prev.map(p =>
              p.repoFullName === detail.repoFullName && p.number === detail.number
                ? { ...p, myReviewState: myLatestReview.state }
                : p
            )
          );
        }
      }

      const [checks, protection] = await Promise.all([
        fetchPullRequestChecks(ref.owner, ref.repo, detail.headSha),
        fetchBranchProtection(ref.owner, ref.repo, detail.baseRef)
      ]);
      setPrChecks(checks);
      setBranchProtection(protection);
    } catch (err: any) {
      setDetailError(err?.message || 'Unable to load pull request details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (selectedPrRef) {
      loadSelectedPrDetail(selectedPrRef);
    }
  }, [selectedPrRef?.owner, selectedPrRef?.repo, selectedPrRef?.number]);

  const filteredPrs = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const list = prs.filter(pr => {
      if (repoFilter !== 'all' && pr.repoFullName !== repoFilter) return false;
      if (
        q &&
        !pr.title.toLowerCase().includes(q) &&
        !pr.repoFullName.toLowerCase().includes(q) &&
        !pr.author.login.toLowerCase().includes(q) &&
        !String(pr.number).includes(q)
      ) {
        return false;
      }

      switch (filterTab) {
        case 'requested_from_me':
          return pr.state === 'open' && Boolean(pr.reviewRequestedFromMe);
        case 'awaiting_my_review':
          return (
            pr.state === 'open' &&
            (Boolean(pr.reviewRequestedFromMe) ||
              (currentUser &&
                pr.author.login.toLowerCase() !== currentUser.login.toLowerCase() &&
                pr.myReviewState !== 'APPROVED'))
          );
        case 'approved_by_me':
          return pr.myReviewState === 'APPROVED';
        case 'changes_requested':
          return pr.myReviewState === 'CHANGES_REQUESTED';
        case 'merged':
          return pr.merged;
        case 'closed':
          return pr.state === 'closed' && !pr.merged;
        case 'recently_updated':
          return true;
        case 'open':
        default:
          return pr.state === 'open';
      }
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortBy === 'comments') {
        return b.commentsCount - a.commentsCount;
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [prs, filterTab, searchQuery, repoFilter, sortBy, currentUser]);

  const uniqueRepoNames = useMemo(
    () => Array.from(new Set(prs.map(p => p.repoFullName))).sort(),
    [prs]
  );

  // Latest review per reviewer
  const latestReviewByUser = useMemo(() => {
    const map = new Map<string, GitHubPRReview>();
    for (const r of prReviews) {
      if (r.state === 'COMMENTED' && map.has(r.userLogin)) continue;
      map.set(r.userLogin, r);
    }
    return Array.from(map.values());
  }, [prReviews]);

  const myDismissableReviews = useMemo(
    () =>
      prReviews.filter(
        r =>
          currentUser &&
          r.userLogin.toLowerCase() === currentUser.login.toLowerCase() &&
          (r.state === 'APPROVED' || r.state === 'CHANGES_REQUESTED')
      ),
    [prReviews, currentUser]
  );

  const handleRunAiAnalysis = async () => {
    if (!prDetail) return;
    setRunningAi(true);
    try {
      const res = await summarizePullRequestWithAi(prDetail, prFiles);
      setAiAnalysis(res);
    } finally {
      setRunningAi(false);
    }
  };

  const handlePostGeneralComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prDetail || !generalComment.trim()) return;
    setPostingComment(true);
    try {
      const created = await addPullRequestGeneralComment(
        prDetail.owner,
        prDetail.repo,
        prDetail.number,
        generalComment.trim()
      );
      setPrIssueComments(prev => [...prev, created]);
      setGeneralComment('');
      showToast(true, 'General review comment posted to GitHub.');
    } catch (err: any) {
      showToast(false, err?.message || 'Failed posting comment.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleConfirmReviewSubmit = async () => {
    if (!prDetail || !reviewModal) return;
    if (reviewModal === 'REQUEST_CHANGES' && !reviewBody.trim()) {
      showToast(false, 'Please explain the requested changes before submitting.');
      return;
    }
    setSubmittingReview(true);
    try {
      const submitted = await submitPullRequestReview(
        prDetail.owner,
        prDetail.repo,
        prDetail.number,
        reviewModal,
        reviewBody
      );
      setPrReviews(prev => [...prev, submitted]);
      setPrs(prev =>
        prev.map(p =>
          p.repoFullName === prDetail.repoFullName && p.number === prDetail.number
            ? {
                ...p,
                myReviewState: submitted.state,
                reviewRequestedFromMe: false
              }
            : p
        )
      );
      onReviewSubmitted?.(prDetail.repoFullName, prDetail.number, reviewModal);
      showToast(
        true,
        reviewModal === 'APPROVE'
          ? `Approved PR #${prDetail.number}.`
          : reviewModal === 'REQUEST_CHANGES'
            ? `Requested changes on PR #${prDetail.number}.`
            : `Submitted review comment on PR #${prDetail.number}.`
      );
      setReviewModal(null);
      setReviewBody('');
    } catch (err: any) {
      showToast(false, err?.message || 'Failed submitting review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleConfirmDismiss = async () => {
    if (!prDetail || !dismissTarget) return;
    setSubmittingDismiss(true);
    try {
      await dismissPullRequestReview(
        prDetail.owner,
        prDetail.repo,
        prDetail.number,
        dismissTarget.id,
        dismissReason
      );
      await loadSelectedPrDetail({ owner: prDetail.owner, repo: prDetail.repo, number: prDetail.number });
      showToast(true, 'Previous review dismissed.');
      setDismissTarget(null);
      setDismissReason('');
    } catch (err: any) {
      showToast(false, err?.message || 'GitHub rejected review dismissal (check repository permissions).');
    } finally {
      setSubmittingDismiss(false);
    }
  };

  const handleConfirmMerge = async () => {
    if (!prDetail) return;
    setSubmittingMerge(true);
    try {
      const res = await mergePullRequest(
        prDetail.owner,
        prDetail.repo,
        prDetail.number,
        mergeMethod,
        mergeTitle,
        mergeMessage
      );
      if (res.merged) {
        showToast(true, `Pull Request #${prDetail.number} merged via ${mergeMethod}!`);
        setMergeModalOpen(false);
        await loadSelectedPrDetail({ owner: prDetail.owner, repo: prDetail.repo, number: prDetail.number });
        await loadPullRequests();
      } else {
        showToast(false, res.message || 'Merge did not complete.');
      }
    } catch (err: any) {
      showToast(false, err?.message || 'Merge blocked by branch protection, conflicts, or permissions.');
    } finally {
      setSubmittingMerge(false);
    }
  };

  const requestedCount = prs.filter(p => p.state === 'open' && p.reviewRequestedFromMe).length;
  const openCount = prs.filter(p => p.state === 'open').length;

  return (
    <div className="space-y-4">
      {actionToast && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            actionToast.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{actionToast.text}</span>
          <button type="button" onClick={() => setActionToast(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter Pills + Search/Sort Bar */}
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'requested_from_me', label: `Requested From Me (${requestedCount})` },
                { id: 'awaiting_my_review', label: 'Awaiting My Review' },
                { id: 'open', label: `All Open (${openCount})` },
                { id: 'approved_by_me', label: 'Approved by Me' },
                { id: 'changes_requested', label: 'Changes Requested' },
                { id: 'merged', label: 'Merged' },
                { id: 'closed', label: 'Closed' },
                { id: 'recently_updated', label: 'Recently Updated' }
              ] as Array<{ id: PrFilterTab; label: string }>
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  filterTab === tab.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={loadingList}
            onClick={loadPullRequests}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span>Refresh PRs</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
          <div className="relative sm:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search PR title, #number, repo, or author..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
            />
          </div>
          <select
            value={repoFilter}
            onChange={e => setRepoFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="all">All Repositories ({uniqueRepoNames.length})</option>
            {uniqueRepoNames.map(r => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="updated">Sort: Recently Updated</option>
            <option value="oldest">Sort: Longest Pending</option>
            <option value="comments">Sort: Most Discussed</option>
          </select>
        </div>
      </div>

      {listError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {listError}
        </div>
      )}

      {/* Split Layout: Left PR Queue, Right Full Review Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* PR List */}
        <div className="lg:col-span-4 space-y-2 max-h-[75vh] overflow-y-auto pr-1">
          {loadingList && prs.length === 0 ? (
            <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>Loading pull requests across your repositories...</span>
            </div>
          ) : filteredPrs.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-400 space-y-1">
              <GitPullRequest className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
              <div className="font-semibold text-slate-600 dark:text-slate-300">No pull requests match this filter</div>
              <p>Try switching review filters or connecting additional repositories.</p>
            </div>
          ) : (
            filteredPrs.map(pr => {
              const isSelected =
                selectedPrRef?.owner === pr.owner &&
                selectedPrRef?.repo === pr.repo &&
                selectedPrRef?.number === pr.number;
              return (
                <div
                  key={`${pr.repoFullName}#${pr.number}`}
                  onClick={() => setSelectedPrRef({ owner: pr.owner, repo: pr.repo, number: pr.number })}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all space-y-2 text-xs ${
                    isSelected
                      ? 'bg-blue-50/80 dark:bg-blue-950/40 border-blue-400 dark:border-blue-600 shadow-sm'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {pr.merged ? (
                        <GitMerge className="w-4 h-4 text-purple-600 shrink-0" />
                      ) : pr.state === 'closed' ? (
                        <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      ) : (
                        <GitPullRequest className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      <span className="font-mono text-[11px] text-slate-500 truncate">
                        {pr.repoFullName} #{pr.number}
                      </span>
                    </div>
                    {pr.reviewRequestedFromMe && pr.state === 'open' && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-bold shrink-0">
                        Review Requested
                      </span>
                    )}
                  </div>

                  <div className="font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {pr.title}
                  </div>

                  {pr.headRef && pr.baseRef && (
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500 truncate">
                      <GitBranch className="w-3 h-3 shrink-0" />
                      <span className="truncate">{pr.headRef}</span>
                      <span>→</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{pr.baseRef}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {pr.author.avatarUrl && (
                        <img src={pr.author.avatarUrl} alt={pr.author.login} className="w-4 h-4 rounded-full" />
                      )}
                      <span className="truncate">@{pr.author.login}</span>
                    </div>
                    <span className="flex items-center gap-1 text-[10px] shrink-0">
                      <Clock className="w-3 h-3" /> {formatAge(pr.updatedAt)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Full PR Review Studio */}
        <div className="lg:col-span-8">
          {!selectedPrRef ? (
            <div className="p-12 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-2">
              <GitPullRequest className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-700" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                Select a Pull Request to Inspect &amp; Review
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Inspect syntax-highlighted unified/split code diffs, add inline comments, run AI risk analysis, verify CI checks &amp; branch protection, and explicitly Approve, Request Changes, or Merge.
              </p>
            </div>
          ) : loadingDetail ? (
            <div className="p-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center flex flex-col items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <span>Fetching PR details, diffs, CI checks, and review threads...</span>
            </div>
          ) : detailError || !prDetail ? (
            <div className="p-6 rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
              {detailError || 'Could not load PR details.'}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
              {/* PR Header */}
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50/60 dark:bg-slate-950/40">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          prDetail.merged
                            ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                            : prDetail.state === 'closed'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              : prDetail.draft
                                ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}
                      >
                        {prDetail.merged ? 'Merged' : prDetail.draft ? 'Draft' : prDetail.state}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        {prDetail.repoFullName} #{prDetail.number}
                      </span>
                      <span className="font-mono text-xs">
                        <span className="text-emerald-600 font-bold">+{prDetail.additions}</span>{' '}
                        <span className="text-rose-600 font-bold">-{prDetail.deletions}</span>{' '}
                        <span className="text-slate-400">({prDetail.changedFiles} files)</span>
                      </span>
                    </div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                      {prDetail.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>by <strong>@{prDetail.author.login}</strong></span>
                      <span>•</span>
                      <span className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                        {prDetail.headRef} → {prDetail.baseRef}
                      </span>
                      <span>• Updated {formatAge(prDetail.updatedAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={runningAi}
                      onClick={handleRunAiAnalysis}
                      className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm disabled:opacity-60"
                    >
                      {runningAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>AI PR Summary &amp; Risks</span>
                    </button>
                    <a
                      href={prDetail.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> GitHub
                    </a>
                  </div>
                </div>

                {/* CI Status, Conflicts & Explicit Review Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {/* CI Checks Pill */}
                    {prChecks && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                          prChecks.overall === 'success'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : prChecks.overall === 'failure'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              : prChecks.overall === 'pending'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {prChecks.overall === 'success' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : prChecks.overall === 'failure' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        CI: {prChecks.passed} passed / {prChecks.failed} failed / {prChecks.pending} pending
                      </span>
                    )}

                    {/* Merge Conflicts / Branch Protection Indicator */}
                    {prDetail.state === 'open' && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                          prDetail.mergeableState === 'dirty'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                            : prDetail.mergeableState === 'blocked'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        }`}
                      >
                        {prDetail.mergeableState === 'dirty' ? (
                          <>
                            <AlertTriangle className="w-3 h-3" /> Merge Conflicts
                          </>
                        ) : prDetail.mergeableState === 'blocked' ? (
                          <>
                            <ShieldAlert className="w-3 h-3" /> Branch Protection / Review Required
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3 h-3" /> Mergeable ({prDetail.mergeableState})
                          </>
                        )}
                      </span>
                    )}
                  </div>

                  {/* Explicit Human Review & Merge Buttons (Each opens an explicit confirmation modal) */}
                  {prDetail.state === 'open' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewBody('');
                          setReviewModal('APPROVE');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 shadow-sm"
                      >
                        <Check className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewBody('');
                          setReviewModal('REQUEST_CHANGES');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1 shadow-sm"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" /> Request Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewBody('');
                          setReviewModal('COMMENT');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Review Comment
                      </button>
                      <button
                        type="button"
                        disabled={prDetail.draft || prDetail.mergeableState === 'dirty'}
                        onClick={() => setMergeModalOpen(true)}
                        className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 shadow-sm"
                        title={
                          prDetail.mergeableState === 'dirty'
                            ? 'Resolve merge conflicts before merging'
                            : 'Open Merge Confirmation Dialog'
                        }
                      >
                        <GitMerge className="w-3.5 h-3.5" /> Merge PR
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Detail Sub-tabs */}
              <div className="px-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-4 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setDetailTab('overview')}
                  className={`py-2.5 border-b-2 transition-colors ${
                    detailTab === 'overview'
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Overview &amp; Conversation ({prIssueComments.length + prReviews.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('diff')}
                  className={`py-2.5 border-b-2 transition-colors flex items-center gap-1 ${
                    detailTab === 'diff'
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <FileDiff className="w-3.5 h-3.5" />
                  <span>Files &amp; Code Diff ({prFiles.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('checks')}
                  className={`py-2.5 border-b-2 transition-colors ${
                    detailTab === 'checks'
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  CI Checks &amp; Protection ({prChecks?.checks.length || 0})
                </button>
              </div>

              {/* Tab Content */}
              <div className="p-5 space-y-5">
                {/* AI Analysis Panel (Shown whenever run) */}
                {aiAnalysis && (
                  <div className="p-4 rounded-xl border border-violet-200 dark:border-violet-800 bg-violet-50/50 dark:bg-violet-950/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold text-violet-900 dark:text-violet-200">
                        <Bot className="w-4 h-4 text-violet-600" />
                        <span>AI Pull Request Summary &amp; Risk Analysis</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAiAnalysis(null)}
                        className="text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-violet-200/70 dark:border-violet-900/60">
                      <MarkdownRenderer content={aiAnalysis.rawMarkdown} />
                    </div>
                  </div>
                )}

                {detailTab === 'overview' && (
                  <div className="space-y-5">
                    {/* PR Description */}
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Pull Request Description
                      </h3>
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800">
                        {prDetail.body.trim() ? (
                          <MarkdownRenderer content={prDetail.body} />
                        ) : (
                          <p className="text-xs text-slate-400 italic">No description provided.</p>
                        )}
                      </div>
                    </div>

                    {/* Reviewers & Approval Status */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                          <span>Review Status &amp; History ({latestReviewByUser.length})</span>
                        </div>
                        {latestReviewByUser.length === 0 ? (
                          <p className="text-[11px] text-slate-400">No reviews submitted yet.</p>
                        ) : (
                          latestReviewByUser.map(rev => (
                            <div key={rev.id} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {rev.userAvatar && <img src={rev.userAvatar} alt={rev.userLogin} className="w-4 h-4 rounded-full" />}
                                <span className="font-semibold truncate">@{rev.userLogin}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    rev.state === 'APPROVED'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                      : rev.state === 'CHANGES_REQUESTED'
                                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {rev.state}
                                </span>
                                {myDismissableReviews.some(m => m.id === rev.id) && prDetail.state === 'open' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDismissTarget(rev);
                                      setDismissReason('');
                                    }}
                                    className="text-[10px] text-rose-600 hover:underline font-semibold"
                                  >
                                    Dismiss
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          Outstanding Requested Reviewers ({prDetail.requestedReviewers.length})
                        </div>
                        {prDetail.requestedReviewers.length === 0 ? (
                          <p className="text-[11px] text-slate-400">No pending review requests.</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {prDetail.requestedReviewers.map(r => (
                              <span
                                key={r.login}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                              >
                                {r.avatarUrl && <img src={r.avatarUrl} alt={r.login} className="w-3.5 h-3.5 rounded-full" />}
                                @{r.login}
                              </span>
                            ))}
                          </div>
                        )}
                        {prInlineComments.length > 0 && (
                          <div className="pt-2 text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                            {prInlineComments.length} inline code review comment(s) — open{' '}
                            <button
                              type="button"
                              onClick={() => setDetailTab('diff')}
                              className="underline font-bold"
                            >
                              Files &amp; Code Diff
                            </button>{' '}
                            to reply.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* General Conversation Comments */}
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Conversation ({prIssueComments.length})
                      </h3>
                      {prIssueComments.map(c => (
                        <div
                          key={c.id}
                          className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                              {c.userAvatar && <img src={c.userAvatar} alt={c.userLogin} className="w-4 h-4 rounded-full" />}
                              <span>@{c.userLogin}</span>
                            </div>
                            <span>{formatAge(c.createdAt)}</span>
                          </div>
                          <MarkdownRenderer content={c.body} />
                        </div>
                      ))}

                      <form onSubmit={handlePostGeneralComment} className="space-y-2">
                        <textarea
                          rows={3}
                          value={generalComment}
                          onChange={e => setGeneralComment(e.target.value)}
                          placeholder="Leave a general review comment on this pull request..."
                          className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:border-blue-500"
                        />
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={postingComment || !generalComment.trim()}
                            className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                          >
                            {postingComment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                            <span>Post Comment</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}

                {detailTab === 'diff' && (
                  <CodeDiffViewer
                    files={prFiles}
                    reviewComments={prInlineComments}
                    canComment={prDetail.state === 'open'}
                    onAddInlineComment={async ({ path, line, side, body }) => {
                      const added = await addPullRequestInlineComment(
                        prDetail.owner,
                        prDetail.repo,
                        prDetail.number,
                        prDetail.headSha,
                        path,
                        line,
                        side,
                        body
                      );
                      setPrInlineComments(prev => [...prev, added]);
                      showToast(true, `Inline comment posted on ${path}:${line}`);
                    }}
                    onReplyComment={async (commentId, body) => {
                      const reply = await replyToPullRequestReviewComment(
                        prDetail.owner,
                        prDetail.repo,
                        prDetail.number,
                        commentId,
                        body
                      );
                      setPrInlineComments(prev => [...prev, reply]);
                      showToast(true, 'Reply posted to review thread.');
                    }}
                  />
                )}

                {detailTab === 'checks' && (
                  <div className="space-y-4 text-xs">
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                      <h4 className="font-bold text-slate-900 dark:text-white">
                        CI / Status Checks ({prChecks?.checks.length || 0})
                      </h4>
                      {!prChecks || prChecks.checks.length === 0 ? (
                        <p className="text-slate-400">No CI checks reported for commit {prDetail.headSha.slice(0, 7)}.</p>
                      ) : (
                        prChecks.checks.map(chk => (
                          <div
                            key={chk.id}
                            className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800 last:border-0"
                          >
                            <div className="flex items-center gap-2">
                              {chk.conclusion === 'success' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              ) : chk.status !== 'completed' ? (
                                <Clock className="w-4 h-4 text-amber-500" />
                              ) : (
                                <XCircle className="w-4 h-4 text-rose-600" />
                              )}
                              <span className="font-semibold text-slate-800 dark:text-slate-200">{chk.name}</span>
                              <span className="text-[11px] text-slate-400 font-mono">
                                ({chk.conclusion || chk.status})
                              </span>
                            </div>
                            {chk.detailsUrl && (
                              <a
                                href={chk.detailsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 hover:underline flex items-center gap-1"
                              >
                                Details <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                      <h4 className="font-bold text-slate-900 dark:text-white">
                        Branch Protection &amp; Merge Restrictions ({prDetail.baseRef})
                      </h4>
                      {branchProtection ? (
                        <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
                          <li>Required approving reviews: <strong>{branchProtection.requiredApprovingReviews}</strong></li>
                          <li>Dismiss stale approvals on new commits: <strong>{branchProtection.dismissStaleReviews ? 'Yes' : 'No'}</strong></li>
                          <li>Enforce rules for admins: <strong>{branchProtection.enforceAdmins ? 'Yes' : 'No'}</strong></li>
                          {branchProtection.requiredStatusChecks.length > 0 && (
                            <li>Required status checks: {branchProtection.requiredStatusChecks.join(', ')}</li>
                          )}
                        </ul>
                      ) : (
                        <p className="text-slate-500">
                          Branch protection details unavailable (either unprotected or token lacks admin read permission). Current GitHub mergeable state: <strong className="font-mono">{prDetail.mergeableState}</strong>.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal: Approve / Request Changes / Comment Review */}
      {reviewModal && prDetail && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Confirm GitHub Review:{' '}
                {reviewModal === 'APPROVE'
                  ? 'Approve PR'
                  : reviewModal === 'REQUEST_CHANGES'
                    ? 'Request Changes'
                    : 'Submit Review Comment'}
              </h3>
              <button type="button" onClick={() => setReviewModal(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-slate-600 dark:text-slate-300">
              You are submitting a live GitHub review on <strong>{prDetail.repoFullName} #{prDetail.number}</strong> ({prDetail.title}).
            </p>

            <textarea
              rows={4}
              value={reviewBody}
              onChange={e => setReviewBody(e.target.value)}
              placeholder={
                reviewModal === 'REQUEST_CHANGES'
                  ? 'Required: clearly describe what changes are needed...'
                  : 'Optional: summarize your review notes...'
              }
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none"
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="px-3 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingReview}
                onClick={handleConfirmReviewSubmit}
                className={`px-4 py-1.5 rounded-lg text-white font-semibold flex items-center gap-1.5 disabled:opacity-50 ${
                  reviewModal === 'APPROVE'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : reviewModal === 'REQUEST_CHANGES'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {submittingReview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm &amp; Submit Review</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal: Dismiss Previous Review */}
      {dismissTarget && prDetail && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Dismiss Previous Review ({dismissTarget.state})
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              Confirm dismissing your previous review on <strong>{prDetail.repoFullName} #{prDetail.number}</strong>.
            </p>
            <input
              type="text"
              value={dismissReason}
              onChange={e => setDismissReason(e.target.value)}
              placeholder="Reason for dismissing review..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDismissTarget(null)} className="px-3 py-1.5 rounded-lg text-slate-500">
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingDismiss}
                onClick={handleConfirmDismiss}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                {submittingDismiss ? 'Dismissing...' : 'Confirm Dismiss'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal: Merge Pull Request */}
      {mergeModalOpen && prDetail && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <GitMerge className="w-4 h-4 text-purple-600" />
                Confirm Pull Request Merge
              </h3>
              <button type="button" onClick={() => setMergeModalOpen(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[11px]">
              Merging <strong>{prDetail.headRef}</strong> into <strong>{prDetail.baseRef}</strong> on <strong>{prDetail.repoFullName}</strong> cannot be automatically undone. Verify CI checks and approvals first.
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-300">Merge Strategy</label>
              <select
                value={mergeMethod}
                onChange={e => setMergeMethod(e.target.value as 'merge' | 'squash' | 'rebase')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {prDetail.allowSquashMerge !== false && <option value="squash">Squash and merge</option>}
                {prDetail.allowMergeCommit !== false && <option value="merge">Create a merge commit</option>}
                {prDetail.allowRebaseMerge !== false && <option value="rebase">Rebase and merge</option>}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-300">Commit Title</label>
              <input
                type="text"
                value={mergeTitle}
                onChange={e => setMergeTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-300">Optional Commit Description</label>
              <textarea
                rows={2}
                value={mergeMessage}
                onChange={e => setMergeMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setMergeModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingMerge}
                onClick={handleConfirmMerge}
                className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {submittingMerge && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm Merge</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
