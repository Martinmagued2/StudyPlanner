import React, { useState, useEffect } from 'react';
import { useApp } from '../../../context/AppContext';
import {
  Calculator,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Target,
  GraduationCap,
  Calendar,
  BookOpen,
  Edit2,
  X,
  Table,
  HelpCircle,
  Sparkles,
  Sliders,
  Loader2,
  CheckSquare
} from 'lucide-react';
import { GradeItem, PreviousTermCourse } from '../../../types';
import {
  simulateWhatIfGpa,
  generateAiGradeAdvice
} from '../../../services/gradeOptimizerService';
import { MarkdownRenderer } from '../../common/MarkdownRenderer';

// The Exact Official GPA Scale from User's Syllabus / Grade Specification
export const OFFICIAL_GPA_SCALE = [
  { minPct: '> 97%', rangeText: 'More than 97%', letter: 'A+', points: 4.0 },
  { minPct: '93% - <97%', rangeText: '93% to less than 97%', letter: 'A', points: 4.0 },
  { minPct: '89% - <93%', rangeText: '89% to less than 93%', letter: 'A-', points: 3.7 },
  { minPct: '84% - <89%', rangeText: '84% to less than 89%', letter: 'B+', points: 3.3 },
  { minPct: '80% - <84%', rangeText: '80% to less than 84%', letter: 'B', points: 3.0 },
  { minPct: '76% - <80%', rangeText: '76% to less than 80%', letter: 'B-', points: 2.7 },
  { minPct: '73% - <76%', rangeText: '73% to less than 76%', letter: 'C+', points: 2.3 },
  { minPct: '70% - <73%', rangeText: '70% to less than 73%', letter: 'C', points: 2.0 },
  { minPct: '67% - <70%', rangeText: '67% to less than 70%', letter: 'C-', points: 1.7 },
  { minPct: '64% - <67%', rangeText: '64% to less than 67%', letter: 'D+', points: 1.3 },
  { minPct: '60% - <64%', rangeText: '60% to less than 64%', letter: 'D', points: 1.0 },
  { minPct: '< 60%', rangeText: 'Less than 60%', letter: 'F', points: 0.0 }
];

export const GradesView: React.FC = () => {
  const {
    gradeItems,
    courses,
    exams,
    assignments,
    addTask,
    addGradeItem,
    deleteGradeItem,
    previousTermCourses,
    addPreviousTermCourse,
    deletePreviousTermCourse,
    calculateCumulativeGpa,
    calculateTargetExamScore
  } = useApp();

  const [activeTab, setActiveTab] = useState<'current' | 'optimizer' | 'previous' | 'scale'>('current');
  const [simulatedScores, setSimulatedScores] = useState<Record<string, number>>({});
  const [targetTermGpa, setTargetTermGpa] = useState<number>(3.6);
  const [aiAdviceMarkdown, setAiAdviceMarkdown] = useState<string>('');
  const [isLoadingAdvice, setIsLoadingAdvice] = useState(false);
  const [createdTasksMsg, setCreatedTasksMsg] = useState<string | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<string>(courses[0]?.id || '');
  const [targetLetter, setTargetLetter] = useState<string>('A');
  const [customTargetPct, setCustomTargetPct] = useState<string>('');
  const [finalizeMsg, setFinalizeMsg] = useState<string | null>(null);

  // Keep selectedCourseId in sync if courses array changes or loads
  useEffect(() => {
    if ((!selectedCourseId || !courses.some(c => c.id === selectedCourseId)) && courses.length > 0) {
      setSelectedCourseId(courses[0].id);
    }
  }, [courses, selectedCourseId]);

  // New Assessment Item Form State (for current courses)
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState<GradeItem['category']>('homework');
  const [earnedScore, setEarnedScore] = useState<number>(90);
  const [maxScore, setMaxScore] = useState<number>(100);
  const [weightPercent, setWeightPercent] = useState<number>(15);
  const [isUngraded, setIsUngraded] = useState(false);

  // New Previous Term Course Modal State
  const [isPrevModalOpen, setIsPrevModalOpen] = useState(false);
  const [prevTermName, setPrevTermName] = useState('Fall 2025');
  const [prevCourseCode, setPrevCourseCode] = useState('');
  const [prevCourseName, setPrevCourseName] = useState('');
  const [prevCreditHours, setPrevCreditHours] = useState(3);
  const [prevGradeType, setPrevGradeType] = useState<'percentage' | 'letter'>('percentage');
  const [prevPercentage, setPrevPercentage] = useState<number>(92);
  const [prevGradeLetter, setPrevGradeLetter] = useState<string>('A');

  const { gpa, totalCredits, courseGrades } = calculateCumulativeGpa();
  const effectiveCourseId = selectedCourseId || courses[0]?.id || '';
  const currentCourse = courses.find(c => c.id === effectiveCourseId) || courses[0];
  const effectiveTargetInput = customTargetPct.trim() ? customTargetPct.trim() : targetLetter;
  const targetCalculation = calculateTargetExamScore(effectiveCourseId, effectiveTargetInput);

  const courseGradedItems = gradeItems.filter(g => g.courseId === effectiveCourseId && !g.isUngraded);
  const gradedWeightPct = Math.round(courseGradedItems.reduce((acc, i) => acc + (i.weightPercent || 0), 0) * 10) / 10;
  const remainingWeightPct = Math.max(0, Math.round((100 - gradedWeightPct) * 10) / 10);
  const earnedWeightPoints = Math.round(
    courseGradedItems.reduce((acc, i) => acc + (i.earnedScore / Math.max(i.maxScore, 1)) * (i.weightPercent || 0), 0) * 10
  ) / 10;
  const targetThresholdsMap: Record<string, number> = {
    'A+': 97.1, A: 93, 'A-': 89, 'B+': 84, B: 80, 'B-': 76,
    'C+': 73, C: 70, 'C-': 67, 'D+': 64, D: 60
  };
  const numericCustomTarget = parseFloat(customTargetPct);
  const resolvedTargetPct =
    customTargetPct.trim() && !Number.isNaN(numericCustomTarget) && numericCustomTarget > 0 && numericCustomTarget <= 100
      ? numericCustomTarget
      : targetThresholdsMap[targetLetter] || 93;
  const resolvedTargetLabel = customTargetPct.trim() ? `${resolvedTargetPct}%` : `${targetLetter} (${resolvedTargetPct}%)`;
  const neededRemainingPoints = Math.max(0, Math.round((resolvedTargetPct - earnedWeightPoints) * 10) / 10);
  const maxPossiblePct = Math.min(100, Math.round((earnedWeightPoints + remainingWeightPct) * 10) / 10);

  const handleFinalizeCourseToCgpa = () => {
    if (!currentCourse) return;
    const finalPct = courseGrades[currentCourse.id]?.percentage;
    if (finalPct === undefined) return;
    const match = getScaleMatch(finalPct);
    addPreviousTermCourse({
      termName: currentCourse.term || 'Completed Term',
      courseCode: currentCourse.code,
      courseName: currentCourse.name,
      creditHours: currentCourse.creditHours || 3,
      percentage: finalPct,
      gradeLetter: match.letter,
      gradePoints: match.points
    });
    setFinalizeMsg(`Finalized "${currentCourse.name}" (${finalPct}% · ${match.letter}) into your Official CGPA!`);
    setTimeout(() => setFinalizeMsg(null), 4500);
  };

  // Helper to map percentage to scale letter and points
  const getScaleMatch = (pct: number) => {
    if (pct > 97) return { letter: 'A+', points: 4.0 };
    if (pct >= 93) return { letter: 'A', points: 4.0 };
    if (pct >= 89) return { letter: 'A-', points: 3.7 };
    if (pct >= 84) return { letter: 'B+', points: 3.3 };
    if (pct >= 80) return { letter: 'B', points: 3.0 };
    if (pct >= 76) return { letter: 'B-', points: 2.7 };
    if (pct >= 73) return { letter: 'C+', points: 2.3 };
    if (pct >= 70) return { letter: 'C', points: 2.0 };
    if (pct >= 67) return { letter: 'C-', points: 1.7 };
    if (pct >= 64) return { letter: 'D+', points: 1.3 };
    if (pct >= 60) return { letter: 'D', points: 1.0 };
    return { letter: 'F', points: 0.0 };
  };

  const handleAddAssessment = (e: React.FormEvent) => {
    e.preventDefault();
    const courseIdToUse = effectiveCourseId;
    if (!itemName.trim()) {
      alert('Please enter an assessment name (e.g. Midterm 1, Lab 2).');
      return;
    }
    if (!courseIdToUse) {
      alert('Please select or create an active course before adding grades.');
      return;
    }

    addGradeItem({
      courseId: courseIdToUse,
      name: itemName.trim(),
      category: itemCategory,
      earnedScore: Number(earnedScore) || 0,
      maxScore: Number(maxScore) || 100,
      weightPercent: Number(weightPercent) || 10,
      isUngraded
    });

    setItemName('');
  };

  const handleAddPreviousTermCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prevTermName.trim() || !prevCourseCode.trim()) return;

    if (prevGradeType === 'percentage') {
      const match = getScaleMatch(Number(prevPercentage));
      addPreviousTermCourse({
        termName: prevTermName.trim(),
        courseCode: prevCourseCode.trim().toUpperCase(),
        courseName: prevCourseName.trim() || prevCourseCode.trim().toUpperCase(),
        creditHours: Number(prevCreditHours) || 3,
        percentage: Number(prevPercentage),
        gradeLetter: match.letter,
        gradePoints: match.points
      });
    } else {
      const pts = OFFICIAL_GPA_SCALE.find(s => s.letter === prevGradeLetter)?.points || 0.0;
      addPreviousTermCourse({
        termName: prevTermName.trim(),
        courseCode: prevCourseCode.trim().toUpperCase(),
        courseName: prevCourseName.trim() || prevCourseCode.trim().toUpperCase(),
        creditHours: Number(prevCreditHours) || 3,
        gradeLetter: prevGradeLetter,
        gradePoints: pts
      });
    }

    setIsPrevModalOpen(false);
    setPrevCourseCode('');
    setPrevCourseName('');
  };

  // Group previous term courses by Term Name
  const previousTermsGrouped = previousTermCourses.reduce((acc, item) => {
    const term = item.termName || 'Historical Term';
    if (!acc[term]) acc[term] = [];
    acc[term].push(item);
    return acc;
  }, {} as Record<string, PreviousTermCourse[]>);

  const courseItems = gradeItems.filter(g => g.courseId === effectiveCourseId);
  const totalCourseWeight = courseItems.reduce((acc, i) => acc + (i.weightPercent || 0), 0);

  const whatIfPlan = simulateWhatIfGpa({
    courses,
    gradeItems,
    exams,
    assignments,
    previousTermCourses,
    simulatedScoresByCourse: simulatedScores
  });

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Academic Grades & GPA Calculator
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Credit-weighted Cumulative GPA calculation, historical terms transcript, and current coursework assessment models.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsPrevModalOpen(true)}
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Previous Term Course</span>
          </button>
        </div>
      </div>

      {/* Top Cumulative GPA Dashboard Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Official Cumulative GPA (Completed Terms)</span>
            <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 font-mono">
            {gpa.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1 flex-wrap">
            <span>Scale: 4.0 Max</span>
            <span>•</span>
            <span className="text-emerald-600 font-semibold">{totalCredits} completed credits</span>
            <span>•</span>
            <span>In-progress grades won&apos;t change CGPA until finalized</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Academic Standing</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
            {gpa >= 3.7 ? 'First Class Distinction' : gpa >= 3.0 ? 'Upper Second Class (2:1)' : gpa >= 2.0 ? 'Good Standing' : totalCredits === 0 ? 'Fresh Workspace' : 'Academic Notice'}
          </div>
          <span className="text-[11px] text-slate-400">
            {totalCredits === 0 ? 'Add courses or past grades to begin calculation' : `${courses.length} active courses • ${previousTermCourses.length} past courses`}
          </span>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Grading System Scale</span>
            <button
              onClick={() => setActiveTab('scale')}
              className="text-[11px] text-blue-600 hover:underline flex items-center gap-0.5"
            >
              <span>View Scale Table</span>
            </button>
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono">
            12-Tier Standard Scale
          </div>
          <span className="text-[11px] text-slate-500">
            A+ (4.0) &gt;97% down to F (0.0) &lt;60%
          </span>
        </div>
      </div>

      {/* Navigation Tabs Bar */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2 text-xs font-medium">
        <button
          onClick={() => setActiveTab('current')}
          className={`pb-2.5 px-3 border-b-2 flex items-center gap-1.5 transition-colors ${
            activeTab === 'current'
              ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Current Term Courses & Weights ({courses.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('optimizer')}
          className={`pb-2.5 px-3 border-b-2 flex items-center gap-1.5 transition-colors ${
            activeTab === 'optimizer'
              ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>What-If Simulator &amp; AI Optimizer</span>
        </button>

        <button
          onClick={() => setActiveTab('previous')}
          className={`pb-2.5 px-3 border-b-2 flex items-center gap-1.5 transition-colors ${
            activeTab === 'previous'
              ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Previous Terms & Historical Grades ({previousTermCourses.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('scale')}
          className={`pb-2.5 px-3 border-b-2 flex items-center gap-1.5 transition-colors ${
            activeTab === 'scale'
              ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <Table className="w-3.5 h-3.5" />
          <span>Official GPA Scale Table</span>
        </button>
      </div>

      {/* TAB 1: CURRENT TERM COURSES */}
      {activeTab === 'current' && (
        <div className="space-y-6">
          {courses.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-800 space-y-3">
              <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="font-bold text-slate-800 dark:text-slate-200 text-sm">No Active Courses in Workspace</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Your workspace is fresh. Add your courses in the Courses section to track assignments, weighting, and grade projections.
              </p>
            </div>
          ) : (
            <>
              {/* Course Selector Pills (shown by Course Name) */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
                {courses.map(c => {
                  const gradeInfo = courseGrades[c.id];
                  const isSelected = (selectedCourseId || courses[0]?.id) === c.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() => setSelectedCourseId(c.id)}
                      className={`px-3 py-1.5 rounded-md font-medium transition-colors flex items-center gap-2 shrink-0 ${
                        isSelected
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold shadow-sm'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                      <span>{c.name}</span>
                      {gradeInfo ? (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/20 dark:bg-black/20 font-bold">
                          {gradeInfo.percentage}% ({gradeInfo.letter})
                        </span>
                      ) : (
                        <span className="text-[10px] opacity-60">In progress</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {finalizeMsg && (
                <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  ✓ {finalizeMsg}
                </div>
              )}

              {/* Course Grade Overview & Target Exam Predictor */}
              {currentCourse && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Selected Course Metric */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{currentCourse.name}</div>
                        <div className="text-[11px] text-slate-400">{currentCourse.creditHours} Credits • In-Progress Course</div>
                      </div>
                      {courseGrades[currentCourse.id] && (
                        <button
                          type="button"
                          onClick={handleFinalizeCourseToCgpa}
                          className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold shrink-0"
                          title="Only click when the semester ends to add this final grade to your Official CGPA"
                        >
                          Finalize to CGPA
                        </button>
                      )}
                    </div>

                    {courseGrades[currentCourse.id] ? (
                      <div className="space-y-2">
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                            {courseGrades[currentCourse.id].percentage}%
                          </span>
                          <span className="text-base font-bold text-slate-500 dark:text-slate-400 font-mono">
                            ({courseGrades[currentCourse.id].letter})
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>Earned: <strong className="text-slate-800 dark:text-slate-200">{earnedWeightPoints} / {gradedWeightPct}%</strong> graded</span>
                            <span>Left: <strong className="text-blue-600 dark:text-blue-400">{remainingWeightPct}%</strong></span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-blue-600 rounded-full transition-all"
                              style={{ width: `${Math.min(100, gradedWeightPct)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="py-2 space-y-1">
                        <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">No grades entered yet</div>
                        <div className="text-[11px] text-slate-400">
                          <strong>100%</strong> weight remaining. Add quiz, midterm, or lab grades below — your Official CGPA stays untouched until you finalize the semester.
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Target Grade Exam Predictor Card */}
                  <div className="md:col-span-2 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                        <Target className="w-4 h-4 text-blue-600" />
                        <span>Grade Target Calculator — {currentCourse.name}</span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-slate-500">Target Grade:</span>
                        <select
                          value={targetLetter}
                          onChange={e => {
                            setTargetLetter(e.target.value);
                            setCustomTargetPct('');
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold"
                        >
                          <option value="A+">A+ (&gt;97%)</option>
                          <option value="A">A (93%)</option>
                          <option value="A-">A- (89%)</option>
                          <option value="B+">B+ (84%)</option>
                          <option value="B">B (80%)</option>
                          <option value="B-">B- (76%)</option>
                          <option value="C+">C+ (73%)</option>
                          <option value="C">C (70%)</option>
                          <option value="D">D (60%)</option>
                        </select>
                        <span className="text-slate-400">or</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={customTargetPct}
                          onChange={e => setCustomTargetPct(e.target.value)}
                          placeholder="Custom %"
                          className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-center"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1.5">
                        {remainingWeightPct <= 0 ? (
                          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                            All <strong>100%</strong> of weight has been graded ({earnedWeightPoints}%). Click <strong>Finalize to CGPA</strong> when ready to record your final grade.
                          </p>
                        ) : targetCalculation.status === 'guaranteed' ? (
                          <p className="text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 font-medium">
                            You have <strong>{remainingWeightPct}%</strong> weight remaining, and you have already secured <strong>{resolvedTargetLabel}</strong> with <strong>{earnedWeightPoints}%</strong> earned so far!
                          </p>
                        ) : targetCalculation.status === 'impossible' ? (
                          <p className="text-xs sm:text-sm text-rose-700 dark:text-rose-300 font-medium">
                            You have <strong>{remainingWeightPct}%</strong> weight remaining. Even scoring 100% on all upcoming exams &amp; quizzes gives a maximum of <strong>{maxPossiblePct}%</strong> — <strong>{resolvedTargetLabel}</strong> is out of reach.
                          </p>
                        ) : (
                          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                            You have <strong className="text-blue-600 dark:text-blue-400">{remainingWeightPct}%</strong> weight remaining. To get <strong>{resolvedTargetLabel}</strong>, you need at least{' '}
                            <strong className="text-slate-900 dark:text-white font-mono">{neededRemainingPoints} / {remainingWeightPct}</strong> points — an average of{' '}
                            <strong className="text-blue-600 dark:text-blue-400 font-mono">{targetCalculation.neededScore}%</strong> across your next exams, quizzes, and coursework.
                          </p>
                        )}
                      </div>
                      <span className={`px-2.5 py-1 rounded text-xs font-bold capitalize shrink-0 self-start sm:self-center ${
                        targetCalculation.status === 'guaranteed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                        targetCalculation.status === 'achievable' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' :
                        'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                      }`}>
                        {targetCalculation.status === 'achievable' && remainingWeightPct > 0
                          ? `Need ≥ ${targetCalculation.neededScore}%`
                          : `Target ${targetCalculation.status}`}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Assessment Breakdown Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
                <div className="p-3 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-100 dark:border-slate-800 grid grid-cols-12 text-xs font-semibold text-slate-500">
                  <div className="col-span-5">Assessment Component</div>
                  <div className="col-span-2">Category</div>
                  <div className="col-span-2 text-center">Score</div>
                  <div className="col-span-2 text-center">Weight (%)</div>
                  <div className="col-span-1 text-right">Delete</div>
                </div>

                {courseItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No assessments recorded for {currentCourse?.name}. Use the quick form below to add homework, quizzes, exams, or projects.
                  </div>
                ) : (
                  courseItems.map(item => {
                    const pct = Math.round((item.earnedScore / item.maxScore) * 100);
                    const scaleInfo = getScaleMatch(pct);
                    return (
                      <div key={item.id} className="p-3.5 border-b border-slate-100 dark:border-slate-800 grid grid-cols-12 items-center text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <div className="col-span-5">
                          <span className="font-bold text-slate-900 dark:text-slate-100">{item.name}</span>
                        </div>
                        <div className="col-span-2 text-slate-500 capitalize">{item.category}</div>
                        <div className="col-span-2 text-center font-mono font-semibold">
                          <span>{item.earnedScore} / {item.maxScore}</span>
                          <span className="text-slate-400 text-[11px] ml-1">({pct}% • {scaleInfo.letter})</span>
                        </div>
                        <div className="col-span-2 text-center font-mono text-slate-700 dark:text-slate-300">
                          {item.weightPercent}%
                        </div>
                        <div className="col-span-1 text-right">
                          <button
                            onClick={() => deleteGradeItem(item.id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 ml-auto"
                            title="Delete assessment"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Add Assessment Component Form */}
              <form onSubmit={handleAddAssessment} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-2 text-xs shadow-sm">
                <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">Add Assessment:</span>

                <select
                  value={effectiveCourseId}
                  onChange={e => setSelectedCourseId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold"
                >
                  {courses.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={e => setItemName(e.target.value)}
                  placeholder="e.g. Midterm Exam, Quiz 3"
                  className="flex-1 min-w-[150px] px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                />

                <select
                  value={itemCategory}
                  onChange={e => setItemCategory(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                >
                  <option value="homework">Homework</option>
                  <option value="quiz">Quiz</option>
                  <option value="exam">Exam</option>
                  <option value="project">Project</option>
                  <option value="lab">Lab</option>
                </select>

                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    value={earnedScore}
                    onChange={e => setEarnedScore(Number(e.target.value))}
                    placeholder="Score"
                    className="w-16 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-center font-mono"
                  />
                  <span className="text-slate-400">/</span>
                  <input
                    type="number"
                    value={maxScore}
                    onChange={e => setMaxScore(Number(e.target.value))}
                    placeholder="Max"
                    className="w-16 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-center font-mono"
                  />
                </div>

                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    value={weightPercent}
                    onChange={e => setWeightPercent(Number(e.target.value))}
                    placeholder="Weight"
                    className="w-16 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-center font-mono"
                  />
                  <span className="text-slate-400 font-semibold">%</span>
                </div>

                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold hover:bg-slate-800 ml-auto"
                >
                  Add Assessment
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* TAB 2B: WHAT-IF GPA SIMULATOR & AI STUDY OPTIMIZER */}
      {activeTab === 'optimizer' && (
        <div className="space-y-6">
          {/* AI Headline Banner */}
          <div className="p-5 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-600 text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-bold uppercase tracking-wider">
                <Sparkles className="w-3 h-3" /> AI What-If Study Optimizer
              </div>
              <p className="text-sm sm:text-base font-bold leading-snug">
                {whatIfPlan.headlineRecommendation}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  whatIfPlan.courseSummaries.slice(0, 3).forEach(cs => {
                    addTask({
                      title: `[GPA Boost ${cs.studySharePct}%] Target ${cs.simulatedUpcomingPct}% on ${cs.courseCode}${cs.upcomingDeadlineTitle ? ` (${cs.upcomingDeadlineTitle})` : ''}`,
                      courseId: cs.courseId,
                      priority: cs.studySharePct >= 35 ? 'high' : 'medium',
                      dueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
                      tags: ['gpa-optimizer', cs.courseCode.toLowerCase()],
                      completed: false,
                      source: 'ai'
                    });
                  });
                  setCreatedTasksMsg('Added optimized focus tasks to your To-Do list!');
                  setTimeout(() => setCreatedTasksMsg(null), 3500);
                }}
                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm"
              >
                <CheckSquare className="w-3.5 h-3.5" /> Turn Plan Into Tasks
              </button>
              <button
                type="button"
                disabled={isLoadingAdvice}
                onClick={async () => {
                  setIsLoadingAdvice(true);
                  try {
                    const md = await generateAiGradeAdvice(whatIfPlan, targetTermGpa);
                    setAiAdviceMarkdown(md);
                  } finally {
                    setIsLoadingAdvice(false);
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                {isLoadingAdvice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Get AI Deep Strategy</span>
              </button>
            </div>
          </div>

          {createdTasksMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              ✓ {createdTasksMsg}
            </div>
          )}

          {/* Live GPA Delta Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[11px] text-slate-400 font-medium">Current Term GPA</div>
              <div className="text-2xl font-extrabold font-mono text-slate-900 dark:text-white mt-1">
                {whatIfPlan.currentTermGpa.toFixed(2)}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30">
              <div className="text-[11px] text-indigo-600 dark:text-indigo-300 font-semibold">Simulated Term GPA</div>
              <div className="text-2xl font-extrabold font-mono text-indigo-700 dark:text-indigo-200 mt-1">
                {whatIfPlan.projectedTermGpa.toFixed(2)}
                <span className="ml-2 text-xs font-semibold">
                  ({whatIfPlan.projectedTermGpa >= whatIfPlan.currentTermGpa ? '+' : ''}
                  {(whatIfPlan.projectedTermGpa - whatIfPlan.currentTermGpa).toFixed(2)})
                </span>
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[11px] text-slate-400 font-medium">Projected Cumulative GPA</div>
              <div className="text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                {whatIfPlan.projectedCumulativeGpa.toFixed(2)}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500 font-semibold">Target Term GPA</span>
                <span className="font-mono font-bold text-indigo-600">{targetTermGpa.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={2.0}
                max={4.0}
                step={0.05}
                value={targetTermGpa}
                onChange={e => setTargetTermGpa(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>
          </div>

          {/* Per-Course Interactive Sliders */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {whatIfPlan.courseSummaries.map(cs => (
              <div
                key={cs.courseId}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{cs.courseName}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Current: <strong>{cs.currentWeightedPct}% ({cs.currentLetter})</strong> • Remaining Weight: <strong>{cs.remainingWeight}%</strong>
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                      {cs.studySharePct}% Study Time
                    </span>
                    <div className="text-xs font-mono font-bold text-slate-900 dark:text-white mt-1">
                      → {cs.projectedFinalPct}% ({cs.projectedLetter})
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 flex items-center gap-1">
                      <Sliders className="w-3 h-3" /> What if I score on remaining assessments/exam:
                    </span>
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {cs.simulatedUpcomingPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={cs.simulatedUpcomingPct}
                    onChange={e =>
                      setSimulatedScores(prev => ({
                        ...prev,
                        [cs.courseId]: Number(e.target.value)
                      }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>
            ))}
          </div>

          {aiAdviceMarkdown && (
            <div className="p-5 rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 shadow-sm text-xs">
              <MarkdownRenderer content={aiAdviceMarkdown} />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PREVIOUS TERMS & TRANSCRIPT HISTORY */}
      {activeTab === 'previous' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-1">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Past Terms & Transcript History</h3>
              <p className="text-xs text-slate-500">Record prior terms to accurately compute your Cumulative GPA across your entire degree.</p>
            </div>
            <button
              onClick={() => setIsPrevModalOpen(true)}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Past Course</span>
            </button>
          </div>

          {previousTermCourses.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
              <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm">No Previous Terms Recorded</h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Click "+ Add Past Course" to enter prior terms (e.g. Fall 2024, Spring 2025), completed courses, credit hours, and grades.
              </p>
            </div>
          ) : (
            Object.entries(previousTermsGrouped).map(([termName, termCourses]) => {
              // Calculate Term GPA
              const termCredits = termCourses.reduce((acc, c) => acc + c.creditHours, 0);
              const termPoints = termCourses.reduce((acc, c) => acc + (c.gradePoints || 0) * c.creditHours, 0);
              const termGpa = termCredits > 0 ? (termPoints / termCredits).toFixed(2) : '0.00';

              return (
                <div key={termName} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
                  {/* Term Header */}
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{termName}</span>
                      <span className="text-xs text-slate-500">({termCourses.length} courses)</span>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-xs">
                      <span className="text-slate-500">{termCredits} Credits</span>
                      <span className="font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                        Term GPA: {termGpa}
                      </span>
                    </div>
                  </div>

                  {/* Courses in Term */}
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {termCourses.map(c => (
                      <div key={c.id} className="p-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{c.courseCode}</span>
                            <span className="text-slate-700 dark:text-slate-300">{c.courseName}</span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {c.creditHours} Credit Hours
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="text-right font-mono">
                            <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                              {c.gradeLetter} {c.percentage ? `(${c.percentage}%)` : ''}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {c.gradePoints?.toFixed(1)} Points
                            </div>
                          </div>

                          <button
                            onClick={() => deletePreviousTermCourse(c.id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600"
                            title="Delete past course"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: OFFICIAL GPA SCALE TABLE (MATCHES IMAGE 1-TO-1) */}
      {activeTab === 'scale' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm space-y-4 p-5">
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              Official University Academic Grading & GPA Scale
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Exact formula and grade point translation applied to all coursework marks and cumulative transcript calculations.
            </p>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-emerald-50 dark:bg-emerald-950/40 border-b border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-bold">
                  <th className="p-3 border-r border-slate-200 dark:border-slate-800">Marks % Collected</th>
                  <th className="p-3 border-r border-slate-200 dark:border-slate-800 text-center">Grade</th>
                  <th className="p-3 text-center">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                {OFFICIAL_GPA_SCALE.map((tier, idx) => (
                  <tr key={tier.letter + idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-3 font-sans font-medium text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800">
                      {tier.rangeText}
                    </td>
                    <td className="p-3 text-center font-bold text-slate-900 dark:text-slate-100 border-r border-slate-200 dark:border-slate-800">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                        {tier.letter}
                      </span>
                    </td>
                    <td className="p-3 text-center font-bold text-slate-900 dark:text-slate-100">
                      {tier.points.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Previous Term Course Modal */}
      {isPrevModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  Add Past Term Course Grade
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPrevModalOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddPreviousTermCourse} className="space-y-3">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Academic Term *</label>
                <input
                  type="text"
                  required
                  value={prevTermName}
                  onChange={e => setPrevTermName(e.target.value)}
                  placeholder="e.g. Fall 2024, Spring 2025"
                  className="w-full p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Course Code *</label>
                  <input
                    type="text"
                    required
                    value={prevCourseCode}
                    onChange={e => setPrevCourseCode(e.target.value)}
                    placeholder="e.g. MATH 150"
                    className="w-full p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 uppercase"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Credit Hours *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={10}
                    value={prevCreditHours}
                    onChange={e => setPrevCreditHours(Number(e.target.value))}
                    className="w-full p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Course Name (Optional)</label>
                <input
                  type="text"
                  value={prevCourseName}
                  onChange={e => setPrevCourseName(e.target.value)}
                  placeholder="e.g. Calculus I"
                  className="w-full p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="prevGradeType"
                      checked={prevGradeType === 'percentage'}
                      onChange={() => setPrevGradeType('percentage')}
                      className="accent-blue-600"
                    />
                    <span>Enter Marks % (Auto Scale)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="prevGradeType"
                      checked={prevGradeType === 'letter'}
                      onChange={() => setPrevGradeType('letter')}
                      className="accent-blue-600"
                    />
                    <span>Select Letter Grade</span>
                  </label>
                </div>

                {prevGradeType === 'percentage' ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        value={prevPercentage}
                        onChange={e => setPrevPercentage(Number(e.target.value))}
                        className="w-24 p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono font-bold"
                      />
                      <span className="text-slate-500 font-semibold">%</span>
                      <span className="ml-auto font-mono text-xs px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 font-bold">
                        Maps to: {getScaleMatch(prevPercentage).letter} ({getScaleMatch(prevPercentage).points} pts)
                      </span>
                    </div>
                  </div>
                ) : (
                  <select
                    value={prevGradeLetter}
                    onChange={e => setPrevGradeLetter(e.target.value)}
                    className="w-full p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold"
                  >
                    {OFFICIAL_GPA_SCALE.map(s => (
                      <option key={s.letter} value={s.letter}>
                        {s.letter} — {s.points.toFixed(1)} Points ({s.rangeText})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsPrevModalOpen(false)}
                  className="px-3 py-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold hover:bg-slate-800"
                >
                  Save Course Grade
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
