import React, { useState, useEffect } from 'react';
import { useApp } from '../../../context/AppContext';
import {
  Sparkles,
  Timer,
  BarChart3,
  RotateCw,
  Play,
  Pause,
  Plus,
  BookOpen,
  CheckCircle2,
  TrendingUp,
  Brain,
  Keyboard,
  Award,
  Share2,
  Users,
  Mic,
  MicOff,
  Loader2
} from 'lucide-react';
import { Flashcard } from '../../../types';
import { createSharedStudyLink } from '../../../services/shareService';
import { evaluateFeynmanExplanation, FeynmanEvaluationResult } from '../../../services/feynmanService';
import { stripHtmlTags } from '../../../services/noteBlockService';

export const StudyHubView: React.FC = () => {
  const {
    user,
    flashcards,
    flashcardDecks,
    reviewFlashcard,
    addFlashcard,
    addFlashcardDeck,
    notes,
    files,
    courses,
    tasks,
    focusSessions,
    focusState,
    startFocusTimer,
    pauseFocusTimer,
    resumeFocusTimer,
    stopFocusTimer,
    addFocusMinutes
  } = useApp();

  const [activeTab, setActiveTab] = useState<'flashcards' | 'feynman' | 'timer' | 'insights'>('flashcards');
  const [shareToast, setShareToast] = useState<string | null>(null);

  // Feynman AI Concept Mastery State
  const [feynmanCourseId, setFeynmanCourseId] = useState<string>(courses[0]?.id || '');
  const [feynmanTopic, setFeynmanTopic] = useState<string>('');
  const [feynmanText, setFeynmanText] = useState<string>('');
  const [isFeynmanListening, setIsFeynmanListening] = useState(false);
  const [isGradingFeynman, setIsGradingFeynman] = useState(false);
  const [feynmanResult, setFeynmanResult] = useState<FeynmanEvaluationResult | null>(null);
  const [feynmanCardsMsg, setFeynmanCardsMsg] = useState<string | null>(null);

  const startFeynmanVoiceInput = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      alert('Speech recognition is supported in Chrome, Edge, and Safari.');
      return;
    }
    const rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = false;
    setIsFeynmanListening(true);
    rec.onresult = (e: any) => {
      const spoken = Array.from(e.results)
        .map((r: any) => r[0].transcript)
        .join(' ')
        .trim();
      setFeynmanText(prev => (prev ? `${prev} ${spoken}` : spoken));
    };
    rec.onerror = () => setIsFeynmanListening(false);
    rec.onend = () => setIsFeynmanListening(false);
    rec.start();
  };

  const handleEvaluateFeynman = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feynmanTopic.trim() || !feynmanText.trim()) return;
    setIsGradingFeynman(true);
    setFeynmanResult(null);
    setFeynmanCardsMsg(null);
    try {
      const courseObj = courses.find(c => c.id === feynmanCourseId);
      const refText = [
        ...notes.filter(n => !n.inTrash && (!feynmanCourseId || n.courseId === feynmanCourseId)).map(n => `${n.title}: ${stripHtmlTags(n.content).slice(0, 800)}`),
        ...files.filter(f => !feynmanCourseId || f.courseId === feynmanCourseId).map(f => `${f.name}: ${(f.rawText || f.summary || '').slice(0, 1200)}`)
      ].join('\n\n');
      const res = await evaluateFeynmanExplanation({
        topic: feynmanTopic.trim(),
        studentExplanation: feynmanText.trim(),
        courseName: courseObj ? `${courseObj.code} ${courseObj.name}` : undefined,
        referenceMaterials: refText
      });
      setFeynmanResult(res);
    } finally {
      setIsGradingFeynman(false);
    }
  };

  // Flashcard review state
  const todayStr = new Date().toISOString().slice(0, 10);
  const dueCards = flashcards.filter(f => f.dueDate <= todayStr && !f.suspended);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [selectedDeckFilter, setSelectedDeckFilter] = useState<string>('all');

  const activeReviewCards = dueCards.filter(c => selectedDeckFilter === 'all' || c.deckId === selectedDeckFilter);
  const activeCard = activeReviewCards[currentCardIndex];

  // Custom Timer inputs
  const [customMinutes, setCustomMinutes] = useState(25);
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');

  // Keyboard shortcuts 1-4 & Space to flip (ignored while typing in form fields)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (activeTab !== 'flashcards' || !activeCard) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped(prev => !prev);
      } else if (isFlipped) {
        if (e.key === '1') handleGrade(1);
        else if (e.key === '2') handleGrade(2);
        else if (e.key === '3') handleGrade(3);
        else if (e.key === '4') handleGrade(4);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, activeCard, isFlipped]);

  const handleGrade = (grade: 1 | 2 | 3 | 4) => {
    if (!activeCard) return;
    reviewFlashcard(activeCard.id, grade);
    setIsFlipped(false);
    if (currentCardIndex >= activeReviewCards.length - 1) {
      setCurrentCardIndex(0);
    }
  };

  // Timer format
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const timerProgress = focusState.initialDuration > 0
    ? ((focusState.initialDuration - focusState.timeLeft) / focusState.initialDuration) * 100
    : 0;

  // Real Study Insights computed from actual focusSessions & flashcards
  const totalFocusMinutes = focusSessions.reduce((acc, s) => acc + (Number(s.actualMinutes) || 0), 0);
  const focusByDay = new Map<string, number>();
  focusSessions.forEach(s => {
    const key = (s.timestamp || '').slice(0, 10);
    if (key) focusByDay.set(key, (focusByDay.get(key) || 0) + (Number(s.actualMinutes) || 0));
  });

  let streakDays = 0;
  for (let offset = 0; offset < 365; offset++) {
    const d = new Date(Date.now() - offset * 86400 * 1000).toISOString().slice(0, 10);
    if ((focusByDay.get(d) || 0) > 0) {
      streakDays++;
    } else if (offset > 0) {
      break;
    }
  }

  const reviewedCards = flashcards.filter(c => (c.repetitions || 0) > 0 || (c.intervalDays || 0) > 1);
  const retainedCards = reviewedCards.filter(c => (c.easeFactor || 2.5) >= 2.0 && (c.intervalDays || 0) >= 1);
  const retentionRate =
    reviewedCards.length > 0 ? Math.round((retainedCards.length / reviewedCards.length) * 100) : 0;

  const past14Days = Array.from({ length: 14 }).map((_, i) => {
    const d = new Date(Date.now() - (13 - i) * 86400 * 1000);
    const dayKey = d.toISOString().slice(0, 10);
    const dayLabel = d.toLocaleDateString([], { weekday: 'narrow' });
    const minutes = focusByDay.get(dayKey) || 0;
    return { dayLabel, minutes };
  });

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Study Hub: Flashcards, Focus & Analytics
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            SM-2 spaced repetition flashcards, customizable Pomodoro focus sessions, and 14-day study retention insights.
          </p>
        </div>

        {/* Tab switchers */}
        <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-md text-xs font-medium">
          <button
            onClick={() => setActiveTab('flashcards')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 transition-colors ${
              activeTab === 'flashcards'
                ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-slate-100 font-semibold'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            <span>Spaced Flashcards ({dueCards.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('feynman')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 transition-colors ${
              activeTab === 'feynman'
                ? 'bg-white dark:bg-slate-900 shadow-sm text-violet-700 dark:text-violet-300 font-semibold'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Brain className="w-3.5 h-3.5 text-violet-600" />
            <span>Feynman AI Tutor</span>
          </button>
          <button
            onClick={() => setActiveTab('timer')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 transition-colors ${
              activeTab === 'timer'
                ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-slate-100 font-semibold'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Timer className="w-3.5 h-3.5 text-emerald-600" />
            <span>Focus Timer</span>
          </button>
          <button
            onClick={() => setActiveTab('insights')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 transition-colors ${
              activeTab === 'insights'
                ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-slate-100 font-semibold'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-amber-600" />
            <span>Study Insights</span>
          </button>
        </div>
      </div>

      {/* TAB 1: FLASHCARDS (SM-2) */}
      {activeTab === 'flashcards' && (
        <div className="space-y-6">
          {/* Deck selector */}
          <div className="flex items-center justify-between text-xs pb-1 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="text-slate-400 font-medium">Decks:</span>
              <button
                onClick={() => { setSelectedDeckFilter('all'); setCurrentCardIndex(0); }}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  selectedDeckFilter === 'all'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                All Decks ({dueCards.length} due)
              </button>
              {flashcardDecks.map(deck => {
                const count = flashcards.filter(f => f.deckId === deck.id && f.dueDate <= todayStr).length;
                return (
                  <button
                    key={deck.id}
                    onClick={() => { setSelectedDeckFilter(deck.id); setCurrentCardIndex(0); }}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      selectedDeckFilter === deck.id
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {deck.name} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const targetDeck =
                    selectedDeckFilter !== 'all'
                      ? flashcardDecks.find(d => d.id === selectedDeckFilter)
                      : flashcardDecks[0];
                  const deckCards = (targetDeck
                    ? flashcards.filter(f => f.deckId === targetDeck.id)
                    : flashcards
                  ).slice(0, 60);
                  if (deckCards.length === 0) {
                    setShareToast('Create at least 1 flashcard first before sharing.');
                    return;
                  }
                  const res = await createSharedStudyLink({
                    itemType: 'deck',
                    title: targetDeck?.name || 'Study Flashcard Deck',
                    authorName: user?.name || 'Classmate',
                    deck: {
                      name: targetDeck?.name || 'Shared Flashcards',
                      tag: targetDeck?.tag,
                      cards: deckCards.map(c => ({ question: c.question, answer: c.answer, citation: c.citation }))
                    }
                  });
                  try {
                    await navigator.clipboard.writeText(res.shareUrl);
                  } catch { }
                  setShareToast(`Copied deck share link (${res.shareId})!`);
                  setTimeout(() => setShareToast(null), 4000);
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1"
              >
                <Share2 className="w-3 h-3 text-indigo-600" />
                <span>Share Deck</span>
              </button>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('nook:open-shared-room'))}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1"
              >
                <Users className="w-3 h-3 text-emerald-600" />
                <span>Study Room</span>
              </button>
              <div className="flex items-center gap-1 text-[11px] text-slate-400 hidden md:flex">
                <Keyboard className="w-3.5 h-3.5" />
                <span>Space to flip • 1-4 to grade</span>
              </div>
            </div>
          </div>

          {shareToast && (
            <div className="px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              ✓ {shareToast}
            </div>
          )}

          {/* Flip Card Review Interface */}
          {activeCard ? (
            <div className="max-w-2xl mx-auto space-y-4">
              <div
                onClick={() => setIsFlipped(!isFlipped)}
                className="min-h-[280px] p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md cursor-pointer hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between select-none"
              >
                <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
                  <span>Card {currentCardIndex + 1} of {activeReviewCards.length}</span>
                  <span>{isFlipped ? 'Answer (Click to flip)' : 'Question (Click or press Space)'}</span>
                </div>

                <div className="py-8 text-center">
                  {!isFlipped ? (
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
                      {activeCard.question}
                    </h3>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-base sm:text-lg font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                        {activeCard.answer}
                      </p>
                      {activeCard.citation && (
                        <div className="text-xs text-blue-600 dark:text-blue-400 font-mono italic">
                          Citation: {activeCard.citation.file} • {activeCard.citation.pageOrSlide}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="text-center text-xs text-slate-400">
                  {!isFlipped ? 'Click card or press Space to reveal answer' : 'Grade your recall ease below:'}
                </div>
              </div>

              {/* SM-2 Grading Buttons (Only visible on flip) */}
              {isFlipped && (
                <div className="grid grid-cols-4 gap-2 sm:gap-3 text-xs">
                  <button
                    onClick={() => handleGrade(1)}
                    className="p-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200 hover:bg-rose-100 font-medium text-center"
                  >
                    <div className="font-bold">Again (1)</div>
                    <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">&lt; 10 mins</div>
                  </button>
                  <button
                    onClick={() => handleGrade(2)}
                    className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 hover:bg-amber-100 font-medium text-center"
                  >
                    <div className="font-bold">Hard (2)</div>
                    <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">1 day</div>
                  </button>
                  <button
                    onClick={() => handleGrade(3)}
                    className="p-3 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200 hover:bg-blue-100 font-medium text-center"
                  >
                    <div className="font-bold">Good (3)</div>
                    <div className="text-[10px] text-blue-600 dark:text-blue-400 mt-0.5">3 days</div>
                  </button>
                  <button
                    onClick={() => handleGrade(4)}
                    className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 hover:bg-emerald-100 font-medium text-center"
                  >
                    <div className="font-bold">Easy (4)</div>
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">6 days</div>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-md mx-auto text-center py-12 space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                You're all caught up for today!
              </h3>
              <p className="text-xs text-slate-500">
                No more flashcards due right now under the SM-2 algorithm. You can create more cards from lecture notes or diagnostic tests anytime.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FOCUS TIMER */}
      {activeTab === 'timer' && (
        <div className="max-w-xl mx-auto space-y-6">
          <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm text-center space-y-6">
            {/* Circular Progress & Countdown */}
            <div className="relative w-56 h-56 mx-auto flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  className="stroke-slate-100 dark:stroke-slate-800"
                  strokeWidth="6"
                  fill="none"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  className="stroke-emerald-600 transition-all duration-300"
                  strokeWidth="6"
                  strokeDasharray="276"
                  strokeDashoffset={276 - (276 * timerProgress) / 100}
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-4xl font-mono font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                  {formatTime(focusState.timeLeft)}
                </span>
                <span className="text-xs text-slate-400 mt-1 font-medium">
                  {focusState.label || 'Deep Study Session'}
                </span>
              </div>
            </div>

            {/* Timer Controls */}
            <div className="flex items-center justify-center gap-3">
              {!focusState.isRunning ? (
                <button
                  onClick={resumeFocusTimer}
                  className="px-6 py-2.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold hover:bg-slate-800 flex items-center gap-2 shadow-sm text-xs"
                >
                  <Play className="w-4 h-4" />
                  <span>Resume Focus</span>
                </button>
              ) : (
                <button
                  onClick={pauseFocusTimer}
                  className="px-6 py-2.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold hover:bg-slate-800 flex items-center gap-2 shadow-sm text-xs"
                >
                  <Pause className="w-4 h-4" />
                  <span>Pause Timer</span>
                </button>
              )}

              <button
                onClick={() => addFocusMinutes(5)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 text-xs font-medium"
              >
                +5 Mins
              </button>

              <button
                onClick={stopFocusTimer}
                className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:bg-slate-50 text-xs font-medium"
              >
                End Session
              </button>
            </div>

            {/* Quick Presets & Task linking */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 font-medium">Duration:</span>
                {[15, 25, 45, 60].map(mins => (
                  <button
                    key={mins}
                    onClick={() => startFocusTimer(mins, selectedTaskId || undefined)}
                    className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-medium"
                  >
                    {mins}m
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <span className="text-slate-400 font-medium">Link Task:</span>
                <select
                  value={selectedTaskId}
                  onChange={e => setSelectedTaskId(e.target.value)}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs focus:outline-none max-w-[180px] truncate"
                >
                  <option value="">None (General Focus)</option>
                  {tasks.filter(t => !t.completed).map(t => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: STUDY INSIGHTS */}
      {activeTab === 'insights' && (
        <div className="space-y-6">
          {/* Top 3 Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-1">
              <div className="text-xs text-slate-400 font-medium">Total Focus Recorded</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {totalFocusMinutes} mins
              </div>
              <span className="text-[11px] text-emerald-600 font-medium">Across {focusSessions.length} logged sessions</span>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-1">
              <div className="text-xs text-slate-400 font-medium">Study Streak</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {streakDays} Days 🔥
              </div>
              <span className="text-[11px] text-slate-400">Consistent daily study logged</span>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-1">
              <div className="text-xs text-slate-400 font-medium">Flashcard Retention Rate</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {retentionRate}%
              </div>
              <span className="text-[11px] text-blue-600 font-medium">SM-2 memory consolidation</span>
            </div>
          </div>

          {/* 14-Day Focus Chart */}
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                14-Day Focus Minutes Breakdown
              </h3>
              <span className="text-xs text-slate-400 font-mono">Daily target: 60m</span>
            </div>

            <div className="flex items-end gap-2 h-44 pt-4 border-b border-slate-100 dark:border-slate-800">
              {past14Days.map((d, i) => {
                const heightPercent = Math.min((d.minutes / 100) * 100, 100);
                return (
                  <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
                    <div
                      className="w-full bg-slate-900 dark:bg-slate-100 rounded-t-sm transition-all group-hover:bg-blue-600"
                      style={{ height: `${heightPercent}%` }}
                    />
                    <span className="text-[10px] text-slate-400 font-mono">{d.dayLabel}</span>

                    {/* Tooltip */}
                    <div className="absolute bottom-full mb-1 hidden group-hover:block px-1.5 py-0.5 rounded bg-slate-800 text-white text-[10px] font-mono whitespace-nowrap z-10">
                      {d.minutes} mins
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* AI Weekly Review */}
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
              <Brain className="w-4 h-4 text-blue-600" />
              <span>AI Weekly Academic Review</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              {user?.name || 'Student'}, you have logged <strong>{totalFocusMinutes} total focus minutes</strong> across{' '}
              <strong>{focusSessions.length} deep-work session(s)</strong> with{' '}
              <strong>{flashcards.length} spaced-repetition flashcards</strong> across{' '}
              <strong>{courses.filter(c => !c.isArchived).length} active courses</strong>. Try teaching a tough concept inside the{' '}
              <strong>Feynman AI Tutor</strong> tab to catch blind spots before exams!
            </p>
          </div>
        </div>
      )}

      {/* TAB 4: FEYNMAN CONCEPT MASTERY LOOP ("TEACH THE AI BACK") */}
      {activeTab === 'feynman' && (
        <div className="max-w-3xl mx-auto space-y-5">
          <div className="p-5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-bold uppercase tracking-wider">
              <Brain className="w-3 h-3" /> Feynman Concept Mastery Loop
            </div>
            <h2 className="text-base sm:text-lg font-bold">
              Teach a concept back in plain words — AI exposes gaps &amp; turns them into flashcards
            </h2>
            <p className="text-xs text-violet-100">
              If you can explain an algorithm, theorem, or system simply without hiding behind jargon, you truly own it.
            </p>
          </div>

          <form
            onSubmit={handleEvaluateFeynman}
            className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 shadow-sm"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Course Context (Optional)
                </label>
                <select
                  value={feynmanCourseId}
                  onChange={e => setFeynmanCourseId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="">All Courses</option>
                  {courses.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Concept / Topic to Teach Back
                </label>
                <input
                  type="text"
                  value={feynmanTopic}
                  onChange={e => setFeynmanTopic(e.target.value)}
                  placeholder="e.g. Dijkstra's Algorithm, TCP 3-Way Handshake, Normalization"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Explain it as if teaching a friend (speak or type)
                </label>
                <button
                  type="button"
                  onClick={startFeynmanVoiceInput}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                    isFeynmanListening
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {isFeynmanListening ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3 text-indigo-600" />}
                  <span>{isFeynmanListening ? 'Listening...' : 'Speak Explanation'}</span>
                </button>
              </div>
              <textarea
                rows={5}
                value={feynmanText}
                onChange={e => setFeynmanText(e.target.value)}
                placeholder="Start from the intuition: What problem does it solve? How does it work step by step? When can it fail?"
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs leading-relaxed"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isGradingFeynman || !feynmanTopic.trim() || !feynmanText.trim()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {isGradingFeynman ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{isGradingFeynman ? 'Analyzing Understanding...' : 'Grade My Explanation'}</span>
              </button>
            </div>
          </form>

          {feynmanResult && (
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 shadow-sm text-xs">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40">
                  <div className="text-[11px] text-indigo-600 font-semibold">Overall Mastery</div>
                  <div className="text-2xl font-extrabold font-mono text-indigo-700 dark:text-indigo-200">
                    {feynmanResult.scorePercent}%
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40">
                  <div className="text-[11px] text-emerald-600 font-semibold">Accuracy</div>
                  <div className="text-2xl font-extrabold font-mono text-emerald-700 dark:text-emerald-200">
                    {feynmanResult.accuracyScore}%
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40">
                  <div className="text-[11px] text-sky-600 font-semibold">Clarity</div>
                  <div className="text-2xl font-extrabold font-mono text-sky-700 dark:text-sky-200">
                    {feynmanResult.clarityScore}%
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1">
                  <div className="font-bold text-emerald-800 dark:text-emerald-200">✓ What You Nailed</div>
                  <ul className="list-disc pl-4 space-y-1 text-emerald-900 dark:text-emerald-100">
                    {feynmanResult.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-1">
                  <div className="font-bold text-amber-800 dark:text-amber-200">⚠ Blind Spots &amp; Gaps</div>
                  <ul className="list-disc pl-4 space-y-1 text-amber-900 dark:text-amber-100">
                    {feynmanResult.missingOrWrong.length > 0 ? (
                      feynmanResult.missingOrWrong.map((m, i) => <li key={i}>{m}</li>)
                    ) : (
                      <li>No major conceptual gaps detected!</li>
                    )}
                  </ul>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="font-bold text-slate-900 dark:text-white mb-1">💡 Model Feynman Takeaway</div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {feynmanResult.simplifiedTakeaway}
                </p>
              </div>

              {feynmanResult.suggestedFlashcards.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">
                    Generated {feynmanResult.suggestedFlashcards.length} targeted flashcard(s) for your gaps
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const targetDeck =
                        flashcardDecks.find(d => d.courseId === feynmanCourseId) || flashcardDecks[0];
                      const deckId =
                        targetDeck?.id ||
                        addFlashcardDeck(`Feynman: ${feynmanTopic}`, feynmanCourseId || undefined, 'feynman');
                      feynmanResult.suggestedFlashcards.forEach(c => {
                        addFlashcard({
                          deckId,
                          courseId: feynmanCourseId || undefined,
                          question: c.question,
                          answer: c.answer,
                          citation: { file: `Feynman: ${feynmanTopic}`, pageOrSlide: 'Self-Explanation Gap' }
                        });
                      });
                      setFeynmanCardsMsg(
                        `Added ${feynmanResult.suggestedFlashcards.length} flashcard(s) to your Spaced Repetition queue!`
                      );
                    }}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                  >
                    + Save Gap Flashcards to Study Hub
                  </button>
                </div>
              )}

              {feynmanCardsMsg && (
                <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold">
                  ✓ {feynmanCardsMsg}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
