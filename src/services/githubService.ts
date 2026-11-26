/**
 * GitHub API Integration Service
 * Supports authenticated access via GitHub Personal Access Token (PAT)
 * and unauthenticated public repo access (up to 60 req/hr).
 */

export interface GitHubCommitData {
  hash: string;
  shortHash: string;
  author: string;
  authorAvatar: string;
  message: string;
  date: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  isOwnCommit: boolean;
  seen: boolean;
  aiSummary?: string;
  url?: string;
}

export function getGitHubToken(): string {
  try {
    return localStorage.getItem('nook_github_token') || '';
  } catch {
    return '';
  }
}

export function setGitHubToken(token: string): void {
  try {
    if (token.trim()) {
      localStorage.setItem('nook_github_token', token.trim());
    } else {
      localStorage.removeItem('nook_github_token');
    }
  } catch (e) {
    console.warn('Failed to save GitHub token:', e);
  }
}

/**
 * Fetch real user repositories using GitHub API
 */
export async function fetchUserRepos(token?: string): Promise<Array<{ id: number; name: string; full_name: string; owner: string; description: string; default_branch: string }>> {
  const activeToken = token || getGitHubToken();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json'
  };
  if (activeToken) {
    headers['Authorization'] = `token ${activeToken.trim()}`;
  }

  const endpoint = activeToken
    ? 'https://api.github.com/user/repos?sort=updated&per_page=30'
    : 'https://api.github.com/repositories?per_page=10';

  const resp = await fetch(endpoint, { headers });
  if (!resp.ok) {
    throw new Error(`GitHub API Error: ${resp.status} ${resp.statusText}`);
  }

  const data = await resp.json();
  return (data || []).map((repo: any) => ({
    id: repo.id,
    name: repo.name,
    full_name: repo.full_name,
    owner: repo.owner?.login || '',
    description: repo.description || 'Coursework project',
    default_branch: repo.default_branch || 'main'
  }));
}

/**
 * Fetch real commits for a repository
 */
export async function fetchRepoCommits(owner: string, repo: string, branch: string = 'main', token?: string): Promise<GitHubCommitData[]> {
  const activeToken = token || getGitHubToken();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json'
  };
  if (activeToken) {
    headers['Authorization'] = `token ${activeToken.trim()}`;
  }

  // Handle cases where user pastes full github.com/owner/repo URL
  let cleanOwner = owner.trim();
  let cleanRepo = repo.trim();

  if (cleanOwner.includes('github.com/')) {
    const parts = cleanOwner.replace(/^https?:\/\/github\.com\//, '').split('/');
    if (parts.length >= 2) {
      cleanOwner = parts[0];
      cleanRepo = parts[1].replace(/\.git$/, '');
    }
  }

  cleanRepo = cleanRepo.replace(/\.git$/, '').replace(/^\//, '');
  const cleanBranch = branch.trim() || 'main';

  const endpoint = `https://api.github.com/repos/${cleanOwner}/${cleanRepo}/commits?sha=${encodeURIComponent(cleanBranch)}&per_page=15`;

  try {
    const resp = await fetch(endpoint, { headers });
    if (!resp.ok) {
      if (resp.status === 403) {
        throw new Error('GitHub API rate limit exceeded. Please save a GitHub Personal Access Token in Settings above to increase your limit to 5,000 req/hr.');
      }
      if (resp.status === 404) {
        // Fallback without sha query param (in case branch is master, develop, or default)
        const fallbackEndpoint = `https://api.github.com/repos/${cleanOwner}/${cleanRepo}/commits?per_page=15`;
        const fallbackResp = await fetch(fallbackEndpoint, { headers });
        if (fallbackResp.ok) {
          const fallbackData = await fallbackResp.json();
          return formatCommits(fallbackData);
        }
        throw new Error(`Repository "${cleanOwner}/${cleanRepo}" was not found or is private. If private, please provide a GitHub Personal Access Token.`);
      }
      throw new Error(`GitHub API error (${resp.status}): ${resp.statusText}`);
    }

    const data = await resp.json();
    return formatCommits(data);
  } catch (err: any) {
    console.warn(`Error fetching commits for ${cleanOwner}/${cleanRepo}:`, err);
    throw err;
  }
}

function formatCommits(data: any[]): GitHubCommitData[] {
  if (!Array.isArray(data)) return [];

  return data.map((item: any) => {
    const hash = item.sha || `commit_${Date.now()}`;
    const shortHash = hash.slice(0, 7);
    const msg = item.commit?.message?.split('\n')[0] || 'Code update';
    const authorName = item.commit?.author?.name || item.author?.login || 'Developer';
    const avatar = item.author?.avatar_url || '';
    const date = item.commit?.author?.date || new Date().toISOString();
    const url = item.html_url || '';

    // Smart AI Commit Summary generator based on commit keywords
    let aiSummary = `Commit ${shortHash}: ${msg}`;
    const lower = msg.toLowerCase();
    if (lower.startsWith('feat') || lower.includes('add') || lower.includes('implement')) {
      aiSummary = `✨ Feature Implementation: Implemented new module functionality and updated coursework codebase.`;
    } else if (lower.startsWith('fix') || lower.includes('bug') || lower.includes('resolve')) {
      aiSummary = `🐛 Bug Fix: Resolved issue in problem logic, edge cases, and runtime stability.`;
    } else if (lower.startsWith('refactor') || lower.includes('clean')) {
      aiSummary = `♻️ Code Architecture: Refactored internal functions to enhance maintainability and algorithm clarity.`;
    } else if (lower.startsWith('test') || lower.includes('unit')) {
      aiSummary = `🧪 Testing & QA: Added unit test cases and verification suites for coursework requirements.`;
    } else if (lower.startsWith('docs') || lower.includes('readme')) {
      aiSummary = `📝 Documentation: Updated project specifications, installation instructions, or API notes.`;
    }

    return {
      hash,
      shortHash,
      author: authorName,
      authorAvatar: avatar,
      message: msg,
      date,
      additions: Number(item.stats?.additions) || 0,
      deletions: Number(item.stats?.deletions) || 0,
      changedFiles: Array.isArray(item.files) ? item.files.length : 0,
      isOwnCommit: true,
      seen: false,
      aiSummary,
      url
    };
  });
}

export interface RepoTreeFile {
  path: string;
  size: number;
}

export interface RepoReadFile {
  repoLabel: string;
  owner: string;
  repo: string;
  branch: string;
  path: string;
  content: string;
}

const IGNORED_PATH_REGEX =
  /(^|\/)(node_modules|\.git|dist|build|\.next|\.nuxt|out|coverage|__pycache__|\.venv|venv|\.idea|\.vscode)(\/|$)|\.(png|jpe?g|gif|webp|svg|ico|bmp|pdf|zip|tar|gz|7z|rar|woff2?|ttf|eot|otf|mp4|mp3|wav|mov|exe|dll|so|dylib|class|pyc|lock)$/i;

const treeCache = new Map<string, { fetchedAt: number; branch: string; files: RepoTreeFile[]; truncated: boolean }>();
const fileCache = new Map<string, { fetchedAt: number; content: string }>();
const CACHE_TTL_MS = 3 * 60 * 1000;

export function parseGitHubOwnerRepo(ownerInput: string, repoInput: string): { owner: string; repo: string } {
  let cleanOwner = (ownerInput || '').trim();
  let cleanRepo = (repoInput || '').trim();

  const urlSource = cleanOwner.includes('github.com/')
    ? cleanOwner
    : cleanRepo.includes('github.com/')
      ? cleanRepo
      : '';

  if (urlSource) {
    const cleaned = urlSource.replace(/^https?:\/\/(www\.)?github\.com\//i, '').split(/[?#]/)[0];
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length >= 2) {
      cleanOwner = parts[0];
      cleanRepo = parts[1];
    }
  } else if (!cleanOwner && cleanRepo.includes('/')) {
    const parts = cleanRepo.split('/').filter(Boolean);
    if (parts.length >= 2) {
      cleanOwner = parts[0];
      cleanRepo = parts[1];
    }
  }

  return {
    owner: cleanOwner.replace(/^\/+|\/+$/g, ''),
    repo: cleanRepo.replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '')
  };
}

function buildGitHubHeaders(token?: string): Record<string, string> {
  const activeToken = (token ?? getGitHubToken()).trim();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json'
  };
  if (activeToken) {
    headers['Authorization'] = `token ${activeToken}`;
  }
  return headers;
}

function decodeBase64Utf8(b64: string): string {
  const clean = (b64 || '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

/**
 * Fetches the readable file tree of a GitHub repository (filtering binaries/node_modules)
 */
export async function fetchRepoTree(
  ownerInput: string,
  repoInput: string,
  branch: string = 'main',
  token?: string
): Promise<{ branch: string; files: RepoTreeFile[]; truncated: boolean }> {
  const { owner, repo } = parseGitHubOwnerRepo(ownerInput, repoInput);
  if (!owner || !repo) {
    throw new Error('Invalid GitHub repository owner or name.');
  }

  let targetBranch = (branch || 'main').trim();
  const cacheKey = `${owner}/${repo}@${targetBranch}`;
  const cached = treeCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { branch: cached.branch, files: cached.files, truncated: cached.truncated };
  }

  const headers = buildGitHubHeaders(token);
  let resp = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`,
    { headers }
  );

  // If specified branch wasn't found, resolve repo default_branch automatically
  if (resp.status === 404) {
    const repoMetaResp = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      { headers }
    );
    if (repoMetaResp.ok) {
      const meta = await repoMetaResp.json();
      if (meta?.default_branch && meta.default_branch !== targetBranch) {
        targetBranch = meta.default_branch;
        resp = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`,
          { headers }
        );
      }
    }
  }

  if (!resp.ok) {
    if (resp.status === 403) {
      throw new Error('GitHub API rate limit reached. Add a GitHub Personal Access Token in Integrations Settings for 5,000 req/hr & private repo access.');
    }
    if (resp.status === 404) {
      throw new Error(`Repository "${owner}/${repo}" was not found or is private. Add a GitHub PAT in Integrations if private.`);
    }
    throw new Error(`GitHub API error (${resp.status}): ${resp.statusText}`);
  }

  const data = await resp.json();
  const files: RepoTreeFile[] = Array.isArray(data?.tree)
    ? data.tree
        .filter((item: any) => item.type === 'blob' && item.path && !IGNORED_PATH_REGEX.test(item.path))
        .map((item: any) => ({
          path: String(item.path),
          size: Number(item.size) || 0
        }))
    : [];

  const result = {
    branch: targetBranch,
    files,
    truncated: Boolean(data?.truncated)
  };
  treeCache.set(cacheKey, { fetchedAt: Date.now(), ...result });
  return result;
}

/**
 * Reads the decoded text content of a single file in a GitHub repository
 */
export async function fetchRepoFileContent(
  ownerInput: string,
  repoInput: string,
  filePath: string,
  branch: string = 'main',
  token?: string
): Promise<string> {
  const { owner, repo } = parseGitHubOwnerRepo(ownerInput, repoInput);
  const cleanPath = (filePath || '').replace(/^\/+/, '');
  if (!owner || !repo || !cleanPath) {
    throw new Error('Repository owner, name, and file path are required.');
  }

  const cacheKey = `${owner}/${repo}@${branch}:${cleanPath}`;
  const cached = fileCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.content;
  }

  const headers = buildGitHubHeaders(token);
  const encodedPath = cleanPath.split('/').map(seg => encodeURIComponent(seg)).join('/');
  const endpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;
  const resp = await fetch(endpoint, { headers });

  if (!resp.ok) {
    if (resp.status === 403) {
      throw new Error('GitHub API rate limit exceeded while reading file.');
    }
    throw new Error(`Could not read "${cleanPath}" (${resp.status}).`);
  }

  const data = await resp.json();
  let text = '';
  if (data?.encoding === 'base64' && typeof data?.content === 'string') {
    text = decodeBase64Utf8(data.content);
  } else if (typeof data?.download_url === 'string') {
    const rawResp = await fetch(data.download_url);
    if (rawResp.ok) text = await rawResp.text();
  }

  const MAX_CHARS = 20000;
  if (text.length > MAX_CHARS) {
    text = `${text.slice(0, MAX_CHARS)}\n\n... [Truncated at ${MAX_CHARS} characters for AI context]`;
  }

  fileCache.set(cacheKey, { fetchedAt: Date.now(), content: text });
  return text;
}

/**
 * Scores and selects the most relevant files from a repo for a user's question,
 * automatically fetching README, manifest/config, pinned files, and query-matched source files.
 */
export async function fetchRepoSnapshotForAi(
  repos: Array<{ id: string; owner: string; repo: string; branch: string; notes?: string; commits?: any[] }>,
  userQuery: string = '',
  pinnedPaths: string[] = []
): Promise<{
  contextText: string;
  filesRead: RepoReadFile[];
  treeByRepo: Record<string, { branch: string; files: RepoTreeFile[] }>;
  errors: string[];
}> {
  if (!repos || repos.length === 0) {
    return { contextText: '', filesRead: [], treeByRepo: {}, errors: [] };
  }

  const queryLower = userQuery.toLowerCase();
  const queryTokens = queryLower
    .replace(/[^a-z0-9_.-]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2 && !['the', 'and', 'for', 'this', 'that', 'with', 'how', 'does', 'what', 'can', 'you', 'explain', 'file', 'files', 'repo', 'project', 'code'].includes(t));

  const filesRead: RepoReadFile[] = [];
  const treeByRepo: Record<string, { branch: string; files: RepoTreeFile[] }> = {};
  const errors: string[] = [];
  const sections: string[] = [];

  for (const r of repos.slice(0, 3)) {
    const { owner, repo } = parseGitHubOwnerRepo(r.owner, r.repo);
    const repoLabel = `${owner}/${repo}`;
    let branch = r.branch || 'main';
    let treeFiles: RepoTreeFile[] = [];

    try {
      const treeRes = await fetchRepoTree(owner, repo, branch);
      branch = treeRes.branch;
      treeFiles = treeRes.files;
      treeByRepo[r.id] = { branch, files: treeFiles };
    } catch (err: any) {
      errors.push(`${repoLabel}: ${err?.message || 'Unable to fetch repo files'}`);
    }

    // Rank files to read automatically
    const scored = treeFiles
      .filter(f => f.size <= 250_000 && !/package-lock\.json|yarn\.lock|pnpm-lock\.yaml/i.test(f.path))
      .map(f => {
        const lp = f.path.toLowerCase();
        const base = lp.split('/').pop() || lp;
        let score = 0;

        if (pinnedPaths.includes(f.path)) score += 1000;
        if (/^readme(\.md|\.txt)?$/i.test(base)) score += 80;
        if (/^(package\.json|requirements\.txt|pyproject\.toml|cargo\.toml|go\.mod|pom\.xml|composer\.json)$/i.test(base)) {
          score += 65;
        }
        if (/^(src\/)?(app|main|index|server)\.(tsx?|jsx?|py|go|java|rs)$/i.test(lp)) {
          score += 40;
        }
        if (/schema\.sql$/i.test(base)) score += 25;

        for (const tok of queryTokens) {
          if (lp === tok || base === tok || base.replace(/\.[^/.]+$/, '') === tok) {
            score += 200;
          } else if (base.includes(tok)) {
            score += 90;
          } else if (lp.includes(tok)) {
            score += 45;
          }
        }
        return { path: f.path, score };
      })
      .sort((a, b) => b.score - a.score);

    const pickedPaths = Array.from(
      new Set([
        ...pinnedPaths.filter(p => treeFiles.some(tf => tf.path === p)),
        ...scored.slice(0, 6).map(s => s.path)
      ])
    ).slice(0, 8);

    const readResults = await Promise.all(
      pickedPaths.map(async path => {
        try {
          const content = await fetchRepoFileContent(owner, repo, path, branch);
          const item: RepoReadFile = { repoLabel, owner, repo, branch, path, content };
          filesRead.push(item);
          return item;
        } catch {
          return null;
        }
      })
    );

    const recentCommitsText =
      Array.isArray(r.commits) && r.commits.length > 0
        ? r.commits
            .slice(0, 6)
            .map(c => `- [${c.shortHash || ''}] ${c.message} (${c.author || 'dev'})`)
            .join('\n')
        : 'No cached commits fetched yet.';

    const treeListing =
      treeFiles.length > 0
        ? treeFiles
            .slice(0, 120)
            .map(f => f.path)
            .join('\n') + (treeFiles.length > 120 ? `\n... (+${treeFiles.length - 120} more files)` : '')
        : '(File tree unavailable — check if repo is public or GitHub PAT is configured)';

    const fileContentsSection = readResults
      .filter((x): x is RepoReadFile => x !== null)
      .map(
        f => `#### File: ${f.path} (${f.repoLabel}@${f.branch})\n\`\`\`\n${f.content.slice(0, 7500)}\n\`\`\``
      )
      .join('\n\n');

    sections.push(`### Repository: ${repoLabel} (branch: ${branch})
Notes: ${r.notes || 'Linked course project repository'}

Recent Commits:
${recentCommitsText}

Project File Tree (${treeFiles.length} readable files):
${treeListing}

Read File Contents (${readResults.filter(Boolean).length} file(s)):
${fileContentsSection || 'No file contents loaded.'}`);
  }

  return {
    contextText: sections.join('\n\n---\n\n'),
    filesRead,
    treeByRepo,
    errors
  };
}

/**
 * Fetches file-level diffs & patches for a specific commit SHA (used by Project Code Tutor)
 */
export async function fetchCommitDetail(
  ownerInput: string,
  repoInput: string,
  sha: string,
  token?: string
): Promise<{ message: string; author: string; filesChanged: Array<{ filename: string; status: string; additions: number; deletions: number; patch?: string }> }> {
  const { owner, repo } = parseGitHubOwnerRepo(ownerInput, repoInput);
  const headers = buildGitHubHeaders(token);
  const resp = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(sha)}`,
    { headers }
  );
  if (!resp.ok) {
    throw new Error(`Could not fetch commit ${sha.slice(0, 7)} (${resp.status})`);
  }
  const data = await resp.json();
  return {
    message: data?.commit?.message || '',
    author: data?.commit?.author?.name || data?.author?.login || 'Developer',
    filesChanged: Array.isArray(data?.files)
      ? data.files.slice(0, 12).map((f: any) => ({
          filename: String(f.filename || ''),
          status: String(f.status || 'modified'),
          additions: Number(f.additions) || 0,
          deletions: Number(f.deletions) || 0,
          patch: typeof f.patch === 'string' ? f.patch.slice(0, 2500) : undefined
        }))
      : []
  };
}


// ==============================================================================
// COMPREHENSIVE GITHUB INTEGRATION — OAUTH, REPOS, ORGS, TEAMS, PRS, REVIEWS,
// INLINE COMMENTS, CI CHECKS, COMPARE, ISSUES, MILESTONES & NOTIFICATIONS
// ==============================================================================

export interface GitHubUserProfile {
  login: string;
  name: string;
  avatarUrl: string;
  htmlUrl: string;
  bio?: string;
  publicRepos: number;
  privateRepos: number;
}

export interface GitHubOrgItem {
  id: number;
  login: string;
  avatarUrl: string;
  description: string;
}

export interface GitHubTeamItem {
  id: number;
  name: string;
  slug: string;
  orgLogin: string;
  description: string;
}

export interface GitHubRepoSummary {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  ownerAvatar: string;
  ownerType: 'User' | 'Organization';
  description: string;
  language: string;
  visibility: 'public' | 'private';
  stars: number;
  forks: number;
  openIssuesCount: number;
  defaultBranch: string;
  updatedAt: string;
  pushedAt: string;
  htmlUrl: string;
  archived: boolean;
  permissions?: {
    admin?: boolean;
    push?: boolean;
    pull?: boolean;
  };
}

export interface GitHubBranchItem {
  name: string;
  commitSha: string;
  protected: boolean;
}

export interface GitHubContributor {
  login: string;
  avatarUrl: string;
  htmlUrl: string;
  contributions: number;
}

export interface GitHubCompareResult {
  status: string;
  aheadBy: number;
  behindBy: number;
  totalCommits: number;
  htmlUrl: string;
  commits: GitHubCommitData[];
  files: GitHubPRFile[];
}

export interface GitHubPRUser {
  login: string;
  avatarUrl: string;
}

export interface GitHubPRSummary {
  id: number;
  number: number;
  repoFullName: string;
  owner: string;
  repo: string;
  title: string;
  body: string;
  state: 'open' | 'closed';
  draft: boolean;
  merged: boolean;
  mergedAt?: string;
  createdAt: string;
  updatedAt: string;
  htmlUrl: string;
  author: GitHubPRUser;
  headRef: string;
  baseRef: string;
  headSha?: string;
  requestedReviewers: GitHubPRUser[];
  labels: Array<{ name: string; color: string }>;
  commentsCount: number;
  reviewRequestedFromMe?: boolean;
  myReviewState?: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING' | null;
}

export interface GitHubPRDetail extends GitHubPRSummary {
  additions: number;
  deletions: number;
  changedFiles: number;
  commitsCount: number;
  mergeable: boolean | null;
  mergeableState: string; // 'clean' | 'dirty' | 'blocked' | 'unstable' | 'behind' | 'unknown'
  headSha: string;
  baseSha: string;
  allowMergeCommit?: boolean;
  allowSquashMerge?: boolean;
  allowRebaseMerge?: boolean;
}

export interface GitHubPRFile {
  sha?: string;
  filename: string;
  previousFilename?: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
  blobUrl?: string;
}

export interface GitHubPRReview {
  id: number;
  userLogin: string;
  userAvatar: string;
  state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING';
  body: string;
  submittedAt: string;
  htmlUrl: string;
}

export interface GitHubPRReviewComment {
  id: number;
  inReplyToId?: number;
  path: string;
  line: number | null;
  originalLine: number | null;
  side?: 'LEFT' | 'RIGHT';
  body: string;
  userLogin: string;
  userAvatar: string;
  createdAt: string;
  htmlUrl: string;
}

export interface GitHubIssueComment {
  id: number;
  body: string;
  userLogin: string;
  userAvatar: string;
  createdAt: string;
  htmlUrl: string;
}

export interface GitHubCheckItem {
  id: string;
  name: string;
  status: string;
  conclusion: string | null;
  detailsUrl?: string;
}

export interface GitHubPRChecksSummary {
  overall: 'success' | 'failure' | 'pending' | 'neutral';
  passed: number;
  failed: number;
  pending: number;
  checks: GitHubCheckItem[];
}

export interface GitHubBranchProtectionInfo {
  protected: boolean;
  requiredApprovingReviews: number;
  dismissStaleReviews: boolean;
  requiredStatusChecks: string[];
  enforceAdmins: boolean;
}

export interface GitHubIssueItem {
  id: number;
  number: number;
  repoFullName: string;
  title: string;
  body: string;
  state: 'open' | 'closed';
  authorLogin: string;
  authorAvatar: string;
  assignees: GitHubPRUser[];
  labels: Array<{ name: string; color: string }>;
  milestoneTitle?: string;
  milestoneDueOn?: string;
  commentsCount: number;
  createdAt: string;
  updatedAt: string;
  htmlUrl: string;
}

export interface GitHubMilestone {
  id: number;
  number: number;
  title: string;
  description: string;
  state: 'open' | 'closed';
  openIssues: number;
  closedIssues: number;
  dueOn?: string;
  htmlUrl: string;
}

export interface GitHubRepoEvent {
  id: string;
  type: string;
  actorLogin: string;
  actorAvatar: string;
  repoName: string;
  createdAt: string;
  summary: string;
}

export interface GitHubNotificationItem {
  id: string;
  unread: boolean;
  reason: string;
  updatedAt: string;
  repoFullName: string;
  subjectTitle: string;
  subjectType: string;
  subjectUrl?: string;
  prNumber?: number;
  issueNumber?: number;
}

const PINNED_REPOS_KEY = 'nook_github_pinned_repos';

export function getPinnedGitHubRepos(): string[] {
  try {
    const raw = localStorage.getItem(PINNED_REPOS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function togglePinnedGitHubRepo(fullName: string): string[] {
  const current = getPinnedGitHubRepos();
  const next = current.includes(fullName)
    ? current.filter(r => r !== fullName)
    : [fullName, ...current];
  try {
    localStorage.setItem(PINNED_REPOS_KEY, JSON.stringify(next));
  } catch { }
  return next;
}

async function ghFetchJson<T = any>(endpoint: string, init?: RequestInit, token?: string): Promise<T> {
  const headers: Record<string, string> = {
    ...buildGitHubHeaders(token),
    ...(init?.headers as Record<string, string> | undefined)
  };
  const resp = await fetch(endpoint, { ...init, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg =
      data?.message ||
      (resp.status === 401
        ? 'GitHub token is invalid or expired. Please reconnect your GitHub account.'
        : resp.status === 403
          ? 'GitHub API rate limit or permission error (403). Verify token scopes (`repo`, `read:org`, `notifications`).'
          : `GitHub API error (${resp.status})`);
    throw new Error(msg);
  }
  return data as T;
}

export async function checkGitHubOAuthStatus(): Promise<{
  oauthConfigured: boolean;
  clientIdConfigured: boolean;
  clientSecretConfigured: boolean;
  error?: string;
}> {
  try {
    const r = await fetch(`/api/github/oauth?action=status&_t=${Date.now()}`, { cache: 'no-store' });
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {
        oauthConfigured: false,
        clientIdConfigured: false,
        clientSecretConfigured: false,
        error: `Endpoint /api/github/oauth returned HTTP ${r.status} (${ct || 'non-JSON'}).`
      };
    }
    const data = await r.json();
    return {
      oauthConfigured: Boolean(data.oauthConfigured),
      clientIdConfigured: Boolean(data.clientIdConfigured),
      clientSecretConfigured: Boolean(data.clientSecretConfigured)
    };
  } catch (err: any) {
    return {
      oauthConfigured: false,
      clientIdConfigured: false,
      clientSecretConfigured: false,
      error: err?.message || 'Unable to reach /api/github/oauth.'
    };
  }
}

export async function exchangeGitHubOAuthCode(code: string, redirectUri: string): Promise<{
  accessToken: string;
  user?: { login: string; name: string; avatarUrl: string; htmlUrl: string } | null;
}> {
  const r = await fetch('/api/github/oauth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, redirect_uri: redirectUri })
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.ok || !data.accessToken) {
    throw new Error(data.error || 'GitHub OAuth code exchange failed.');
  }
  return { accessToken: data.accessToken, user: data.user };
}

export async function fetchAuthenticatedUser(token?: string): Promise<GitHubUserProfile> {
  const u = await ghFetchJson<any>('https://api.github.com/user', undefined, token);
  return {
    login: u.login,
    name: u.name || u.login,
    avatarUrl: u.avatar_url || '',
    htmlUrl: u.html_url || `https://github.com/${u.login}`,
    bio: u.bio || '',
    publicRepos: Number(u.public_repos) || 0,
    privateRepos: Number(u.total_private_repos) || 0
  };
}

export async function fetchUserOrgs(token?: string): Promise<GitHubOrgItem[]> {
  const list = await ghFetchJson<any[]>('https://api.github.com/user/orgs?per_page=50', undefined, token);
  return (Array.isArray(list) ? list : []).map(o => ({
    id: o.id,
    login: o.login,
    avatarUrl: o.avatar_url || '',
    description: o.description || ''
  }));
}

export async function fetchUserTeams(token?: string): Promise<GitHubTeamItem[]> {
  try {
    const list = await ghFetchJson<any[]>('https://api.github.com/user/teams?per_page=50', undefined, token);
    return (Array.isArray(list) ? list : []).map(t => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      orgLogin: t.organization?.login || '',
      description: t.description || ''
    }));
  } catch {
    return [];
  }
}

function mapRepoSummary(r: any): GitHubRepoSummary {
  return {
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    owner: r.owner?.login || '',
    ownerAvatar: r.owner?.avatar_url || '',
    ownerType: r.owner?.type === 'Organization' ? 'Organization' : 'User',
    description: r.description || '',
    language: r.language || 'Text',
    visibility: r.private ? 'private' : 'public',
    stars: Number(r.stargazers_count) || 0,
    forks: Number(r.forks_count) || 0,
    openIssuesCount: Number(r.open_issues_count) || 0,
    defaultBranch: r.default_branch || 'main',
    updatedAt: r.updated_at || new Date().toISOString(),
    pushedAt: r.pushed_at || r.updated_at || new Date().toISOString(),
    htmlUrl: r.html_url || `https://github.com/${r.full_name}`,
    archived: Boolean(r.archived),
    permissions: r.permissions
  };
}

export async function fetchAccessibleRepos(token?: string): Promise<GitHubRepoSummary[]> {
  const activeToken = (token ?? getGitHubToken()).trim();
  if (!activeToken) return [];
  const data = await ghFetchJson<any[]>(
    'https://api.github.com/user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=100',
    undefined,
    activeToken
  );
  return (Array.isArray(data) ? data : []).map(mapRepoSummary);
}

export async function fetchTeamRepos(orgLogin: string, teamSlug: string, token?: string): Promise<GitHubRepoSummary[]> {
  const data = await ghFetchJson<any[]>(
    `https://api.github.com/orgs/${encodeURIComponent(orgLogin)}/teams/${encodeURIComponent(teamSlug)}/repos?per_page=50`,
    undefined,
    token
  );
  return (Array.isArray(data) ? data : []).map(mapRepoSummary);
}

export async function fetchRepoBranches(owner: string, repo: string, token?: string): Promise<GitHubBranchItem[]> {
  const data = await ghFetchJson<any[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=60`,
    undefined,
    token
  );
  return (Array.isArray(data) ? data : []).map(b => ({
    name: b.name,
    commitSha: b.commit?.sha || '',
    protected: Boolean(b.protected)
  }));
}

export async function fetchRepoContributors(owner: string, repo: string, token?: string): Promise<GitHubContributor[]> {
  try {
    const data = await ghFetchJson<any[]>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contributors?per_page=25`,
      undefined,
      token
    );
    return (Array.isArray(data) ? data : []).map(c => ({
      login: c.login || 'contributor',
      avatarUrl: c.avatar_url || '',
      htmlUrl: c.html_url || '',
      contributions: Number(c.contributions) || 0
    }));
  } catch {
    return [];
  }
}

export async function fetchRepoLanguages(owner: string, repo: string, token?: string): Promise<Record<string, number>> {
  try {
    return await ghFetchJson<Record<string, number>>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`,
      undefined,
      token
    );
  } catch {
    return {};
  }
}

export async function fetchRepoReadme(owner: string, repo: string, branch?: string, token?: string): Promise<string> {
  try {
    const q = branch ? `?ref=${encodeURIComponent(branch)}` : '';
    const data = await ghFetchJson<any>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme${q}`,
      undefined,
      token
    );
    if (data?.encoding === 'base64' && typeof data.content === 'string') {
      return decodeBase64Utf8(data.content);
    }
    return '';
  } catch {
    return '';
  }
}

export async function compareBranchesOrCommits(
  owner: string,
  repo: string,
  base: string,
  head: string,
  token?: string
): Promise<GitHubCompareResult> {
  const data = await ghFetchJson<any>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`,
    undefined,
    token
  );
  return {
    status: data.status || 'identical',
    aheadBy: Number(data.ahead_by) || 0,
    behindBy: Number(data.behind_by) || 0,
    totalCommits: Number(data.total_commits) || 0,
    htmlUrl: data.html_url || '',
    commits: formatCommits(Array.isArray(data.commits) ? data.commits : []),
    files: (Array.isArray(data.files) ? data.files : []).map((f: any) => ({
      sha: f.sha,
      filename: f.filename,
      previousFilename: f.previous_filename,
      status: f.status || 'modified',
      additions: Number(f.additions) || 0,
      deletions: Number(f.deletions) || 0,
      changes: Number(f.changes) || 0,
      patch: f.patch,
      blobUrl: f.blob_url
    }))
  };
}

export async function fetchRepoMilestones(owner: string, repo: string, token?: string): Promise<GitHubMilestone[]> {
  try {
    const data = await ghFetchJson<any[]>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/milestones?state=all&sort=due_on&per_page=20`,
      undefined,
      token
    );
    return (Array.isArray(data) ? data : []).map(m => ({
      id: m.id,
      number: m.number,
      title: m.title,
      description: m.description || '',
      state: m.state === 'closed' ? 'closed' : 'open',
      openIssues: Number(m.open_issues) || 0,
      closedIssues: Number(m.closed_issues) || 0,
      dueOn: m.due_on || undefined,
      htmlUrl: m.html_url || ''
    }));
  } catch {
    return [];
  }
}

export async function fetchRepoIssues(owner: string, repo: string, token?: string): Promise<GitHubIssueItem[]> {
  try {
    const data = await ghFetchJson<any[]>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=open&per_page=30`,
      undefined,
      token
    );
    return (Array.isArray(data) ? data : [])
      .filter(i => !i.pull_request)
      .map(i => ({
        id: i.id,
        number: i.number,
        repoFullName: `${owner}/${repo}`,
        title: i.title,
        body: i.body || '',
        state: i.state === 'closed' ? 'closed' : 'open',
        authorLogin: i.user?.login || 'user',
        authorAvatar: i.user?.avatar_url || '',
        assignees: (i.assignees || []).map((a: any) => ({ login: a.login, avatarUrl: a.avatar_url || '' })),
        labels: (i.labels || []).map((l: any) => ({ name: l.name || '', color: l.color || '64748b' })),
        milestoneTitle: i.milestone?.title,
        milestoneDueOn: i.milestone?.due_on,
        commentsCount: Number(i.comments) || 0,
        createdAt: i.created_at,
        updatedAt: i.updated_at,
        htmlUrl: i.html_url
      }));
  } catch {
    return [];
  }
}

export async function fetchRepoEvents(owner: string, repo: string, token?: string): Promise<GitHubRepoEvent[]> {
  try {
    const data = await ghFetchJson<any[]>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/events?per_page=25`,
      undefined,
      token
    );
    return (Array.isArray(data) ? data : []).map(ev => {
      const actor = ev.actor?.login || 'dev';
      let summary = `${ev.type.replace(/Event$/, '')} by @${actor}`;
      if (ev.type === 'PushEvent') {
        const ref = String(ev.payload?.ref || '').replace('refs/heads/', '');
        const count = ev.payload?.size || ev.payload?.commits?.length || 1;
        summary = `Pushed ${count} commit(s) to ${ref}`;
      } else if (ev.type === 'PullRequestEvent') {
        summary = `${ev.payload?.action || 'updated'} PR #${ev.payload?.number}: ${ev.payload?.pull_request?.title || ''}`;
      } else if (ev.type === 'PullRequestReviewEvent') {
        summary = `Reviewed PR #${ev.payload?.pull_request?.number} (${ev.payload?.review?.state || 'commented'})`;
      } else if (ev.type === 'IssuesEvent') {
        summary = `${ev.payload?.action || 'updated'} Issue #${ev.payload?.issue?.number}: ${ev.payload?.issue?.title || ''}`;
      } else if (ev.type === 'IssueCommentEvent') {
        summary = `Commented on #${ev.payload?.issue?.number}`;
      }
      return {
        id: String(ev.id),
        type: ev.type,
        actorLogin: actor,
        actorAvatar: ev.actor?.avatar_url || '',
        repoName: ev.repo?.name || `${owner}/${repo}`,
        createdAt: ev.created_at,
        summary
      };
    });
  } catch {
    return [];
  }
}

function mapPRSummary(pr: any, owner: string, repo: string, currentUserLogin?: string): GitHubPRSummary {
  const requestedReviewers: GitHubPRUser[] = (pr.requested_reviewers || []).map((r: any) => ({
    login: r.login,
    avatarUrl: r.avatar_url || ''
  }));
  const reviewRequestedFromMe = Boolean(
    currentUserLogin &&
      requestedReviewers.some(r => r.login.toLowerCase() === currentUserLogin.toLowerCase())
  );
  return {
    id: pr.id,
    number: pr.number,
    repoFullName: `${owner}/${repo}`,
    owner,
    repo,
    title: pr.title,
    body: pr.body || '',
    state: pr.state === 'closed' ? 'closed' : 'open',
    draft: Boolean(pr.draft),
    merged: Boolean(pr.merged_at || pr.merged),
    mergedAt: pr.merged_at || undefined,
    createdAt: pr.created_at,
    updatedAt: pr.updated_at,
    htmlUrl: pr.html_url,
    author: {
      login: pr.user?.login || 'author',
      avatarUrl: pr.user?.avatar_url || ''
    },
    headRef: pr.head?.ref || '',
    baseRef: pr.base?.ref || '',
    headSha: pr.head?.sha,
    requestedReviewers,
    labels: (pr.labels || []).map((l: any) => ({ name: l.name || '', color: l.color || '64748b' })),
    commentsCount: Number(pr.comments) || 0,
    reviewRequestedFromMe
  };
}

export async function fetchRepoPullRequests(
  owner: string,
  repo: string,
  state: 'open' | 'closed' | 'all' = 'all',
  currentUserLogin?: string,
  token?: string
): Promise<GitHubPRSummary[]> {
  const data = await ghFetchJson<any[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=${state}&sort=updated&direction=desc&per_page=30`,
    undefined,
    token
  );
  return (Array.isArray(data) ? data : []).map(pr => mapPRSummary(pr, owner, repo, currentUserLogin));
}

export async function searchGitHubPullRequests(
  searchQuery: string,
  currentUserLogin?: string,
  token?: string
): Promise<GitHubPRSummary[]> {
  const data = await ghFetchJson<{ items?: any[] }>(
    `https://api.github.com/search/issues?q=${encodeURIComponent(searchQuery)}&sort=updated&order=desc&per_page=30`,
    undefined,
    token
  );
  return (data?.items || []).map(item => {
    const repoUrl = String(item.repository_url || '');
    const parts = repoUrl.split('/').slice(-2);
    const owner = parts[0] || '';
    const repo = parts[1] || '';
    return {
      id: item.id,
      number: item.number,
      repoFullName: `${owner}/${repo}`,
      owner,
      repo,
      title: item.title,
      body: item.body || '',
      state: item.state === 'closed' ? 'closed' : 'open',
      draft: Boolean(item.draft),
      merged: Boolean(item.pull_request?.merged_at),
      mergedAt: item.pull_request?.merged_at || undefined,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      htmlUrl: item.html_url,
      author: {
        login: item.user?.login || 'author',
        avatarUrl: item.user?.avatar_url || ''
      },
      headRef: '',
      baseRef: '',
      requestedReviewers: [],
      labels: (item.labels || []).map((l: any) => ({ name: l.name || '', color: l.color || '64748b' })),
      commentsCount: Number(item.comments) || 0,
      reviewRequestedFromMe: Boolean(
        currentUserLogin && searchQuery.includes('review-requested:@me')
      )
    };
  });
}

export async function fetchPullRequestDetail(
  owner: string,
  repo: string,
  prNumber: number,
  currentUserLogin?: string,
  token?: string
): Promise<GitHubPRDetail> {
  const pr = await ghFetchJson<any>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}`,
    undefined,
    token
  );
  const base = mapPRSummary(pr, owner, repo, currentUserLogin);
  return {
    ...base,
    additions: Number(pr.additions) || 0,
    deletions: Number(pr.deletions) || 0,
    changedFiles: Number(pr.changed_files) || 0,
    commitsCount: Number(pr.commits) || 0,
    mergeable: pr.mergeable ?? null,
    mergeableState: String(pr.mergeable_state || 'unknown'),
    headSha: pr.head?.sha || '',
    baseSha: pr.base?.sha || '',
    allowMergeCommit: pr.base?.repo?.allow_merge_commit ?? true,
    allowSquashMerge: pr.base?.repo?.allow_squash_merge ?? true,
    allowRebaseMerge: pr.base?.repo?.allow_rebase_merge ?? true
  };
}

export async function fetchPullRequestFiles(
  owner: string,
  repo: string,
  prNumber: number,
  token?: string
): Promise<GitHubPRFile[]> {
  const data = await ghFetchJson<any[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}/files?per_page=100`,
    undefined,
    token
  );
  return (Array.isArray(data) ? data : []).map(f => ({
    sha: f.sha,
    filename: f.filename,
    previousFilename: f.previous_filename,
    status: f.status || 'modified',
    additions: Number(f.additions) || 0,
    deletions: Number(f.deletions) || 0,
    changes: Number(f.changes) || 0,
    patch: f.patch,
    blobUrl: f.blob_url
  }));
}

export async function fetchPullRequestReviews(
  owner: string,
  repo: string,
  prNumber: number,
  token?: string
): Promise<GitHubPRReview[]> {
  const data = await ghFetchJson<any[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}/reviews?per_page=50`,
    undefined,
    token
  );
  return (Array.isArray(data) ? data : []).map(r => ({
    id: r.id,
    userLogin: r.user?.login || 'reviewer',
    userAvatar: r.user?.avatar_url || '',
    state: r.state || 'COMMENTED',
    body: r.body || '',
    submittedAt: r.submitted_at || new Date().toISOString(),
    htmlUrl: r.html_url || ''
  }));
}

export async function fetchPullRequestReviewComments(
  owner: string,
  repo: string,
  prNumber: number,
  token?: string
): Promise<GitHubPRReviewComment[]> {
  const data = await ghFetchJson<any[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}/comments?per_page=100`,
    undefined,
    token
  );
  return (Array.isArray(data) ? data : []).map(c => ({
    id: c.id,
    inReplyToId: c.in_reply_to_id || undefined,
    path: c.path || '',
    line: c.line ?? null,
    originalLine: c.original_line ?? null,
    side: c.side === 'LEFT' ? 'LEFT' : 'RIGHT',
    body: c.body || '',
    userLogin: c.user?.login || 'reviewer',
    userAvatar: c.user?.avatar_url || '',
    createdAt: c.created_at,
    htmlUrl: c.html_url || ''
  }));
}

export async function fetchPullRequestIssueComments(
  owner: string,
  repo: string,
  prNumber: number,
  token?: string
): Promise<GitHubIssueComment[]> {
  const data = await ghFetchJson<any[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${prNumber}/comments?per_page=60`,
    undefined,
    token
  );
  return (Array.isArray(data) ? data : []).map(c => ({
    id: c.id,
    body: c.body || '',
    userLogin: c.user?.login || 'user',
    userAvatar: c.user?.avatar_url || '',
    createdAt: c.created_at,
    htmlUrl: c.html_url || ''
  }));
}

export async function fetchPullRequestChecks(
  owner: string,
  repo: string,
  headSha: string,
  token?: string
): Promise<GitHubPRChecksSummary> {
  if (!headSha) {
    return { overall: 'neutral', passed: 0, failed: 0, pending: 0, checks: [] };
  }
  const checks: GitHubCheckItem[] = [];
  try {
    const checkRuns = await ghFetchJson<{ check_runs?: any[] }>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(headSha)}/check-runs`,
      undefined,
      token
    );
    for (const run of checkRuns?.check_runs || []) {
      checks.push({
        id: `cr_${run.id}`,
        name: run.name || 'CI Check',
        status: run.status || 'completed',
        conclusion: run.conclusion || null,
        detailsUrl: run.details_url || run.html_url
      });
    }
  } catch {
    // Check runs scope may not be granted; try combined commit status below
  }

  try {
    const combined = await ghFetchJson<{ statuses?: any[] }>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(headSha)}/status`,
      undefined,
      token
    );
    for (const st of combined?.statuses || []) {
      checks.push({
        id: `st_${st.id || st.context}`,
        name: st.context || 'Status',
        status: st.state === 'pending' ? 'in_progress' : 'completed',
        conclusion: st.state === 'success' ? 'success' : st.state === 'pending' ? null : 'failure',
        detailsUrl: st.target_url
      });
    }
  } catch { }

  let passed = 0;
  let failed = 0;
  let pending = 0;
  for (const c of checks) {
    if (c.status !== 'completed' || !c.conclusion) {
      pending += 1;
    } else if (['success', 'neutral', 'skipped'].includes(c.conclusion)) {
      passed += 1;
    } else {
      failed += 1;
    }
  }

  const overall: GitHubPRChecksSummary['overall'] =
    failed > 0 ? 'failure' : pending > 0 ? 'pending' : passed > 0 ? 'success' : 'neutral';

  return { overall, passed, failed, pending, checks };
}

export async function fetchBranchProtection(
  owner: string,
  repo: string,
  branch: string,
  token?: string
): Promise<GitHubBranchProtectionInfo | null> {
  try {
    const data = await ghFetchJson<any>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches/${encodeURIComponent(branch)}/protection`,
      undefined,
      token
    );
    return {
      protected: true,
      requiredApprovingReviews: Number(data?.required_pull_request_reviews?.required_approving_review_count) || 0,
      dismissStaleReviews: Boolean(data?.required_pull_request_reviews?.dismiss_stale_reviews),
      requiredStatusChecks: Array.isArray(data?.required_status_checks?.contexts)
        ? data.required_status_checks.contexts
        : [],
      enforceAdmins: Boolean(data?.enforce_admins?.enabled)
    };
  } catch {
    return null;
  }
}

export async function addPullRequestGeneralComment(
  owner: string,
  repo: string,
  prNumber: number,
  body: string,
  token?: string
): Promise<GitHubIssueComment> {
  const c = await ghFetchJson<any>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${prNumber}/comments`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body })
    },
    token
  );
  return {
    id: c.id,
    body: c.body,
    userLogin: c.user?.login || 'you',
    userAvatar: c.user?.avatar_url || '',
    createdAt: c.created_at,
    htmlUrl: c.html_url || ''
  };
}

export async function addPullRequestInlineComment(
  owner: string,
  repo: string,
  prNumber: number,
  commitId: string,
  path: string,
  line: number,
  side: 'LEFT' | 'RIGHT',
  body: string,
  token?: string
): Promise<GitHubPRReviewComment> {
  const c = await ghFetchJson<any>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}/comments`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body, commit_id: commitId, path, line, side })
    },
    token
  );
  return {
    id: c.id,
    inReplyToId: c.in_reply_to_id || undefined,
    path: c.path,
    line: c.line ?? line,
    originalLine: c.original_line ?? line,
    side: c.side === 'LEFT' ? 'LEFT' : 'RIGHT',
    body: c.body,
    userLogin: c.user?.login || 'you',
    userAvatar: c.user?.avatar_url || '',
    createdAt: c.created_at,
    htmlUrl: c.html_url || ''
  };
}

export async function replyToPullRequestReviewComment(
  owner: string,
  repo: string,
  prNumber: number,
  commentId: number,
  body: string,
  token?: string
): Promise<GitHubPRReviewComment> {
  const c = await ghFetchJson<any>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}/comments/${commentId}/replies`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body })
    },
    token
  );
  return {
    id: c.id,
    inReplyToId: c.in_reply_to_id || commentId,
    path: c.path || '',
    line: c.line ?? null,
    originalLine: c.original_line ?? null,
    side: c.side === 'LEFT' ? 'LEFT' : 'RIGHT',
    body: c.body,
    userLogin: c.user?.login || 'you',
    userAvatar: c.user?.avatar_url || '',
    createdAt: c.created_at,
    htmlUrl: c.html_url || ''
  };
}

export async function submitPullRequestReview(
  owner: string,
  repo: string,
  prNumber: number,
  event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT',
  body: string,
  token?: string
): Promise<GitHubPRReview> {
  const r = await ghFetchJson<any>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}/reviews`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, body: body.trim() || undefined })
    },
    token
  );
  return {
    id: r.id,
    userLogin: r.user?.login || 'you',
    userAvatar: r.user?.avatar_url || '',
    state: r.state || event,
    body: r.body || body,
    submittedAt: r.submitted_at || new Date().toISOString(),
    htmlUrl: r.html_url || ''
  };
}

export async function dismissPullRequestReview(
  owner: string,
  repo: string,
  prNumber: number,
  reviewId: number,
  message: string,
  token?: string
): Promise<void> {
  await ghFetchJson<any>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}/reviews/${reviewId}/dismissals`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: message.trim() || 'Dismissed via StudyPlanner' })
    },
    token
  );
}

export async function mergePullRequest(
  owner: string,
  repo: string,
  prNumber: number,
  mergeMethod: 'merge' | 'squash' | 'rebase',
  commitTitle?: string,
  commitMessage?: string,
  token?: string
): Promise<{ merged: boolean; sha?: string; message?: string }> {
  const res = await ghFetchJson<any>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}/merge`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merge_method: mergeMethod,
        ...(commitTitle?.trim() ? { commit_title: commitTitle.trim() } : {}),
        ...(commitMessage?.trim() ? { commit_message: commitMessage.trim() } : {})
      })
    },
    token
  );
  return { merged: Boolean(res.merged), sha: res.sha, message: res.message };
}

export async function fetchAssignedIssues(token?: string): Promise<GitHubIssueItem[]> {
  const activeToken = (token ?? getGitHubToken()).trim();
  if (!activeToken) return [];
  try {
    const data = await ghFetchJson<any[]>(
      'https://api.github.com/issues?filter=assigned&state=open&sort=updated&per_page=25',
      undefined,
      activeToken
    );
    return (Array.isArray(data) ? data : [])
      .filter(i => !i.pull_request)
      .map(i => ({
        id: i.id,
        number: i.number,
        repoFullName: i.repository?.full_name || '',
        title: i.title,
        body: i.body || '',
        state: i.state === 'closed' ? 'closed' : 'open',
        authorLogin: i.user?.login || 'user',
        authorAvatar: i.user?.avatar_url || '',
        assignees: (i.assignees || []).map((a: any) => ({ login: a.login, avatarUrl: a.avatar_url || '' })),
        labels: (i.labels || []).map((l: any) => ({ name: l.name || '', color: l.color || '64748b' })),
        milestoneTitle: i.milestone?.title,
        milestoneDueOn: i.milestone?.due_on,
        commentsCount: Number(i.comments) || 0,
        createdAt: i.created_at,
        updatedAt: i.updated_at,
        htmlUrl: i.html_url
      }));
  } catch {
    return [];
  }
}

export async function fetchGitHubNotifications(token?: string): Promise<GitHubNotificationItem[]> {
  const activeToken = (token ?? getGitHubToken()).trim();
  if (!activeToken) return [];
  try {
    const data = await ghFetchJson<any[]>(
      'https://api.github.com/notifications?all=false&per_page=30',
      undefined,
      activeToken
    );
    return (Array.isArray(data) ? data : []).map(n => {
      const subjectUrl = String(n.subject?.url || '');
      const numMatch = subjectUrl.match(/\/(pulls|issues)\/(\d+)$/);
      const isPr = n.subject?.type === 'PullRequest';
      const isIssue = n.subject?.type === 'Issue';
      return {
        id: String(n.id),
        unread: Boolean(n.unread),
        reason: String(n.reason || 'subscribed'),
        updatedAt: n.updated_at,
        repoFullName: n.repository?.full_name || '',
        subjectTitle: n.subject?.title || 'GitHub Notification',
        subjectType: n.subject?.type || 'Repository',
        subjectUrl: n.subject?.url,
        prNumber: isPr && numMatch ? Number(numMatch[2]) : undefined,
        issueNumber: isIssue && numMatch ? Number(numMatch[2]) : undefined
      };
    });
  } catch {
    return [];
  }
}

export async function markGitHubNotificationRead(threadId: string, token?: string): Promise<void> {
  const activeToken = (token ?? getGitHubToken()).trim();
  if (!activeToken) return;
  try {
    await fetch(`https://api.github.com/notifications/threads/${encodeURIComponent(threadId)}`, {
      method: 'PATCH',
      headers: buildGitHubHeaders(activeToken)
    });
  } catch { }
}

export async function fetchWebhookEventsFeed(repos: string[], login?: string, token?: string): Promise<any[]> {
  try {
    const activeToken = (token ?? getGitHubToken()).trim();
    if (!activeToken) return [];
    const params = new URLSearchParams();
    if (repos.length > 0) params.set('repos', repos.slice(0, 30).join(','));
    if (login) params.set('login', login);
    const resp = await fetch(`/api/github/webhook?${params.toString()}`, {
      headers: { Authorization: `Bearer ${activeToken}` }
    });
    const ct = resp.headers.get('content-type') || '';
    if (!resp.ok || !ct.includes('application/json')) return [];
    const data = await resp.json();
    return Array.isArray(data?.events) ? data.events : [];
  } catch {
    return [];
  }
}
