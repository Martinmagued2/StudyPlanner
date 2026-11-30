import React, { useState, useEffect } from 'react';
import { useApp } from '../../../context/AppContext';
import { MeetingSlot, AcademicMode } from '../../../types';
import { getLiveScheduleStatus, toLocalDateKey, formatTime12h } from '../../../services/academicScheduleService';
import { GitHubDashboardWidget } from './GitHubDashboardWidget';
import { DailySanctuaryHeader } from './DailySanctuaryHeader';
import { CalmAnalyticsStrip } from './CalmAnalyticsStrip';
import {
  CheckSquare,
  FileCheck2,
  Clock,
  Sparkles,
  Award,
  Play,
  RotateCcw,
  CheckCircle2,
  Calendar,
  ChevronRight,
  TrendingUp,
  Brain,
  AlertCircle,
  Plus,
  BookOpen,
  ArrowRight,
  HelpCircle,
  Sun,
  Smartphone,
  Flame,
  ShieldAlert,
  ListChecks,
  ArrowUp,
  ArrowDown,
  Edit3,
  Trash2,
  MapPin,
  Info,
  Zap,
  Settings,
  X,
  Check
} from 'lucide-react';

export const TodayDashboard: React.FC = () => {
  const {
    user,
    updateUserProfile,
    courses,
    tasks,
    assignments,
    flashcards,
    exams,
    focusSessions,
    dailyPlan,
    regenerateDailyPlan,
    toggleDailyPlanBlock,
    updateDailyPlanBlock,
    deleteDailyPlanBlock,
    moveDailyPlanBlock,
    addCustomDailyPlanBlock,
    adaptDailyPlan,
    academicConfig,
    updateAcademicConfig,
    activeAcademicMode,
    isClassSuspendedOnDate,
    aiMemories,
    toggleTaskComplete,
    startFocusTimer,
    getWhatShouldIDoNow,
    setActiveView,
    navigateToCourse,
    setIsAiDrawerOpen,
    openQuickCreate,
    setIsBriefingOpen,
    setIsSyncModalOpen,
    updateAssignment,
    generateRevisionPlanForExam,
    selectedDashboardDate,
    setSelectedDashboardDate,
    setIsVoiceAssistantOpen
  } = useApp();

  const [, setLiveTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setLiveTick(t => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  const [timeWindow, setTimeWindow] = useState<number>(45);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editBlockTime, setEditBlockTime] = useState('');
  const [editBlockTitle, setEditBlockTitle] = useState('');
  const [showAddBlockForm, setShowAddBlockForm] = useState(false);
  const [newBlockStart, setNewBlockStart] = useState('14:00');
  const [newBlockEnd, setNewBlockEnd] = useState('15:00');
  const [newBlockTitle, setNewBlockTitle] = useState('');
  const [newBlockType, setNewBlockType] = useState<'study' | 'review' | 'break' | 'class'>('study');
  const [showExplanation, setShowExplanation] = useState(true);

  // Counters
  const openTasks = tasks.filter(t => !t.completed);
  const dueSoonAssignments = assignments.filter(a => a.status !== 'completed');
  const todayStr = toLocalDateKey(new Date());
  const selectedDateStr = selectedDashboardDate || todayStr;
  const targetDateObj = new Date(`${selectedDateStr}T12:00:00`);
  const isSelectedToday = selectedDateStr === todayStr;
  const dueFlashcards = flashcards.filter(f => f.dueDate <= todayStr);
  const upcomingExams = exams
    .filter(e => (e.date || '').slice(0, 10) >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date));

  // Academic Radar: Impending Deadlines & Exam Alert calculations
  const todayMidnight = new Date(targetDateObj);
  todayMidnight.setHours(0, 0, 0, 0);

  const radarAssignments = assignments
    .filter(a => a.status !== 'completed' && a.dueDate)
    .map(a => {
      const due = new Date(a.dueDate);
      const dueMidnight = new Date(due);
      dueMidnight.setHours(0, 0, 0, 0);
      const diffDays = Math.round((dueMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
      const course = courses.find(c => c.id === a.courseId);
      return {
        ...a,
        diffDays,
        courseCode: course?.code || 'Coursework',
        courseName: course?.name || '',
        courseColor: course?.color || '#3b82f6',
        formattedTime: due.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
    })
    .filter(a => a.diffDays <= 7)
    .sort((a, b) => a.diffDays - b.diffDays);

  const radarExams = exams
    .map(e => {
      const exDate = new Date(e.date);
      const exMidnight = new Date(exDate);
      exMidnight.setHours(0, 0, 0, 0);
      const diffDays = Math.round((exMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
      const course = courses.find(c => c.id === e.courseId);
      return {
        ...e,
        diffDays,
        courseCode: course?.code || 'Exam',
        courseName: course?.name || '',
        courseColor: course?.color || '#d97706'
      };
    })
    .filter(e => e.diffDays >= 0 && e.diffDays <= 14)
    .sort((a, b) => a.diffDays - b.diffDays);

  // Live Schedule & Next Class Logic dynamically derived from courses & selected date
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const currentDayNum = targetDateObj.getDay();
  const currentDayName = days[currentDayNum];

  // Resolve effective academic mode for the viewed date
  const effectiveModeForDate: AcademicMode = (() => {
    if (isSelectedToday) return activeAcademicMode;
    if (academicConfig.modePreference && academicConfig.modePreference !== 'auto') {
      return academicConfig.modePreference;
    }
    if (academicConfig.finalStartDate && academicConfig.finalEndDate && selectedDateStr >= academicConfig.finalStartDate && selectedDateStr <= academicConfig.finalEndDate) {
      return 'final';
    }
    if (academicConfig.midtermStartDate && academicConfig.midtermEndDate && selectedDateStr >= academicConfig.midtermStartDate && selectedDateStr <= academicConfig.midtermEndDate) {
      return 'midterm';
    }
    return 'normal';
  })();

  const isExamMode = effectiveModeForDate === 'midterm' || effectiveModeForDate === 'final';
  const suspensionStatus = isClassSuspendedOnDate(selectedDateStr);
  const isHolidayOrSuspendedToday = suspensionStatus.suspended;
  const suspensionReason = suspensionStatus.reason || 'Regular classes are suspended on this date per your Academic Calendar settings.';

  // Regular classes are suspended ONLY if in Midterm/Final exam mode or explicit Holiday/Suspension
  const liveSchedule = getLiveScheduleStatus(
    isExamMode || isHolidayOrSuspendedToday ? [] : courses,
    targetDateObj,
    isClassSuspendedOnDate
  );
  const todayClasses = isExamMode || isHolidayOrSuspendedToday ? [] : liveSchedule.todayClasses;
  const activeOrNext = isExamMode || isHolidayOrSuspendedToday
    ? { status: 'none' as const, classItem: null, badgeLabel: '', subLabel: '', countdownText: '', isToday: isSelectedToday }
    : liveSchedule.activeOrNextClass;

  // Accurate time-of-day greeting (05:00-11:59 morning, 12:00-16:59 afternoon, 17:00-04:59 evening)
  const hourNow = new Date().getHours();
  const timeGreeting =
    hourNow >= 5 && hourNow < 12
      ? 'Good morning'
      : hourNow >= 12 && hourNow < 17
        ? 'Good afternoon'
        : 'Good evening';
  const dynamicHeadline = (() => {
    if (courses.length === 0) {
      return 'Your workspace is brand new and ready for your courses.';
    }
    const dayLabel = isSelectedToday ? 'today' : `on ${currentDayName}`;
    if (isExamMode) {
      const modeName = effectiveModeForDate === 'midterm' ? 'Midterm Exam Mode' : 'Final Exam Mode';
      return `${modeName} active — regular lectures are suspended. Focus on exam revision.`;
    }
    if (isHolidayOrSuspendedToday) {
      return suspensionReason;
    }
    if (todayClasses.length === 0) {
      const urgent = radarAssignments[0];
      return urgent
        ? `No classes ${dayLabel}. Upcoming: ${urgent.title} (${urgent.courseCode}) due ${urgent.diffDays === 0 ? 'today' : urgent.diffDays === 1 ? 'tomorrow' : `in ${urgent.diffDays} days`}.`
        : `You have no classes scheduled ${dayLabel}. Great window for focused study!`;
    }
    if (isSelectedToday && activeOrNext.status === 'happening_now' && liveSchedule.currentClass) {
      return `You have ${todayClasses.length} class${todayClasses.length === 1 ? '' : 'es'} today. In progress now: ${liveSchedule.currentClass.courseName} (${liveSchedule.currentClass.remainingMinutes} min remaining).`;
    }
    if (isSelectedToday && activeOrNext.status === 'upcoming_today' && liveSchedule.nextTodayClass) {
      return `You have ${todayClasses.length} class${todayClasses.length === 1 ? '' : 'es'} today. Next class: ${liveSchedule.nextTodayClass.courseName} ${activeOrNext.countdownText}.`;
    }
    if (isSelectedToday && liveSchedule.allClassesCompleted) {
      return `You're done with classes today! Time to focus on your assignments${radarAssignments[0] ? ` — ${radarAssignments[0].title} is due ${radarAssignments[0].diffDays === 0 ? 'today' : radarAssignments[0].diffDays === 1 ? 'tomorrow' : `in ${radarAssignments[0].diffDays} days`}` : ''}.`;
    }
    return `You have ${todayClasses.length} class${todayClasses.length === 1 ? '' : 'es'} scheduled ${dayLabel}.`;
  })();

  // Filtered exams for current mode or all upcoming exams
  const modeExams = exams
    .map(e => {
      const exDate = new Date(e.date);
      const exMidnight = new Date(exDate);
      exMidnight.setHours(0, 0, 0, 0);
      const diffDays = Math.round((exMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
      const course = courses.find(c => c.id === e.courseId);
      return {
        ...e,
        diffDays,
        courseCode: course?.code || 'Exam',
        courseName: course?.name || '',
        courseColor: course?.color || '#d97706'
      };
    })
    .filter(e => {
      if (activeAcademicMode === 'midterm') {
        if (e.examType && e.examType !== 'midterm') return false;
      } else if (activeAcademicMode === 'final') {
        if (e.examType && e.examType !== 'final') return false;
      }
      return e.diffDays >= -1;
    })
    .sort((a, b) => a.diffDays - b.diffDays);

  const todayExams = modeExams.filter(e => e.date === todayStr || e.diffDays === 0);

  // What should I do now
  const recommendation = getWhatShouldIDoNow(timeWindow);

  // Daily Review stats
  const completedTasksCount = tasks.filter(t => t.completed).length;

  const avatarInputRef = React.useRef<HTMLInputElement>(null);

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 200;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        updateUserProfile({ avatarUrl: dataUrl });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const nextAssessments = upcomingExams.slice(0, 4).map(ex => {
    const exDate = new Date(`${ex.date.slice(0, 10)}T12:00:00`);
    const exMid = new Date(exDate);
    exMid.setHours(0, 0, 0, 0);
    const diffDays = Math.round((exMid.getTime() - todayMidnight.getTime()) / 86400000);
    const course = courses.find(c => c.id === ex.courseId);
    return {
      ...ex,
      diffDays,
      courseCode: course?.name || course?.code || 'Exam',
      courseColor: course?.color || '#d97706'
    };
  });

  const userInitials = (user?.name || 'Student')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase())
    .join('') || 'S';

  const formattedDateLabel = targetDateObj.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  });

  return (
    <div className="px-5 py-7 sm:px-10 sm:py-9 max-w-6xl mx-auto space-y-8">
      {/* Daily Arabic Bible Verse & Calm Motivation Sanctuary */}
      <DailySanctuaryHeader date={targetDateObj} />

      {/* Editorial Greeting with Personal Uploadable Avatar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => avatarInputRef.current?.click()}
            className="group relative w-14 h-14 rounded-full overflow-hidden shrink-0 ring-1 ring-slate-200 dark:ring-slate-700 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center font-semibold text-sm transition-opacity"
            title="Click to upload your own avatar photo"
          >
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt={user.name || 'Avatar'} className="w-full h-full object-cover" />
            ) : (
              <span>{userInitials}</span>
            )}
            <span className="absolute inset-0 bg-slate-950/55 text-white text-[9px] font-medium opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
              Change
            </span>
          </button>

          <div className="space-y-0.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-medium">
              {formattedDateLabel}
            </div>
            <h1
              className="text-2xl sm:text-3xl font-medium text-slate-900 dark:text-slate-100 tracking-tight"
              style={{ fontFamily: "'Newsreader', Georgia, serif" }}
            >
              {timeGreeting}, {user?.name || 'Student'}.
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl">
              {dynamicHeadline}
            </p>
          </div>
        </div>

        {/* Single calm primary Focus button + quiet mode switcher */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => startFocusTimer(25)}
            className="px-4 py-2 text-xs font-medium rounded-full bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:opacity-90 flex items-center gap-1.5 transition-opacity"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Start 25m Focus</span>
          </button>
          <button
            onClick={() => setIsSyncModalOpen(true)}
            className="p-2 text-xs rounded-full text-slate-400 hover:text-slate-800 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Sync with Phone or Tablet"
          >
            <Smartphone className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Calm Visual Analytics: Task Completion Ring + Tabular Metrics + 7-Day Focus Rhythm */}
      <CalmAnalyticsStrip
        tasks={tasks}
        focusSessions={focusSessions}
        dueCourseworkCount={dueSoonAssignments.length}
        dueFlashcardsCount={dueFlashcards.length}
        upcomingExamsCount={upcomingExams.length}
        onNavigate={view => setActiveView(view)}
      />

      {/* Quiet Academic Mode Strip (minimal hairline pill bar) */}
      <div className="flex flex-wrap items-center justify-between gap-3 -mt-3">
        <span className="text-[11px] text-slate-400 dark:text-slate-500">
          Academic mode: <strong className="font-medium text-slate-600 dark:text-slate-300 capitalize">{activeAcademicMode}</strong>
        </span>
        <div className="flex items-center gap-1 flex-wrap">
          {([
            { id: 'auto', label: 'Auto' },
            { id: 'normal', label: 'Semester' },
            { id: 'midterm', label: 'Midterms' },
            { id: 'final', label: 'Finals' }
          ] as const).map(opt => (
            <button
              key={opt.id}
              onClick={() => updateAcademicConfig({ modePreference: opt.id })}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                academicConfig.modePreference === opt.id
                  ? activeAcademicMode === 'midterm'
                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100'
                    : activeAcademicMode === 'final'
                      ? 'bg-rose-100 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100'
                      : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              {opt.label}
            </button>
          ))}
          <button
            onClick={() => setActiveView('settings')}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
            title="Configure Academic Calendar & Exam Period Dates"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Coming Up Next: Upcoming Exams & Quizzes (past exams excluded) */}
      {nextAssessments.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] uppercase tracking-wider font-medium text-slate-400 dark:text-slate-500">
              Coming Up Next · Exams &amp; Quizzes
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('exams')}
              className="text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
            >
              View all ({upcomingExams.length}) →
            </button>
          </div>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 border-y border-slate-200/70 dark:border-slate-800/70">
            {nextAssessments.map(ex => {
              const countdown =
                ex.diffDays === 0
                  ? 'Today'
                  : ex.diffDays === 1
                    ? 'Tomorrow'
                    : `In ${ex.diffDays} days`;
              const typeTag = ex.examType === 'quiz' ? 'Quiz' : ex.examType === 'midterm' ? 'Midterm' : 'Exam';
              return (
                <div
                  key={ex.id}
                  onClick={() => setActiveView('exams')}
                  className="py-3 flex items-center justify-between gap-4 cursor-pointer group hover:bg-slate-50/70 dark:hover:bg-slate-900/40 px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: ex.courseColor }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {ex.name}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {ex.courseCode} · {typeTag}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500">
                        {new Date(`${ex.date.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric'
                        })}
                        {ex.startTime ? ` · ${ex.startTime}` : ''}
                        {ex.room ? ` · ${ex.room}` : ''}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-mono tabular-nums shrink-0 ${
                      ex.diffDays <= 2
                        ? 'text-amber-700 dark:text-amber-300 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {countdown}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Onboarding Guide Card when Workspace is Fresh / Empty */}
      {courses.length === 0 && (
        <div className="p-5 sm:p-6 rounded-3xl bg-slate-50/80 dark:bg-slate-900/60 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-300 text-[11px] font-semibold">
                <Sparkles className="w-3 h-3" />
                <span>Quick Start</span>
              </div>
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                Set up your semester in a few calm steps
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-2xl">
                Chat with Ask AI to build your timetable automatically, or add your courses and deadlines manually whenever you’re ready.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setIsAiDrawerOpen(true)}
              className="py-2 px-4 text-xs font-medium rounded-full bg-blue-600 text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Set up with Ask AI</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('courses')}
              className="py-2 px-4 text-xs font-medium rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Courses</span>
            </button>
            <button
              type="button"
              onClick={() => openQuickCreate('task')}
              className="py-2 px-4 text-xs font-medium rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add First Task</span>
            </button>
          </div>
        </div>
      )}

      {/* ACADEMIC RADAR: Collapses to a calm 1-line strip when all clear, expands gently when deadlines exist */}
      {radarAssignments.length === 0 && radarExams.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              <strong className="font-medium text-slate-800 dark:text-slate-100">All clear this week</strong> — no urgent assignments or exams on the horizon.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => openQuickCreate('assignment')}
              className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              + Assignment
            </button>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <button
              onClick={() => openQuickCreate('exam')}
              className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              + Exam
            </button>
          </div>
        </div>
      ) : (
      <div className="p-5 sm:p-6 rounded-3xl bg-white/75 dark:bg-slate-900/60 border border-slate-200/50 dark:border-slate-800/60 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  Academic Radar: Imminent Deadlines & Exam Alert
                </h2>
                {radarAssignments.length + radarExams.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 text-[10px] font-bold">
                    {radarAssignments.length + radarExams.length} urgent
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Active alerts for assignments due in the next 7 days and exams approaching in the next 14 days.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 self-start sm:self-auto">
            <button
              onClick={() => openQuickCreate('assignment')}
              className="px-2.5 py-1 text-[11px] font-semibold rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>Assignment</span>
            </button>
            <button
              onClick={() => openQuickCreate('exam')}
              className="px-2.5 py-1 text-[11px] font-semibold rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>Exam</span>
            </button>
          </div>
        </div>

        {/* Radar Content Grid */}
        {radarAssignments.length === 0 && radarExams.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  All Clear! No urgent deadlines or near exams.
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  You have 0 coursework items due in the next 7 days and 0 exams in the next 2 weeks. Great pacing!
                </p>
              </div>
            </div>

            <button
              onClick={() => openQuickCreate('assignment')}
              className="hidden sm:inline-flex px-3 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 shrink-0"
            >
              + Log New Deadline
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Column 1: Impending Deadlines */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 px-1">
                <span className="flex items-center gap-1.5">
                  <FileCheck2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>Assignments Due Soon ({radarAssignments.length})</span>
                </span>
                <button
                  onClick={() => setActiveView('assignments')}
                  className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  View All
                </button>
              </div>

              {radarAssignments.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>No assignment deadlines in the next 7 days.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {radarAssignments.map(asg => {
                    const isOverdue = asg.diffDays < 0;
                    const isToday = asg.diffDays === 0;
                    const isTomorrow = asg.diffDays === 1;

                    const countdownClass = isOverdue
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-200 dark:border-rose-900 font-bold'
                      : isToday
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-200 dark:border-amber-900 font-bold'
                      : isTomorrow
                      ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-900/60 font-semibold'
                      : 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-900/60';

                    const countdownText = isOverdue
                      ? `Overdue by ${Math.abs(asg.diffDays)}d`
                      : isToday
                      ? 'Due Today!'
                      : isTomorrow
                      ? 'Due Tomorrow'
                      : `Due in ${asg.diffDays} days`;

                    return (
                      <div
                        key={asg.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="px-1.5 py-0.2 rounded text-[10px] font-bold text-white shrink-0"
                              style={{ backgroundColor: asg.courseColor }}
                            >
                              {asg.courseCode}
                            </span>
                            <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">
                              {asg.title}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[10px] border shrink-0 ${countdownClass}`}>
                              {countdownText}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Due {new Date(asg.dueDate).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} at {asg.formattedTime}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                          <button
                            onClick={() => startFocusTimer(25, undefined, asg.courseId, 'Work on ' + asg.title)}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1 shadow-sm"
                            title="Start 25m Focus Session"
                          >
                            <Play className="w-3 h-3 text-emerald-600" />
                            <span>Focus</span>
                          </button>
                          <button
                            onClick={() => updateAssignment(asg.id, { status: 'completed' })}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1 shadow-sm"
                            title="Mark Assignment Complete"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Done</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Column 2: Approaching Exams */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 px-1">
                <span className="flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-600" />
                  <span>Approaching Exams (Next 14 Days) ({radarExams.length})</span>
                </span>
                <button
                  onClick={() => setActiveView('exams')}
                  className="text-[11px] text-amber-600 dark:text-amber-400 hover:underline font-medium"
                >
                  View Revision
                </button>
              </div>

              {radarExams.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>No exams scheduled in the next 14 days.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {radarExams.map(ex => {
                    const isUrgent = ex.diffDays <= 3;
                    const countdownBadgeClass = ex.diffDays === 0
                      ? 'bg-rose-500 text-white animate-pulse'
                      : ex.diffDays <= 3
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-900 font-bold'
                      : ex.diffDays <= 7
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-900 font-semibold'
                      : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700';

                    const countdownLabel = ex.diffDays === 0
                      ? 'Exam Today!'
                      : ex.diffDays === 1
                      ? 'Exam Tomorrow!'
                      : `In ${ex.diffDays} days`;

                    return (
                      <div
                        key={ex.id}
                        className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          isUrgent
                            ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800/60'
                            : 'bg-slate-50/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs text-slate-900 dark:text-slate-100">
                              {ex.name}
                            </span>
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
                              {ex.courseCode}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[10px] shrink-0 ${countdownBadgeClass}`}>
                              {countdownLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-amber-900 dark:text-amber-300 font-medium flex items-center gap-1">
                            <span>⚠️ Study Reminder: Exam date {new Date(ex.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                            {ex.room && <span>• Room: {ex.room}</span>}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                          <button
                            onClick={() => startFocusTimer(25, undefined, ex.courseId, 'Revision for ' + ex.name)}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1 shadow-sm"
                            title="Start 25m Exam Revision"
                          >
                            <Play className="w-3 h-3 text-emerald-600" />
                            <span>Revise</span>
                          </button>
                          <button
                            onClick={() => {
                              generateRevisionPlanForExam(ex.id);
                              setActiveView('exams');
                            }}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-600 text-white hover:bg-amber-700 flex items-center gap-1 shadow-sm"
                            title="Open AI Revision Plan"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Plan</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      )}

      {/* ENGINEERING & GITHUB COMMAND CENTER */}
      <GitHubDashboardWidget />

      {/* Main Grid: What Should I Do Now & Today's Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
        {/* Left Column: What Should I Do Now Recommendation Card (Span 2) */}
        <div className="lg:col-span-2 space-y-7">
          {/* "What Should I Do Now?" Card */}
          <div className="p-5 sm:p-6 rounded-3xl bg-white/75 dark:bg-slate-900/60 border border-slate-200/50 dark:border-slate-800/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 flex items-center justify-center">
                  <Brain className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    What should I do now?
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Deterministic ranking based on deadlines, exam proximity, and available time.
                  </p>
                </div>
              </div>

              {/* Time window selector */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md text-xs font-medium">
                {[15, 30, 45, 60, 90].map(mins => (
                  <button
                    key={mins}
                    onClick={() => setTimeWindow(mins)}
                    className={`px-2 py-0.5 rounded text-[11px] transition-colors ${
                      timeWindow === mins
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm font-semibold'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            {/* Recommendation Body */}
            {recommendation.topTask ? (
              <div className="pt-4 space-y-3">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                          Recommended Action
                        </span>
                        <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                          {recommendation.reason}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {recommendation.topTask.title}
                      </h3>
                      {recommendation.topTask.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {recommendation.topTask.description}
                        </p>
                      )}
                    </div>

                    <button
                      onClick={() => startFocusTimer(timeWindow, recommendation.topTask?.id, recommendation.topTask?.courseId)}
                      className="px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white flex items-center gap-1.5 shrink-0 shadow-sm"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Focus ({timeWindow}m)</span>
                    </button>
                  </div>
                </div>

                {/* Alternative Next Tasks */}
                {recommendation.alternatives.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                      Alternative Options ({recommendation.alternatives.length})
                    </span>
                    <div className="space-y-1">
                      {recommendation.alternatives.map(alt => (
                        <div
                          key={alt.id}
                          className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-xs border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-colors"
                        >
                          <span className="text-slate-700 dark:text-slate-300 truncate">
                            {alt.title}
                          </span>
                          <button
                            onClick={() => startFocusTimer(25, alt.id, alt.courseId)}
                            className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 ml-2 shrink-0 font-medium"
                          >
                            Start Focus
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="pt-6 pb-4 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  No pending study tasks in queue
                </div>
                <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                  Click <strong>Ask AI</strong> to set up courses or press <strong>Ctrl+T</strong> to create your first task.
                </p>
                <div className="pt-2 flex justify-center gap-2">
                  <button
                    onClick={() => setIsAiDrawerOpen(true)}
                    className="px-3 py-1 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
                  >
                    Ask AI (Ctrl+J)
                  </button>
                  <button
                    onClick={() => openQuickCreate('task')}
                    className="px-3 py-1 text-xs font-medium rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
                  >
                    + Add Task (Ctrl+T)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Plan My Day Table (Intelligent & Realistic AI Daily Planner) */}
          <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <Calendar className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Plan My Day — Intelligent Study Timetable
                  </h2>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900 font-semibold">
                    {activeAcademicMode === 'midterm'
                      ? 'Midterm Revision Mode'
                      : activeAcademicMode === 'final'
                      ? 'Finals Revision Mode'
                      : 'AI Conflict-Free Planner'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Respects class timetable, exam schedules, deadline weights, realistic breaks, and your AI memories.
                </p>
              </div>

              {/* Adaptive Daily Planning & Replan Controls */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => adaptDailyPlan('completed_early')}
                  className="px-2 py-1 text-[11px] font-medium rounded border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 flex items-center gap-1 transition-colors"
                  title="Finished a task early? Pull forward or suggest the next best task"
                >
                  <Zap className="w-3 h-3 text-emerald-600" />
                  <span>Done Early</span>
                </button>
                <button
                  onClick={() => adaptDailyPlan('missed_session')}
                  className="px-2 py-1 text-[11px] font-medium rounded border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 flex items-center gap-1 transition-colors"
                  title="Missed a study session? Reorganize remaining day around current time"
                >
                  <RotateCcw className="w-3 h-3 text-amber-600" />
                  <span>Missed Session</span>
                </button>
                <button
                  onClick={() => setShowAddBlockForm(prev => !prev)}
                  className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 flex items-center gap-1 transition-colors"
                  title="Manually add a block to today's plan"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Block</span>
                </button>
                <button
                  onClick={regenerateDailyPlan}
                  className="px-2.5 py-1 text-[11px] font-semibold rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 flex items-center gap-1 transition-colors"
                  title="Generate fresh intelligent plan for today"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Plan My Day</span>
                </button>
              </div>
            </div>

            {/* Memory Transparency Banner */}
            {(dailyPlan.explanation?.memoriesApplied && dailyPlan.explanation.memoriesApplied.length > 0) || aiMemories.length > 0 ? (
              <div className="p-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60 flex items-start justify-between gap-2 text-[11px]">
                <div className="flex items-start gap-2 text-blue-900 dark:text-blue-200">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Personalized using your preferences: </span>
                    <span className="text-blue-800 dark:text-blue-300">
                      {(dailyPlan.explanation?.memoriesApplied && dailyPlan.explanation.memoriesApplied.length > 0
                        ? dailyPlan.explanation.memoriesApplied
                        : aiMemories.slice(0, 3).map(m => m.fact)
                      ).join(' • ')}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setIsAiDrawerOpen(true)}
                  className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 hover:underline shrink-0"
                >
                  Edit Memory
                </button>
              </div>
            ) : null}

            {/* Manual Add Block Form */}
            {showAddBlockForm && (
              <form
                onSubmit={e => {
                  e.preventDefault();
                  if (!newBlockTitle.trim()) return;
                  addCustomDailyPlanBlock({
                    time: `${newBlockStart} - ${newBlockEnd}`,
                    startTime: newBlockStart,
                    endTime: newBlockEnd,
                    title: newBlockTitle.trim(),
                    type: newBlockType,
                    completed: false,
                    reason: 'Manually added by you'
                  });
                  setNewBlockTitle('');
                  setShowAddBlockForm(false);
                }}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
                  <span>Add Custom Schedule Block</span>
                  <button type="button" onClick={() => setShowAddBlockForm(false)} className="text-slate-400 hover:text-slate-600">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Activity or study topic..."
                    value={newBlockTitle}
                    onChange={e => setNewBlockTitle(e.target.value)}
                    className="sm:col-span-2 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      type="time"
                      value={newBlockStart}
                      onChange={e => setNewBlockStart(e.target.value)}
                      className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                    <span className="text-slate-400">–</span>
                    <input
                      type="time"
                      value={newBlockEnd}
                      onChange={e => setNewBlockEnd(e.target.value)}
                      className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={newBlockType}
                      onChange={e => setNewBlockType(e.target.value as 'study' | 'review' | 'break' | 'class')}
                      className="flex-1 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="study">Study</option>
                      <option value="review">Revision</option>
                      <option value="break">Break</option>
                      <option value="class">Commitment</option>
                    </select>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </form>
            )}

            {dailyPlan.blocks.length === 0 ? (
              <div className="py-6 text-center space-y-2 text-xs text-slate-400">
                <p>No scheduled blocks yet. Click "Plan My Day" to generate a realistic, conflict-free schedule.</p>
                <button
                  onClick={regenerateDailyPlan}
                  className="px-3 py-1.5 rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold text-xs inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate Today's Plan</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 py-1">
                {dailyPlan.blocks.map((block, index) => {
                  const isEditingThis = editingBlockId === block.id;
                  return (
                    <div
                      key={block.id}
                      className={`py-2.5 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs rounded-md transition-colors group ${
                        block.completed ? 'opacity-50 bg-slate-50/40 dark:bg-slate-900/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        <button
                          onClick={() => toggleDailyPlanBlock(block.id)}
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 mt-0.5 sm:mt-0 shrink-0"
                          title={block.completed ? 'Mark incomplete' : 'Mark completed'}
                        >
                          <CheckCircle2 className={`w-4 h-4 ${block.completed ? 'text-emerald-600' : 'text-slate-300'}`} />
                        </button>

                        {isEditingThis ? (
                          <div className="flex flex-wrap items-center gap-2 flex-1">
                            <input
                              type="text"
                              value={editBlockTime}
                              onChange={e => setEditBlockTime(e.target.value)}
                              className="w-28 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-[11px]"
                              placeholder="09:00 - 10:00"
                            />
                            <input
                              type="text"
                              value={editBlockTitle}
                              onChange={e => setEditBlockTitle(e.target.value)}
                              className="flex-1 min-w-[160px] px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                updateDailyPlanBlock(block.id, {
                                  time: editBlockTime.trim() || block.time,
                                  title: editBlockTitle.trim() || block.title
                                });
                                setEditingBlockId(null);
                              }}
                              className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                              title="Save changes"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBlockId(null)}
                              className="p-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`font-semibold text-slate-900 dark:text-slate-100 ${block.completed ? 'line-through' : ''}`}>
                                {block.title}
                              </span>
                              {block.priority === 'critical' && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                                  Priority
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                              <span className="font-mono font-medium text-slate-600 dark:text-slate-400">{block.time}</span>
                              {block.reason && (
                                <>
                                  <span>•</span>
                                  <span className="text-slate-500 dark:text-slate-400 italic">{block.reason}</span>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                        {!block.completed && (block.type === 'study' || block.type === 'review') && (
                          <button
                            onClick={() => startFocusTimer(block.durationMinutes || 45, block.taskId, block.courseId, block.title)}
                            className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center gap-1"
                            title="Start Focus Timer for this block"
                          >
                            <Play className="w-2.5 h-2.5 text-emerald-600" />
                            <span>Focus</span>
                          </button>
                        )}

                        <span className={`px-2 py-0.5 rounded text-[10px] font-medium capitalize ${
                          block.type === 'class' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300' :
                          block.type === 'exam' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 font-bold' :
                          block.type === 'study' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' :
                          block.type === 'review' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300' :
                          'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}>
                          {block.type}
                        </span>

                        {/* Manual Reorder / Edit / Delete Controls */}
                        <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => moveDailyPlanBlock(block.id, 'up')}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                            title="Move earlier"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={index === dailyPlan.blocks.length - 1}
                            onClick={() => moveDailyPlanBlock(block.id, 'down')}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                            title="Move later"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBlockId(block.id);
                              setEditBlockTime(block.time);
                              setEditBlockTitle(block.title);
                            }}
                            className="p-1 rounded text-slate-400 hover:text-blue-600"
                            title="Edit time or title"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteDailyPlanBlock(block.id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600"
                            title="Remove from today's plan"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Plan Explanation Section (Why prioritized, Deadlines considered, What was postponed) */}
            {dailyPlan.explanation && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowExplanation(prev => !prev)}
                  className="w-full flex items-center justify-between text-left text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900"
                >
                  <span className="flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-blue-600" />
                    <span>Why this schedule was generated (AI Reasoning & Prioritization)</span>
                  </span>
                  <span className="text-[11px] text-blue-600 dark:text-blue-400">
                    {showExplanation ? 'Hide Details' : 'Show Details'}
                  </span>
                </button>

                {showExplanation && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-3 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="font-medium text-slate-800 dark:text-slate-200">
                      {dailyPlan.explanation.summary}
                    </div>
                    {dailyPlan.explanation.academicModeReason && (
                      <div className="p-2 rounded bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-amber-900 dark:text-amber-200">
                        <strong>Academic Period Rule:</strong> {dailyPlan.explanation.academicModeReason}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {dailyPlan.explanation.prioritizationReasons.length > 0 && (
                        <div className="space-y-1">
                          <div className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-[10px]">
                            Why Tasks Were Prioritized
                          </div>
                          <ul className="list-disc list-inside space-y-0.5 text-slate-600 dark:text-slate-400">
                            {dailyPlan.explanation.prioritizationReasons.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {dailyPlan.explanation.deadlinesConsidered.length > 0 && (
                        <div className="space-y-1">
                          <div className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-[10px]">
                            Deadlines & Exams Influencing Plan
                          </div>
                          <ul className="list-disc list-inside space-y-0.5 text-slate-600 dark:text-slate-400">
                            {dailyPlan.explanation.deadlinesConsidered.map((d, i) => (
                              <li key={i}>{d}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {dailyPlan.explanation.postponedItems.length > 0 && (
                      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-1">
                        <div className="font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider text-[10px]">
                          Postponed to Prevent Daily Overload ({dailyPlan.explanation.postponedItems.length})
                        </div>
                        <ul className="list-disc list-inside space-y-0.5 text-slate-600 dark:text-slate-400">
                          {dailyPlan.explanation.postponedItems.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Mode-Aware Schedule (Midterm/Final Examination Hub OR Normal Classes) & Daily Review */}
        <div className="space-y-6">
          {isExamMode ? (
            <>
              {/* MIDTERM / FINAL EXAMINATION MODE SCHEDULE CARD */}
              <div className={`p-4 sm:p-5 rounded-xl border shadow-sm space-y-3 ${
                activeAcademicMode === 'midterm'
                  ? 'border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900'
                  : 'border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900'
              }`}>
                <div className="flex items-center justify-between">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                    activeAcademicMode === 'midterm'
                      ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                      : 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300'
                  }`}>
                    {activeAcademicMode === 'midterm' ? 'Midterm Week Active' : 'Final Exam Period Active'}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    Regular Classes Suspended
                  </span>
                </div>

                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {todayExams.length > 0
                      ? `Today's Examination Schedule (${todayExams.length})`
                      : activeAcademicMode === 'midterm'
                      ? 'Midterm Examination Timetable'
                      : 'Final Examination Timetable'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Weekly lectures are paused during this period and will automatically return when the exam period ends.
                  </p>
                </div>

                {/* Today's Exams Highlight */}
                {todayExams.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {todayExams.map(ex => (
                      <div
                        key={ex.id}
                        className="p-3 rounded-lg border-2 border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white uppercase">
                            Exam Today • {ex.startTime || '09:00'} – {ex.endTime || '11:00'}
                          </span>
                          <span className="text-[11px] font-mono font-bold text-rose-800 dark:text-rose-300">
                            {ex.courseCode}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {ex.name}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2 flex-wrap">
                          <span>📍 {ex.room || 'Main Exam Hall'}</span>
                          {ex.building && <span>• {ex.building}</span>}
                          {ex.instructions && <span>• Note: {ex.instructions}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Complete Midterm / Final Exam Schedule List */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <span>Scheduled Examinations ({modeExams.length})</span>
                    <button
                      onClick={() => openQuickCreate('exam')}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-semibold normal-case"
                    >
                      + Add Exam
                    </button>
                  </div>

                  {modeExams.length === 0 ? (
                    <div className="p-4 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
                      <Award className="w-6 h-6 text-amber-500 mx-auto" />
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        No {activeAcademicMode === 'midterm' ? 'Midterm' : 'Final'} Exams Logged Yet
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Add your exam dates, times, rooms, and instructions so the AI planner can build your revision schedule.
                      </p>
                      <button
                        onClick={() => openQuickCreate('exam')}
                        className="px-3 py-1.5 rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-semibold"
                      >
                        + Add {activeAcademicMode === 'midterm' ? 'Midterm' : 'Final'} Exam
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                      {modeExams.map(ex => (
                        <div
                          key={ex.id}
                          onClick={() => setActiveView('exams')}
                          className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-amber-400 transition-colors cursor-pointer space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: ex.courseColor }}
                              />
                              <span className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                                {ex.courseCode}: {ex.name}
                              </span>
                            </div>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              ex.diffDays === 0
                                ? 'bg-rose-600 text-white'
                                : ex.diffDays === 1
                                ? 'bg-amber-500 text-white'
                                : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                            }`}>
                              {ex.diffDays === 0 ? 'Today' : ex.diffDays === 1 ? 'Tomorrow' : `In ${ex.diffDays}d`}
                            </span>
                          </div>

                          <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono flex items-center justify-between">
                            <span>{new Date(ex.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                            <span>{ex.startTime || '09:00'} – {ex.endTime || '11:00'}</span>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span className="flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate">{ex.room || 'Exam Hall'}{ex.building ? ` (${ex.building})` : ''}</span>
                            </span>
                            <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                              Readiness: {ex.readinessPercent}%
                            </span>
                          </div>

                          {/* Course Preparation Progress Bar */}
                          <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                            <div
                              className="bg-emerald-600 h-full rounded-full transition-all"
                              style={{ width: `${ex.readinessPercent || 20}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Next Class Banner & Countdown (Normal Semester Mode) */}
              <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    {activeOrNext.status === 'happening_now'
                      ? 'Class In Progress'
                      : activeOrNext.status === 'all_completed'
                      ? "Today's Classes Complete"
                      : 'Next Scheduled Class'}
                  </div>

                  {/* Interactive Schedule Date Picker */}
                  <div className="flex items-center gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setSelectedDashboardDate(todayStr)}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                        isSelectedToday
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const tom = new Date();
                        tom.setDate(tom.getDate() + 1);
                        setSelectedDashboardDate(toLocalDateKey(tom));
                      }}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                        (() => {
                          const tom = new Date();
                          tom.setDate(tom.getDate() + 1);
                          return selectedDateStr === toLocalDateKey(tom);
                        })()
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      Tomorrow
                    </button>
                    <input
                      type="date"
                      value={selectedDateStr}
                      onChange={e => e.target.value && setSelectedDashboardDate(e.target.value)}
                      aria-label="Select schedule date"
                      className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[10px]"
                    />
                  </div>
                </div>

                {activeOrNext.status === 'all_completed' ? (
                  <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-2">
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-xs">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>You're done with classes today!</span>
                    </div>
                    <p className="text-[11px] text-emerald-800/80 dark:text-emerald-200/80 leading-relaxed">
                      Time to focus on your assignments and review tasks.
                      {activeOrNext.classItem && (
                        <> Next session: <strong>{activeOrNext.classItem.courseName}</strong> ({activeOrNext.classItem.isTomorrow ? 'Tomorrow' : activeOrNext.classItem.dayName} at {formatTime12h(activeOrNext.classItem.startTime)}).</>
                      )}
                    </p>
                  </div>
                ) : activeOrNext.classItem ? (
                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                        activeOrNext.status === 'happening_now'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 flex items-center gap-1.5'
                          : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                      }`}>
                        {activeOrNext.status === 'happening_now' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping inline-block" />
                        )}
                        {formatTime12h(activeOrNext.classItem.startTime)} – {formatTime12h(activeOrNext.classItem.endTime)}
                      </span>
                      <span className={`text-[10px] font-mono font-bold ${
                        activeOrNext.status === 'happening_now' ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'
                      }`}>
                        {activeOrNext.badgeLabel}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {activeOrNext.classItem.courseName}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                      {activeOrNext.classItem.courseCode} • {activeOrNext.classItem.location}
                    </p>
                    <div className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
                      {activeOrNext.subLabel}
                    </div>
                    <div className="pt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Lecturer: {activeOrNext.classItem.instructor}</span>
                      <button
                        onClick={() => navigateToCourse(activeOrNext.classItem!.courseId)}
                        className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5 font-medium"
                      >
                        <span>Open course</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
                    <Clock className="w-6 h-6 text-slate-300 dark:text-slate-700 mx-auto" />
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {isHolidayOrSuspendedToday
                        ? 'University Holiday / Classes Suspended'
                        : courses.length === 0
                        ? 'No courses added yet'
                        : `No classes scheduled on ${currentDayName}`}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {isHolidayOrSuspendedToday
                        ? suspensionReason
                        : courses.length === 0
                        ? 'Tell Ask AI what classes you have to build your timetable schedule.'
                        : 'Your timetable has no class meetings on this day. Use the time to get ahead on assignments.'}
                    </p>
                    {courses.length === 0 && (
                      <button
                        onClick={() => setIsAiDrawerOpen(true)}
                        className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                      >
                        Ask AI to add a course
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Today's Classes List */}
              <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                    {isSelectedToday ? "Today's Classes" : `${currentDayName}'s Classes`} ({todayClasses.length})
                  </h2>
                  <button
                    onClick={() => setActiveView('schedule')}
                    className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Full Timetable
                  </button>
                </div>

                {todayClasses.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-400">
                    {isHolidayOrSuspendedToday ? suspensionReason : `0 classes scheduled on ${currentDayName} (${selectedDateStr}).`}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {todayClasses.map((cls, idx) => (
                      <div
                        key={`${cls.courseId}_${cls.startTime}_${idx}`}
                        onClick={() => navigateToCourse(cls.courseId)}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1 cursor-pointer hover:border-blue-400 dark:hover:border-blue-600 transition-colors group"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cls.color }} />
                            <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 group-hover:text-blue-600 transition-colors truncate">
                              {cls.courseName}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">({cls.courseCode})</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {cls.status === 'in_progress' && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-semibold flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping inline-block" />
                                Live
                              </span>
                            )}
                            {cls.status === 'completed' && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono">
                                Done
                              </span>
                            )}
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono capitalize">
                              {cls.type}
                            </span>
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between font-mono pt-0.5">
                          <span>{formatTime12h(cls.startTime)} – {formatTime12h(cls.endTime)}</span>
                          <span className="truncate ml-2 font-sans">{cls.location}{cls.instructor ? ` • ${cls.instructor}` : ''}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Daily Review Card */}
          <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
              <TrendingUp className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <span>Daily Review Summary</span>
            </div>
            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex justify-between py-1 border-b border-slate-100 dark:divide-slate-800">
                <span>Completed Tasks</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{completedTasksCount} items</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span>Unfinished Backlog</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{openTasks.length} tasks</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span>Courses Enrolled</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{courses.length} courses</span>
              </div>
              <div className="flex justify-between py-1">
                <span>Study Workspace</span>
                <span className="font-semibold text-emerald-600">Active</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
