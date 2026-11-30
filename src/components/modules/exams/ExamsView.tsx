import React, { useState } from 'react';
import { useApp } from '../../../context/AppContext';
import {
  Award,
  Plus,
  Calendar,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  BookOpen,
  MapPin,
  Play,
  Edit3,
  Trash2,
  X,
  FileText,
  Settings,
  Building2,
  Globe,
  Loader2,
  Brain
} from 'lucide-react';
import { Exam, RevisionSession, ExamPeriodType } from '../../../types';
import { generateExamCramPack, PredictedExamPack } from '../../../services/examPredictorService';
import { parseHtmlOrMarkdownToBlocks, blocksToHtml } from '../../../services/noteBlockService';
import { PastPaperSimulatorModal } from './PastPaperSimulatorModal';

export const ExamsView: React.FC = () => {
  const {
    exams,
    courses,
    notes,
    files,
    quizzes,
    flashcardDecks,
    addNote,
    setNotesNavTarget,
    addExam,
    updateExam,
    deleteExam,
    generateRevisionPlanForExam,
    toggleRevisionSession,
    startFocusTimer,
    openQuickCreate,
    academicConfig,
    updateAcademicConfig,
    activeAcademicMode,
    setActiveView,
    addFlashcardDeck,
    addFlashcard
  } = useApp();

  const [isPastPaperOpen, setIsPastPaperOpen] = useState(false);

  const [cramPack, setCramPack] = useState<PredictedExamPack | null>(null);
  const [isPredictingExam, setIsPredictingExam] = useState(false);
  const [openModelIdx, setOpenModelIdx] = useState<number | null>(null);
  const [savedCramToast, setSavedCramToast] = useState<string | null>(null);

  const [examFilter, setExamFilter] = useState<'all' | 'midterm' | 'final' | 'quiz'>('all');
  const [showPastExams, setShowPastExams] = useState(false);
  const todayExamKey = new Date().toISOString().slice(0, 10);
  const upcomingOnlyExams = exams
    .filter(e => (e.date || '').slice(0, 10) >= todayExamKey)
    .sort((a, b) => a.date.localeCompare(b.date));
  const pastExamsCount = exams.length - upcomingOnlyExams.length;
  const visibleExamsBase = showPastExams ? exams : upcomingOnlyExams;

  const [selectedExamId, setSelectedExamId] = useState<string>(upcomingOnlyExams[0]?.id || exams[0]?.id || '');

  const filteredExams = visibleExamsBase.filter(e => {
    if (examFilter === 'all') return true;
    const type = e.examType || (e.name.toLowerCase().includes('midterm') ? 'midterm' : e.name.toLowerCase().includes('final') ? 'final' : 'final');
    return type === examFilter;
  });

  const selectedExam = filteredExams.find(e => e.id === selectedExamId) || visibleExamsBase.find(e => e.id === selectedExamId) || filteredExams[0] || visibleExamsBase[0];

  // Edit exam modal state
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [editName, setEditName] = useState('');
  const [editCourseId, setEditCourseId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editStartTime, setEditStartTime] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editRoom, setEditRoom] = useState('');
  const [editBuilding, setEditBuilding] = useState('');
  const [editCampus, setEditCampus] = useState('');
  const [editIsOnline, setEditIsOnline] = useState(false);
  const [editExamType, setEditExamType] = useState<ExamPeriodType>('final');
  const [editWeight, setEditWeight] = useState(25);
  const [editDescription, setEditDescription] = useState('');
  const [editInstructions, setEditInstructions] = useState('');

  const openEditModal = (exam: Exam, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingExam(exam);
    setEditName(exam.name);
    setEditCourseId(exam.courseId);
    setEditDate(exam.date);
    setEditStartTime(exam.startTime || '09:00');
    setEditEndTime(exam.endTime || '11:00');
    setEditRoom(exam.room || '');
    setEditBuilding(exam.building || '');
    setEditCampus(exam.campus || '');
    setEditIsOnline(Boolean(exam.isOnline));
    setEditExamType(exam.examType || (exam.name.toLowerCase().includes('midterm') ? 'midterm' : 'final'));
    setEditWeight(exam.weightPercentage || 25);
    setEditDescription(exam.description || '');
    setEditInstructions(exam.instructions || '');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExam) return;
    let durationMinutes = editingExam.durationMinutes || 120;
    if (editStartTime && editEndTime) {
      const [sh, sm] = editStartTime.split(':').map(Number);
      const [eh, em] = editEndTime.split(':').map(Number);
      if (!isNaN(sh) && !isNaN(eh)) {
        const diff = (eh * 60 + (em || 0)) - (sh * 60 + (sm || 0));
        if (diff > 0) durationMinutes = diff;
      }
    }
    updateExam(editingExam.id, {
      name: editName,
      courseId: editCourseId,
      date: editDate,
      startTime: editStartTime || undefined,
      endTime: editEndTime || undefined,
      durationMinutes,
      examType: editExamType,
      room: editRoom || undefined,
      building: editBuilding || undefined,
      campus: editCampus || undefined,
      isOnline: editIsOnline,
      weightPercentage: Number(editWeight) || 25,
      description: editDescription || undefined,
      instructions: editInstructions || undefined
    });
    setEditingExam(null);
  };

  const handleDeleteExam = (id: string, name: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (window.confirm(`Are you sure you want to remove the exam "${name}"?`)) {
      deleteExam(id);
      if (selectedExamId === id) {
        const remaining = exams.filter(ex => ex.id !== id);
        setSelectedExamId(remaining[0]?.id || '');
      }
    }
  };

  const getDaysRemaining = (examDateStr: string) => {
    const diffTime = new Date(examDateStr).getTime() - Date.now();
    return Math.ceil(diffTime / (86400 * 1000));
  };

  const formatExamTime = (start?: string, end?: string) => {
    if (!start && !end) return null;
    if (start && end) {
      const [sh, sm] = start.split(':').map(Number);
      const [eh, em] = end.split(':').map(Number);
      if (!isNaN(sh) && !isNaN(eh)) {
        const diffMin = (eh * 60 + (em || 0)) - (sh * 60 + (sm || 0));
        const durStr = diffMin > 0 ? ` (${Math.floor(diffMin / 60)}h${diffMin % 60 ? ` ${diffMin % 60}m` : ''})` : '';
        return `${start} – ${end}${durStr}`;
      }
      return `${start} – ${end}`;
    }
    return start || end;
  };

  const getUrgencyBadge = (days: number) => {
    if (days < 0) {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700">Past Exam</span>;
    } else if (days <= 3) {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 animate-pulse">{days} Days Left (Urgent)</span>;
    } else if (days <= 7) {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">{days} Days Left</span>;
    }
    return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">{days} Days Remaining</span>;
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Exams, Midterms & Final Revision Hub
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Configure Midterm Week & Final Examination periods, track exam locations & durations, and auto-build spaced revision schedules.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsPastPaperOpen(true)}
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-700 hover:to-amber-700 text-white flex items-center gap-1.5 shadow-sm"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Past-Paper Timer Mode</span>
          </button>
          <button
            onClick={() => setActiveView('settings')}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 shadow-sm"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Academic Period Dates</span>
          </button>
          <button
            onClick={() => openQuickCreate('exam')}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Midterm / Final Exam</span>
          </button>
        </div>
      </div>

      {/* Academic Period Quick Configuration & Mode Bar */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Active Academic Period:
              </span>
              <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                activeAcademicMode === 'midterm'
                  ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                  : activeAcademicMode === 'final'
                  ? 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300'
                  : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
              }`}>
                {activeAcademicMode === 'midterm'
                  ? 'Midterm Week (Regular Lectures Suspended)'
                  : activeAcademicMode === 'final'
                  ? 'Final Exam Period (Regular Lectures Suspended)'
                  : 'Normal Semester Teaching Weeks'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              During Midterm or Final Exam periods, regular weekly classes are temporarily suspended (never deleted) and automatically return when the period ends.
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              { id: 'auto', label: 'Auto (By Dates)' },
              { id: 'normal', label: 'Normal Mode' },
              { id: 'midterm', label: 'Midterm Mode' },
              { id: 'final', label: 'Final Exam Mode' }
            ] as const).map(m => (
              <button
                key={m.id}
                onClick={() => updateAcademicConfig({ modePreference: m.id })}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                  academicConfig.modePreference === m.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Inline Midterm & Final Period Date Pickers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <label className="block text-[10px] font-semibold text-amber-700 dark:text-amber-400 uppercase mb-1">
              Midterm Week Start
            </label>
            <input
              type="date"
              value={academicConfig.midtermStartDate || ''}
              onChange={e => updateAcademicConfig({ midtermStartDate: e.target.value || undefined })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-amber-700 dark:text-amber-400 uppercase mb-1">
              Midterm Week End
            </label>
            <input
              type="date"
              value={academicConfig.midtermEndDate || ''}
              onChange={e => updateAcademicConfig({ midtermEndDate: e.target.value || undefined })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-rose-700 dark:text-rose-400 uppercase mb-1">
              Final Exams Start
            </label>
            <input
              type="date"
              value={academicConfig.finalStartDate || ''}
              onChange={e => updateAcademicConfig({ finalStartDate: e.target.value || undefined })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-rose-700 dark:text-rose-400 uppercase mb-1">
              Final Exams End
            </label>
            <input
              type="date"
              value={academicConfig.finalEndDate || ''}
              onChange={e => updateAcademicConfig({ finalEndDate: e.target.value || undefined })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Filter Tabs (past exams excluded by default) */}
      {exams.length > 0 && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              { id: 'all', label: `All Exams (${visibleExamsBase.length})` },
              { id: 'midterm', label: `Midterms (${visibleExamsBase.filter(e => (e.examType || (e.name.toLowerCase().includes('midterm') ? 'midterm' : 'final')) === 'midterm').length})` },
              { id: 'final', label: `Finals (${visibleExamsBase.filter(e => (e.examType || (e.name.toLowerCase().includes('midterm') ? 'midterm' : 'final')) === 'final').length})` },
              { id: 'quiz', label: `Quizzes & Practicals (${visibleExamsBase.filter(e => e.examType === 'quiz').length})` }
            ] as const).map(tab => (
              <button
                key={tab.id}
                onClick={() => setExamFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  examFilter === tab.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {pastExamsCount > 0 && (
            <button
              type="button"
              onClick={() => setShowPastExams(p => !p)}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
            >
              {showPastExams ? 'Hide past exams' : `Show past exams (${pastExamsCount})`}
            </button>
          )}
        </div>
      )}

      {/* Empty State */}
      {exams.length === 0 && (
        <div className="p-12 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <Award className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-700" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">No Exams Scheduled</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Add your midterms, finals, or practical exams with start and end times, locations, and instructions to automatically sync them to your calendar and generate revision plans.
          </p>
          <button
            onClick={() => openQuickCreate('exam')}
            className="px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 inline-flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create First Exam</span>
          </button>
        </div>
      )}

      {/* Exam Cards Grid */}
      {filteredExams.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredExams.map(exam => {
            const course = courses.find(c => c.id === exam.courseId);
            const daysLeft = getDaysRemaining(exam.date);
            const isSelected = exam.id === selectedExam?.id;
            const timeFormatted = formatExamTime(exam.startTime, exam.endTime);
            const resolvedType = exam.examType || (exam.name.toLowerCase().includes('midterm') ? 'midterm' : 'final');

            return (
              <div
                key={exam.id}
                onClick={() => setSelectedExamId(exam.id)}
                className={`p-5 rounded-xl border cursor-pointer transition-colors space-y-4 ${
                  isSelected
                    ? 'border-slate-900 dark:border-slate-100 bg-white dark:bg-slate-900 shadow-md ring-1 ring-slate-900 dark:ring-slate-100'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {course && (
                        <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded border" style={{ borderColor: course.color, color: course.color }}>
                          {course.code} • Weight: {exam.weightPercentage}%
                        </span>
                      )}
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                        resolvedType === 'midterm'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          : resolvedType === 'final'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                      }`}>
                        {resolvedType}
                      </span>
                      {exam.isOnline && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          Online
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1.5">
                      {exam.name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {getUrgencyBadge(daysLeft)}
                    <button
                      onClick={(e) => openEditModal(exam, e)}
                      title="Edit Exam"
                      className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => handleDeleteExam(exam.id, exam.name, e)}
                      title="Delete Exam"
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Exam Date & Time Badge */}
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    <span>{new Date(exam.date).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  </span>

                  {timeFormatted && (
                    <span className="flex items-center gap-1.5 font-mono font-semibold text-slate-800 dark:text-slate-200">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      <span>{timeFormatted}</span>
                    </span>
                  )}
                </div>

                {/* Instructions / Notes if present */}
                {(exam.instructions || exam.description) && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/50 px-2.5 py-1.5 rounded">
                    <strong>Instructions:</strong> {exam.instructions || exam.description}
                  </div>
                )}

                {/* Readiness Progress Bar */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span>Exam Readiness Score</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {exam.readinessPercent}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        exam.readinessPercent >= 70 ? 'bg-emerald-600' :
                        exam.readinessPercent >= 45 ? 'bg-amber-600' : 'bg-rose-600'
                      }`}
                      style={{ width: `${exam.readinessPercent}%` }}
                    />
                  </div>
                </div>

                {/* Room, Building & Revision Sessions Count */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 font-mono">
                  <span className="flex items-center gap-1 truncate">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {exam.isOnline ? 'Online Portal' : `${exam.room || 'Main Hall'}${exam.building ? ` • ${exam.building}` : ''}${exam.campus ? ` (${exam.campus})` : ''}`}
                    </span>
                  </span>
                  <span className="shrink-0">{exam.revisionSessions.length} Spaced Sessions</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Selected Exam Revision Schedule Detail */}
      {selectedExam && (
        <div className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Automated Revision Schedule & Task Links
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {selectedExam.name}
                </h2>
                {formatExamTime(selectedExam.startTime, selectedExam.endTime) && (
                  <span className="text-xs px-2 py-0.5 rounded font-mono font-semibold bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                    {formatExamTime(selectedExam.startTime, selectedExam.endTime)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => openEditModal(selectedExam)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Exam</span>
              </button>

              <button
                onClick={() => generateRevisionPlanForExam(selectedExam.id)}
                className="px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 flex items-center gap-1.5 shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{selectedExam.revisionSessions.length > 0 ? 'Rebuild Revision Schedule' : 'Generate Revision Plan'}</span>
              </button>

              <button
                type="button"
                disabled={isPredictingExam}
                onClick={async () => {
                  setIsPredictingExam(true);
                  setOpenModelIdx(null);
                  try {
                    const course = courses.find(c => c.id === selectedExam.courseId);
                    const pack = await generateExamCramPack({
                      exam: selectedExam,
                      course,
                      notes: notes.filter(n => n.courseId === selectedExam.courseId && !n.inTrash),
                      files: files.filter(f => f.courseId === selectedExam.courseId),
                      quizzes: quizzes.filter(q => q.courseId === selectedExam.courseId)
                    });
                    setCramPack(pack);
                  } finally {
                    setIsPredictingExam(false);
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-md bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white flex items-center gap-1.5 shadow-sm disabled:opacity-60"
              >
                {isPredictingExam ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Brain className="w-3.5 h-3.5" />}
                <span>{isPredictingExam ? 'Predicting...' : 'AI Question Predictor & Cram Sheet'}</span>
              </button>
            </div>
          </div>

          {selectedExam.revisionSessions.length > 0 ? (
            <div className="space-y-3">
              {selectedExam.revisionSessions.map(session => (
                <div
                  key={session.id}
                  className={`p-3.5 rounded-lg border transition-colors flex items-center justify-between gap-4 text-xs ${
                    session.completed
                      ? 'bg-slate-50 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 opacity-60'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => toggleRevisionSession(selectedExam.id, session.id)}
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <CheckCircle2 className={`w-4 h-4 ${session.completed ? 'text-emerald-600' : 'text-slate-300'}`} />
                    </button>

                    <div>
                      <span className={`font-semibold text-slate-900 dark:text-slate-100 ${session.completed ? 'line-through text-slate-400' : ''}`}>
                        {session.title}
                      </span>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 font-mono mt-0.5">
                        <span>Date: {session.date}</span>
                        <span>•</span>
                        <span>{session.durationMinutes} mins</span>
                        <span>•</span>
                        <span className="capitalize font-sans px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800">
                          {session.focusArea.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {!session.completed && (
                    <button
                      onClick={() => startFocusTimer(session.durationMinutes, session.linkedTaskId, selectedExam.courseId, session.title)}
                      className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1 font-medium shrink-0"
                    >
                      <Play className="w-3 h-3" />
                      <span>Start Session</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="py-10 text-center space-y-2 text-xs text-slate-500">
              <Award className="w-8 h-8 mx-auto text-slate-300" />
              <p>No revision sessions generated yet for this exam.</p>
              <button
                onClick={() => generateRevisionPlanForExam(selectedExam.id)}
                className="text-blue-600 font-semibold hover:underline"
              >
                Click here to automatically generate up to 5 spaced revision blocks.
              </button>
            </div>
          )}

          {/* AI Exam Question Predictor & Printable Cram Sheet */}
          {cramPack && (
            <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Brain className="w-4 h-4 text-violet-600" />
                    AI Predicted Exam Questions &amp; Cram Sheet ({selectedExam.name})
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Synthesized from your course slides, notes, and quiz weak topics.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const blocks = parseHtmlOrMarkdownToBlocks(cramPack.cramSheetMarkdown);
                    const created = addNote({
                      title: `${selectedExam.name} — 1-Page Cram Sheet`,
                      courseId: selectedExam.courseId || '',
                      content: blocksToHtml(blocks),
                      blocks,
                      icon: '🎯',
                      tags: ['cram-sheet', 'exam'],
                      pinned: true,
                      highlightedTerms: []
                    });
                    setSavedCramToast(`Saved "${created.title}" to Notion Notes (ready for PDF export)!`);
                    setTimeout(() => {
                      setSavedCramToast(null);
                      setActiveView('notes');
                      setNotesNavTarget({ noteId: created.id });
                    }, 1200);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" /> Save Cram Sheet to Notes (PDF Ready)
                </button>
              </div>

              {savedCramToast && (
                <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                  ✓ {savedCramToast}
                </div>
              )}

              {cramPack.highYieldTraps.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> High-Yield Exam Traps to Avoid
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {cramPack.highYieldTraps.map((trap, i) => (
                      <li key={i}>{trap}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                {cramPack.likelyQuestions.map((q, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {idx + 1}. {q.question}
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 text-[10px] font-bold shrink-0">
                        {q.probability}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpenModelIdx(openModelIdx === idx ? null : idx)}
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      {openModelIdx === idx ? 'Hide Model Answer' : 'Reveal Model Answer'}
                    </button>
                    {openModelIdx === idx && (
                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 leading-relaxed">
                        {q.modelAnswer}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Edit Exam Modal */}
      {editingExam && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Edit Exam Details & Schedule</h3>
              </div>
              <button
                onClick={() => setEditingExam(null)}
                className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-4 space-y-3.5 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Exam Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Exam Type
                  </label>
                  <select
                    value={editExamType}
                    onChange={e => setEditExamType(e.target.value as ExamPeriodType)}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                  >
                    <option value="midterm">Midterm</option>
                    <option value="final">Final Exam</option>
                    <option value="quiz">Quiz / Test</option>
                    <option value="practical">Practical / Viva</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Course
                  </label>
                  <select
                    value={editCourseId}
                    onChange={e => setEditCourseId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                  >
                    {courses.map(c => (
                      <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Exam Date
                  </label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={e => setEditDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              {/* Start & End Time */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>Start Time</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={editStartTime}
                    onChange={e => setEditStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>End Time</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={editEndTime}
                    onChange={e => setEditEndTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Room / Hall
                  </label>
                  <input
                    type="text"
                    value={editRoom}
                    onChange={e => setEditRoom(e.target.value)}
                    placeholder="e.g. Great Hall Aud 1"
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Building / Campus
                  </label>
                  <input
                    type="text"
                    value={editBuilding}
                    onChange={e => setEditBuilding(e.target.value)}
                    placeholder="e.g. Turing Building, East Campus"
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Weight (%)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={editWeight}
                    onChange={e => setEditWeight(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsOnline}
                    onChange={e => setEditIsOnline(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Online / Remote Exam</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Exam Instructions / Allowed Materials
                </label>
                <textarea
                  rows={2}
                  value={editInstructions}
                  onChange={e => setEditInstructions(e.target.value)}
                  placeholder="Student ID required, non-programmable calculator, closed book..."
                  className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingExam(null)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PastPaperSimulatorModal
        isOpen={isPastPaperOpen}
        onClose={() => setIsPastPaperOpen(false)}
        courses={courses}
        exams={exams}
        files={files}
        defaultExam={selectedExam}
        onCreateFlashcards={(deckName, courseId, cards) => {
          addFlashcardDeck(deckName, courseId, 'Past-Paper');
          const targetDeckId =
            flashcardDecks.find(d => d.courseId === courseId)?.id ||
            flashcardDecks[0]?.id ||
            'deck_cs302';
          cards.forEach(c => {
            addFlashcard({
              deckId: targetDeckId,
              courseId,
              question: c.question,
              answer: c.answer,
              citation: { file: deckName, pageOrSlide: 'Past Paper Review' }
            });
          });
        }}
      />
    </div>
  );
};
