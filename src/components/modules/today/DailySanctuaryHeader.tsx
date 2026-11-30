import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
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
      className="group border-b border-slate-200/75 dark:border-slate-800/80 pb-6 space-y-4"
    >
      {/* Top quiet meta row */}
      <div className="flex items-center justify-between gap-3">
        <span
          dir="rtl"
          className="text-[11px] font-medium tracking-wide text-slate-400 dark:text-slate-500"
          style={{ fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}
        >
          آية اليوم · {verse.themeAr}
        </span>

        <button
          type="button"
          onClick={() => setOffset(o => o + 1)}
          className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 transition-colors"
          title="Read another daily verse"
        >
          <RefreshCw className="w-3 h-3" />
          <span>New verse</span>
        </button>
      </div>

      {/* Arabic Bible Verse — clean editorial RTL with hairline bar */}
      <div
        dir="rtl"
        className="text-right pr-4 border-r-2 border-amber-500/60 dark:border-amber-400/45 space-y-2"
      >
        <p
          className="text-lg sm:text-[21px] font-medium text-slate-800 dark:text-slate-100 leading-[1.95]"
          style={{ fontFamily: "'IBM Plex Sans Arabic', 'Segoe UI', sans-serif" }}
        >
          «{verse.arabicText}»
        </p>
        <div
          className="text-xs font-medium text-slate-500 dark:text-slate-400"
          style={{ fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}
        >
          — {verse.referenceAr}
        </div>
      </div>

      {/* Subtle Daily Quote & Reflection */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pt-1">
        <p
          className="text-[13px] sm:text-sm italic text-slate-600 dark:text-slate-300 leading-relaxed"
          style={{ fontFamily: "'Newsreader', Georgia, serif" }}
        >
          “{quote.text}”{' '}
          <span className="not-italic font-sans text-[11px] text-slate-400 dark:text-slate-500">
            — {quote.author}
          </span>
        </p>
        <p className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
          {quote.encouragement}
        </p>
      </div>
    </section>
  );
};
