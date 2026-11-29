import React, { useState } from 'react';
import { BookOpen, RefreshCw, Sparkles } from 'lucide-react';
import { getDailyInspiration } from '../../../data/dailyInspiration';

interface DailySanctuaryHeaderProps {
  date?: Date;
}

export const DailySanctuaryHeader: React.FC<DailySanctuaryHeaderProps> = ({ date }) => {
  const [offset, setOffset] = useState(0);
  const { verse, quote } = getDailyInspiration(date || new Date(), offset);

  return (
    <section
      aria-label="Daily Arabic Bible Verse and Motivation"
      className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-50/75 via-stone-50/90 to-sky-50/60 dark:from-slate-900/90 dark:via-slate-900/75 dark:to-indigo-950/40 px-6 py-6 sm:px-8 sm:py-7 border border-amber-200/40 dark:border-slate-800/70"
    >
      {/* Subtle ambient glow */}
      <div className="pointer-events-none absolute -top-16 -right-16 w-56 h-56 rounded-full bg-amber-200/25 dark:bg-amber-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-16 -left-16 w-56 h-56 rounded-full bg-sky-200/25 dark:bg-indigo-500/10 blur-3xl" />

      <div className="relative space-y-5">
        {/* Top label & gentle refresh */}
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-[11px] font-medium text-amber-800/80 dark:text-amber-300/80">
            <BookOpen className="w-3.5 h-3.5" />
            <span>آية اليوم</span>
            <span className="text-amber-400 dark:text-amber-600">•</span>
            <span>{verse.themeAr}</span>
          </div>

          <button
            type="button"
            onClick={() => setOffset(o => o + 1)}
            className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
            title="Show another verse & reflection"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Another reflection</span>
          </button>
        </div>

        {/* Arabic Bible Verse (RTL) */}
        <div dir="rtl" className="text-right space-y-2">
          <p
            className="text-xl sm:text-2xl font-semibold text-slate-800 dark:text-slate-100 leading-loose tracking-normal"
            style={{ fontFamily: "'Amiri', 'Cairo', 'Tajawal', Georgia, serif" }}
          >
            «{verse.arabicText}»
          </p>
          <div className="flex items-center justify-end gap-2 text-xs font-medium text-amber-800/90 dark:text-amber-300/90">
            <span className="h-px w-8 bg-amber-300/70 dark:bg-amber-700/60" />
            <span>{verse.referenceAr}</span>
          </div>
        </div>

        {/* Whisper-thin divider */}
        <div className="h-px bg-gradient-to-r from-transparent via-stone-300/60 dark:via-slate-700/60 to-transparent" />

        {/* Daily Quote & Calm Encouragement */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-0.5">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs sm:text-sm italic text-slate-700 dark:text-slate-200 leading-relaxed">
              “{quote.text}”{' '}
              <span className="not-italic text-xs text-slate-500 dark:text-slate-400 font-medium">
                — {quote.author}
              </span>
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
              <span>{quote.encouragement}</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
