import React from 'react';
import { FocusSession, Task } from '../../../types';
import { toLocalDateKey } from '../../../services/academicScheduleService';

interface CalmAnalyticsStripProps {
  tasks: Task[];
  focusSessions: FocusSession[];
  dueCourseworkCount: number;
  dueFlashcardsCount: number;
  upcomingExamsCount: number;
  onNavigate: (view: 'tasks' | 'assignments' | 'studyhub' | 'exams') => void;
}

export const CalmAnalyticsStrip: React.FC<CalmAnalyticsStripProps> = ({
  tasks,
  focusSessions,
  dueCourseworkCount,
  dueFlashcardsCount,
  upcomingExamsCount,
  onNavigate
}) => {
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter(t => t.completed).length;
  const openTasks = totalTasks - completedTasks;
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  // Bespoke SVG ring math
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (completionPct / 100) * circumference;

  // Real 7-day focus rhythm from focusSessions
  const today = new Date();
  const last7Days = Array.from({ length: 7 }).map((_, idx) => {
    const d = new Date(today.getTime() - (6 - idx) * 86400000);
    const key = toLocalDateKey(d);
    const label = d.toLocaleDateString([], { weekday: 'narrow' });
    const mins = focusSessions
      .filter(s => (s.timestamp || '').slice(0, 10) === key)
      .reduce((sum, s) => sum + (Number(s.actualMinutes) || 0), 0);
    return { key, label, mins, isToday: idx === 6 };
  });

  const weekMinutes = last7Days.reduce((acc, d) => acc + d.mins, 0);
  const maxDayMins = Math.max(30, ...last7Days.map(d => d.mins));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-5 border-y border-slate-200/75 dark:border-slate-800/80 items-center">
      {/* Left: Task Completion Ring + Calm Tabular Metrics */}
      <div className="lg:col-span-7 flex flex-wrap items-center gap-x-7 gap-y-4">
        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="group flex items-center gap-3.5 text-left"
          title="View Tasks"
        >
          <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
            <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48">
              <circle
                cx="24"
                cy="24"
                r={radius}
                fill="none"
                strokeWidth="3.5"
                className="stroke-slate-200 dark:stroke-slate-800"
              />
              <circle
                cx="24"
                cy="24"
                r={radius}
                fill="none"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="stroke-emerald-600 dark:stroke-emerald-400 transition-all duration-500"
              />
            </svg>
            <span className="absolute text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {completionPct}%
            </span>
          </div>
          <div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors leading-none">
              {openTasks}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              open tasks · {completedTasks} done
            </div>
          </div>
        </button>

        <span className="hidden sm:block h-7 w-px bg-slate-200/80 dark:bg-slate-800" />

        <button
          type="button"
          onClick={() => onNavigate('assignments')}
          className="group text-left"
        >
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-none">
            {dueCourseworkCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">coursework</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('studyhub')}
          className="group text-left"
        >
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors leading-none">
            {dueFlashcardsCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">cards due</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('exams')}
          className="group text-left"
        >
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors leading-none">
            {upcomingExamsCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">exams</div>
        </button>
      </div>

      {/* Right: 7-Day Focus Rhythm Micro-Graph */}
      <button
        type="button"
        onClick={() => onNavigate('studyhub')}
        className="lg:col-span-5 flex items-center justify-between gap-4 lg:pl-6 lg:border-l border-slate-200/75 dark:border-slate-800/80 text-left group"
        title="Open Study Hub & Focus Analytics"
      >
        <div>
          <div className="text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-medium">
            7-Day Focus
          </div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5 leading-none">
            {weekMinutes >= 60
              ? `${Math.floor(weekMinutes / 60)}h ${weekMinutes % 60}m`
              : `${weekMinutes}m`}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            {weekMinutes === 0 ? 'Start a session to track' : 'deep work logged'}
          </div>
        </div>

        <div className="flex items-end gap-1.5 h-11">
          {last7Days.map(day => {
            const heightPct = day.mins > 0 ? Math.max(18, Math.round((day.mins / maxDayMins) * 100)) : 10;
            return (
              <div key={day.key} className="flex flex-col items-center gap-1">
                <div className="w-3.5 h-8 flex items-end">
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full rounded-sm transition-all duration-300 ${
                      day.mins > 0
                        ? day.isToday
                          ? 'bg-slate-900 dark:bg-slate-100'
                          : 'bg-slate-400/80 dark:bg-slate-600 group-hover:bg-slate-600 dark:group-hover:bg-slate-400'
                        : 'bg-slate-200/80 dark:bg-slate-800'
                    }`}
                  />
                </div>
                <span className={`text-[9px] font-mono ${day.isToday ? 'text-slate-800 dark:text-slate-200 font-semibold' : 'text-slate-400 dark:text-slate-500'}`}>
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </button>
    </div>
  );
};
