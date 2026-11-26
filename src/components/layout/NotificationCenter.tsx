import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  AlertCircle,
  Award,
  Bell,
  BookOpen,
  CheckCheck,
  FileCheck2,
  GitBranch,
  GitPullRequest,
  Info,
  RefreshCw,
  Settings,
  X
} from 'lucide-react';
import { AppNotification } from '../../types';

export const NotificationCenter: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    setActiveView,
    setGithubNavTarget,
    syncGitHubNotificationsNow,
    githubNotificationPreferences,
    updateGitHubNotificationPreferences
  } = useApp();

  const [filterMode, setFilterMode] = useState<'all' | 'unread' | 'github' | 'academic'>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const getIcon = (n: AppNotification) => {
    if (n.type === 'github') {
      if (n.githubCategory === 'review_requested' || n.githubCategory === 'pr_approved' || n.githubCategory === 'pr_changes_requested') {
        return <GitPullRequest className="w-3.5 h-3.5 text-purple-600" />;
      }
      if (n.githubCategory === 'issue_assigned') {
        return <AlertCircle className="w-3.5 h-3.5 text-amber-600" />;
      }
      return <GitBranch className="w-3.5 h-3.5 text-indigo-600" />;
    }
    switch (n.type) {
      case 'assignment': return <FileCheck2 className="w-3.5 h-3.5 text-blue-600" />;
      case 'class': return <BookOpen className="w-3.5 h-3.5 text-emerald-600" />;
      case 'exam': return <Award className="w-3.5 h-3.5 text-amber-600" />;
      default: return <Info className="w-3.5 h-3.5 text-slate-500" />;
    }
  };

  const getPriorityBadge = (priority?: AppNotification['priority']) => {
    if (priority === 'urgent') {
      return <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">Urgent</span>;
    }
    if (priority === 'high') {
      return <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">High</span>;
    }
    return null;
  };

  const handleOpenNotification = (n: AppNotification) => {
    markNotificationRead(n.id);
    if (n.type === 'github') {
      if (n.repoFullName && n.prNumber) {
        setGithubNavTarget({ tab: 'prs', repoFullName: n.repoFullName, prNumber: n.prNumber });
      } else if (n.repoFullName) {
        setGithubNavTarget({ tab: 'project', repoFullName: n.repoFullName });
      }
      setActiveView('github');
      onClose();
      return;
    }
    if (n.link) {
      setActiveView(n.link as any);
      onClose();
    }
  };

  const filtered = notifications.filter(n => {
    if (filterMode === 'unread') return !n.read;
    if (filterMode === 'github') return n.type === 'github';
    if (filterMode === 'academic') return n.type !== 'github';
    return true;
  });

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncGitHubNotificationsNow();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="absolute right-0 mt-2 w-80 sm:w-[420px] bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 p-3 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
      {/* Header */}
      <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-slate-700 dark:text-slate-300" />
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
            Notification Center
          </span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {notifications.filter(n => !n.read).length} unread
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="p-1.5 rounded text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Sync GitHub & Webhook Notifications"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-blue-600' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setShowPrefs(p => !p)}
            className={`p-1.5 rounded ${showPrefs ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            title="GitHub Notification Preferences"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 flex items-center gap-1 px-1.5 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Mark all read"
          >
            <CheckCheck className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Preferences Drawer */}
      {showPrefs ? (
        <div className="py-2.5 space-y-2 text-xs">
          <div className="font-bold text-slate-800 dark:text-slate-200">GitHub Notification Preferences</div>
          {(
            [
              { key: 'reviewRequested', label: 'PR Review Requested From Me' },
              { key: 'mentions', label: '@Mentions in PRs & Issues' },
              { key: 'prApprovedOrRejected', label: 'PR Approved or Changes Requested' },
              { key: 'prNewCommits', label: 'New Commits on Active PRs' },
              { key: 'reviewConversationNeedsResponse', label: 'Review Conversations Needing Response' },
              { key: 'branchUpdates', label: 'Important Branch Updates' },
              { key: 'assignedIssueUpdates', label: 'Assigned Issue Status Updates' },
              { key: 'approachingMilestones', label: 'Approaching Project Milestones' }
            ] as const
          ).map(item => (
            <label key={item.key} className="flex items-center justify-between gap-2 py-1 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <span>{item.label}</span>
              <input
                type="checkbox"
                checked={githubNotificationPreferences[item.key]}
                onChange={e => updateGitHubNotificationPreferences({ [item.key]: e.target.checked })}
                className="rounded border-slate-300 text-blue-600"
              />
            </label>
          ))}
        </div>
      ) : (
        <>
          {/* Filter Tabs */}
          <div className="flex items-center gap-1 py-2 border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unread', label: 'Unread' },
                { id: 'github', label: 'GitHub' },
                { id: 'academic', label: 'Academic' }
              ] as const
            ).map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterMode(t.id)}
                className={`px-2 py-0.5 rounded-md transition-colors ${
                  filterMode === t.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 py-1">
            {filtered.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No notifications in this view
              </div>
            ) : (
              filtered.map(n => (
                <div
                  key={n.id}
                  onClick={() => handleOpenNotification(n)}
                  className={`p-2.5 flex items-start gap-2.5 rounded-lg cursor-pointer transition-colors ${
                    n.read
                      ? 'opacity-70 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      : 'bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="p-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0 mt-0.5">
                    {getIcon(n)}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`text-xs truncate ${n.read ? 'font-medium text-slate-700 dark:text-slate-300' : 'font-bold text-slate-900 dark:text-slate-100'}`}>
                        {n.title}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {getPriorityBadge(n.priority)}
                        <span className="text-[10px] text-slate-400">{n.timestamp}</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                      {n.message}
                    </p>
                    {n.type === 'github' && n.repoFullName && n.prNumber && (
                      <div className="pt-0.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold">
                          <GitPullRequest className="w-2.5 h-2.5" /> Open Review #{n.prNumber}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default NotificationCenter;
