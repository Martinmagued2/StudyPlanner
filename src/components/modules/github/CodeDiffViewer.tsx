import React, { useMemo, useState } from 'react';
import Prism from 'prismjs';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-bash';
import {
  ChevronDown,
  ChevronRight,
  Columns,
  FileCode2,
  Loader2,
  MessageSquare,
  Plus,
  Rows,
  Send,
  X
} from 'lucide-react';
import { GitHubPRFile, GitHubPRReviewComment } from '../../../services/githubService';

interface ParsedDiffLine {
  type: 'hunk' | 'context' | 'add' | 'del';
  content: string;
  oldLine: number | null;
  newLine: number | null;
}

function detectPrismLanguage(filename: string): string {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'tsx',
    js: 'javascript',
    jsx: 'jsx',
    py: 'python',
    java: 'java',
    c: 'c',
    h: 'c',
    cpp: 'cpp',
    cc: 'cpp',
    hpp: 'cpp',
    sql: 'sql',
    json: 'json',
    sh: 'bash',
    bash: 'bash',
    css: 'css',
    html: 'markup',
    xml: 'markup',
    md: 'markup'
  };
  return map[ext] || 'clike';
}

function highlightCodeLine(code: string, lang: string): string {
  try {
    const grammar = Prism.languages[lang] || Prism.languages.javascript;
    if (grammar) {
      return Prism.highlight(code, grammar, lang);
    }
  } catch {
    // Fallback to escaped text
  }
  return code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function parseUnifiedPatch(patch?: string): ParsedDiffLine[] {
  if (!patch) return [];
  const rawLines = patch.split('\n');
  const parsed: ParsedDiffLine[] = [];
  let oldNum = 0;
  let newNum = 0;

  for (const line of rawLines) {
    if (line.startsWith('@@')) {
      const m = line.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (m) {
        oldNum = parseInt(m[1], 10);
        newNum = parseInt(m[2], 10);
      }
      parsed.push({ type: 'hunk', content: line, oldLine: null, newLine: null });
    } else if (line.startsWith('+')) {
      parsed.push({ type: 'add', content: line.slice(1), oldLine: null, newLine: newNum });
      newNum += 1;
    } else if (line.startsWith('-')) {
      parsed.push({ type: 'del', content: line.slice(1), oldLine: oldNum, newLine: null });
      oldNum += 1;
    } else if (line.startsWith('\\ No newline')) {
      parsed.push({ type: 'hunk', content: line, oldLine: null, newLine: null });
    } else {
      parsed.push({
        type: 'context',
        content: line.startsWith(' ') ? line.slice(1) : line,
        oldLine: oldNum,
        newLine: newNum
      });
      oldNum += 1;
      newNum += 1;
    }
  }
  return parsed;
}

interface CodeDiffViewerProps {
  files: GitHubPRFile[];
  reviewComments?: GitHubPRReviewComment[];
  canComment?: boolean;
  onAddInlineComment?: (params: {
    path: string;
    line: number;
    side: 'LEFT' | 'RIGHT';
    body: string;
  }) => Promise<void>;
  onReplyComment?: (commentId: number, body: string) => Promise<void>;
}

export const CodeDiffViewer: React.FC<CodeDiffViewerProps> = ({
  files,
  reviewComments = [],
  canComment = false,
  onAddInlineComment,
  onReplyComment
}) => {
  const [viewMode, setViewMode] = useState<'unified' | 'split'>('unified');
  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});
  const [activeComposer, setActiveComposer] = useState<{
    path: string;
    line: number;
    side: 'LEFT' | 'RIGHT';
  } | null>(null);
  const [composerBody, setComposerBody] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  const [replyingToId, setReplyingToId] = useState<number | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);

  const commentsByFileAndLine = useMemo(() => {
    const map = new Map<string, GitHubPRReviewComment[]>();
    for (const c of reviewComments) {
      const lineNum = c.line || c.originalLine || 0;
      const key = `${c.path}::${lineNum}`;
      const existing = map.get(key) || [];
      existing.push(c);
      map.set(key, existing);
    }
    return map;
  }, [reviewComments]);

  const handlePostInline = async () => {
    if (!activeComposer || !composerBody.trim() || !onAddInlineComment) return;
    setSubmittingComment(true);
    try {
      await onAddInlineComment({
        path: activeComposer.path,
        line: activeComposer.line,
        side: activeComposer.side,
        body: composerBody.trim()
      });
      setComposerBody('');
      setActiveComposer(null);
    } finally {
      setSubmittingComment(false);
    }
  };

  const handlePostReply = async (commentId: number) => {
    if (!replyBody.trim() || !onReplyComment) return;
    setSubmittingReply(true);
    try {
      await onReplyComment(commentId, replyBody.trim());
      setReplyBody('');
      setReplyingToId(null);
    } finally {
      setSubmittingReply(false);
    }
  };

  if (files.length === 0) {
    return (
      <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
        No changed files found in this diff.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-slate-500 dark:text-slate-400">
          Showing <strong className="text-slate-900 dark:text-slate-100">{files.length}</strong> changed file(s)
          {canComment && (
            <span className="ml-2 text-[11px] text-blue-600 dark:text-blue-400">
              • Click any line&apos;s + icon to leave an inline review comment
            </span>
          )}
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('unified')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
              viewMode === 'unified'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Rows className="w-3 h-3" /> Unified
          </button>
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
              viewMode === 'split'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Columns className="w-3 h-3" /> Split
          </button>
        </div>
      </div>

      {/* File Diff Cards */}
      {files.map(file => {
        const isCollapsed = Boolean(collapsedFiles[file.filename]);
        const lines = parseUnifiedPatch(file.patch);
        const lang = detectPrismLanguage(file.filename);
        const fileCommentsCount = reviewComments.filter(c => c.path === file.filename).length;

        const statusColor =
          file.status === 'added'
            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
            : file.status === 'removed'
              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
              : file.status === 'renamed'
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300';

        return (
          <div
            key={file.filename}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm"
          >
            {/* File Header */}
            <div
              onClick={() =>
                setCollapsedFiles(prev => ({ ...prev, [file.filename]: !prev[file.filename] }))
              }
              className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 cursor-pointer select-none"
            >
              <div className="flex items-center gap-2 min-w-0">
                {isCollapsed ? (
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <FileCode2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {file.previousFilename ? `${file.previousFilename} → ${file.filename}` : file.filename}
                </span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${statusColor}`}>
                  {file.status}
                </span>
                {fileCommentsCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold shrink-0">
                    <MessageSquare className="w-2.5 h-2.5" /> {fileCommentsCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 font-mono text-[11px] shrink-0">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">+{file.additions}</span>
                <span className="text-rose-600 dark:text-rose-400 font-semibold">-{file.deletions}</span>
              </div>
            </div>

            {/* Diff Body */}
            {!isCollapsed && (
              <div className="overflow-x-auto text-[11.5px] font-mono leading-relaxed">
                {lines.length === 0 ? (
                  <div className="p-4 text-xs font-sans text-slate-500">
                    Binary file or diff too large to display inline ({file.changes} change(s)).
                  </div>
                ) : viewMode === 'unified' ? (
                  <table className="w-full border-collapse">
                    <tbody>
                      {lines.map((line, idx) => {
                        const targetLine = line.type === 'del' ? line.oldLine : line.newLine;
                        const targetSide: 'LEFT' | 'RIGHT' = line.type === 'del' ? 'LEFT' : 'RIGHT';
                        const isComposerHere =
                          activeComposer &&
                          activeComposer.path === file.filename &&
                          activeComposer.line === targetLine &&
                          activeComposer.side === targetSide;
                        const anchoredComments =
                          targetLine && line.type !== 'hunk'
                            ? commentsByFileAndLine.get(`${file.filename}::${targetLine}`) || []
                            : [];

                        const rowBg =
                          line.type === 'hunk'
                            ? 'bg-sky-50/80 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                            : line.type === 'add'
                              ? 'bg-emerald-50/80 dark:bg-emerald-950/30'
                              : line.type === 'del'
                                ? 'bg-rose-50/80 dark:bg-rose-950/30'
                                : '';

                        return (
                          <React.Fragment key={idx}>
                            <tr className={`group ${rowBg} hover:brightness-95 dark:hover:brightness-110`}>
                              <td className="w-10 px-2 py-0.5 text-right select-none text-slate-400 border-r border-slate-100 dark:border-slate-800/80">
                                {line.oldLine ?? ''}
                              </td>
                              <td className="w-10 px-2 py-0.5 text-right select-none text-slate-400 border-r border-slate-100 dark:border-slate-800/80">
                                {line.newLine ?? ''}
                              </td>
                              <td className="w-6 px-1 py-0.5 text-center select-none font-bold">
                                {canComment && targetLine && line.type !== 'hunk' ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveComposer({
                                        path: file.filename,
                                        line: targetLine,
                                        side: targetSide
                                      });
                                      setComposerBody('');
                                    }}
                                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded bg-blue-600 text-white hover:bg-blue-700 transition-opacity"
                                    title={`Add review comment on line ${targetLine}`}
                                  >
                                    <Plus className="w-2.5 h-2.5" />
                                  </button>
                                ) : (
                                  <span
                                    className={
                                      line.type === 'add'
                                        ? 'text-emerald-600'
                                        : line.type === 'del'
                                          ? 'text-rose-600'
                                          : 'text-slate-400'
                                    }
                                  >
                                    {line.type === 'add' ? '+' : line.type === 'del' ? '-' : ''}
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-0.5 whitespace-pre">
                                {line.type === 'hunk' ? (
                                  <span>{line.content}</span>
                                ) : (
                                  <span
                                    dangerouslySetInnerHTML={{
                                      __html: highlightCodeLine(line.content, lang)
                                    }}
                                  />
                                )}
                              </td>
                            </tr>

                            {/* Inline Review Comments Anchored to This Line */}
                            {anchoredComments.length > 0 && (
                              <tr>
                                <td colSpan={4} className="p-2.5 bg-slate-50 dark:bg-slate-950/70 border-y border-slate-200 dark:border-slate-800 font-sans">
                                  <div className="space-y-2 max-w-3xl">
                                    {anchoredComments.map(c => (
                                      <div
                                        key={c.id}
                                        className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                                            {c.userAvatar && (
                                              <img
                                                src={c.userAvatar}
                                                alt={c.userLogin}
                                                className="w-4 h-4 rounded-full"
                                              />
                                            )}
                                            <span>@{c.userLogin}</span>
                                            <span className="text-[10px] font-normal text-slate-400">
                                              • Line {c.line || c.originalLine} • {new Date(c.createdAt).toLocaleString()}
                                            </span>
                                          </div>
                                          {canComment && onReplyComment && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setReplyingToId(replyingToId === c.id ? null : c.id);
                                                setReplyBody('');
                                              }}
                                              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                                            >
                                              Reply
                                            </button>
                                          )}
                                        </div>
                                        <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                                          {c.body}
                                        </p>
                                        {replyingToId === c.id && (
                                          <div className="pt-1.5 flex gap-2">
                                            <input
                                              type="text"
                                              value={replyBody}
                                              onChange={e => setReplyBody(e.target.value)}
                                              placeholder="Write a reply to this review thread..."
                                              className="flex-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none"
                                            />
                                            <button
                                              type="button"
                                              disabled={submittingReply || !replyBody.trim()}
                                              onClick={() => handlePostReply(c.id)}
                                              className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                                            >
                                              {submittingReply ? '...' : 'Reply'}
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )}

                            {/* Inline Comment Composer */}
                            {isComposerHere && (
                              <tr>
                                <td colSpan={4} className="p-3 bg-blue-50/70 dark:bg-blue-950/30 border-y border-blue-200 dark:border-blue-800 font-sans">
                                  <div className="max-w-2xl space-y-2">
                                    <div className="flex items-center justify-between text-[11px] font-semibold text-blue-800 dark:text-blue-300">
                                      <span>
                                        Inline comment on {file.filename} (Line {targetLine})
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setActiveComposer(null)}
                                        className="text-slate-400 hover:text-slate-600"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    <textarea
                                      rows={3}
                                      value={composerBody}
                                      onChange={e => setComposerBody(e.target.value)}
                                      placeholder="Leave a specific code review comment or suggestion..."
                                      className="w-full p-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                                    />
                                    <div className="flex justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setActiveComposer(null)}
                                        className="px-3 py-1 rounded-md text-xs text-slate-600 hover:bg-slate-200/70"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        disabled={submittingComment || !composerBody.trim()}
                                        onClick={handlePostInline}
                                        className="px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                                      >
                                        {submittingComment ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Send className="w-3 h-3" />
                                        )}
                                        <span>Post Inline Comment</span>
                                      </button>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  /* Split Side-by-Side Diff Mode */
                  <table className="w-full border-collapse table-fixed">
                    <tbody>
                      {lines.map((line, idx) => {
                        if (line.type === 'hunk') {
                          return (
                            <tr key={idx} className="bg-sky-50/80 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300">
                              <td colSpan={4} className="px-3 py-1">
                                {line.content}
                              </td>
                            </tr>
                          );
                        }
                        const leftText = line.type === 'add' ? '' : line.content;
                        const rightText = line.type === 'del' ? '' : line.content;
                        return (
                          <tr key={idx} className="border-b border-slate-100/60 dark:border-slate-800/40">
                            <td className={`w-10 px-2 py-0.5 text-right select-none text-slate-400 border-r border-slate-100 dark:border-slate-800 ${line.type === 'del' ? 'bg-rose-50/80 dark:bg-rose-950/30' : ''}`}>
                              {line.oldLine ?? ''}
                            </td>
                            <td className={`px-2 py-0.5 whitespace-pre-wrap break-all border-r border-slate-200 dark:border-slate-800 ${line.type === 'del' ? 'bg-rose-50/80 dark:bg-rose-950/30' : ''}`}>
                              {leftText && (
                                <span
                                  dangerouslySetInnerHTML={{
                                    __html: highlightCodeLine(leftText, lang)
                                  }}
                                />
                              )}
                            </td>
                            <td className={`w-10 px-2 py-0.5 text-right select-none text-slate-400 border-r border-slate-100 dark:border-slate-800 ${line.type === 'add' ? 'bg-emerald-50/80 dark:bg-emerald-950/30' : ''}`}>
                              {line.newLine ?? ''}
                            </td>
                            <td className={`px-2 py-0.5 whitespace-pre-wrap break-all ${line.type === 'add' ? 'bg-emerald-50/80 dark:bg-emerald-950/30' : ''}`}>
                              {rightText && (
                                <span
                                  dangerouslySetInnerHTML={{
                                    __html: highlightCodeLine(rightText, lang)
                                  }}
                                />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
