import {
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  CircleDashed,
  CircleDot,
  CircleHelp,
  Copy as CopyIcon,
  FileText,
  Pencil,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { AutoResizeTextarea } from '../../../components/ui/AutoResizeTextarea';
import { Button } from '../../../components/ui/Button';
import type {
  AnalyzeResponse,
  ClarificationQuestion,
  InterviewSnapshot,
  ReadinessAssessment,
  ScopeNegotiation,
} from '../../../lib/briefs-api';
import {
  languageName,
  uiCopy,
  type ContentLanguage,
} from '../../../lib/language';
import {
  briefFieldDefinitions,
  briefFieldGroupsFor,
  editableBriefFieldStatus,
  formatBriefForCopy,
  formatAcceptanceChecklistForCopy,
  formatScopeProposalForCopy,
  type BriefFieldKey,
  type ScopePriorityAssignments,
} from '../output-formatters';
import type {
  ProjectDraftSaveStatus,
  ScopeNegotiationDraft,
} from '../draft-storage';
import {
  blockingClarificationQuestions,
  type EditableAcceptanceCriterion,
} from '../readiness-state';
import type { useEditableAnalysis } from '../useEditableAnalysis';
import {
  workspaceProgressStages,
  workspaceStageAction,
  type WorkspaceProgressStage,
  type WorkspaceProgressStageId,
} from '../workspace-guidance';
import { ClarificationFlow } from './ClarificationFlow';
import { DraftSaveIndicator } from './DraftSaveIndicator';
import { ScopeNegotiationPanel } from './ScopeNegotiationPanel';
import { ReadinessPanel } from './ReadinessPanel';
import { nextWorkspaceTabIndex } from './workspace-tabs';

type OutputSection = 'brief' | 'scope' | 'readiness';
const outputSectionOrder: readonly OutputSection[] = [
  'brief',
  'scope',
  'readiness',
];
type CopyStatus = 'copied' | 'error' | 'idle';

const copyText = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const fallbackInput = document.createElement('textarea');
    fallbackInput.value = text;
    fallbackInput.setAttribute('readonly', '');
    fallbackInput.style.position = 'fixed';
    fallbackInput.style.opacity = '0';
    document.body.append(fallbackInput);
    fallbackInput.focus({ preventScroll: true });
    fallbackInput.select();

    try {
      if (!document.execCommand('copy')) {
        throw new Error('Copy command was rejected');
      }
    } finally {
      fallbackInput.remove();
    }
  }
};

type OutputEditorProps = {
  analysis: AnalyzeResponse;
  clarificationError: string | null;
  draftSaveStatus: ProjectDraftSaveStatus;
  editor: ReturnType<typeof useEditableAnalysis>;
  interviewSnapshot: InterviewSnapshot | null;
  isApplyingScope: boolean;
  isApprovingReadiness: boolean;
  isAssessingReadiness: boolean;
  isClarifying: boolean;
  isNegotiatingScope: boolean;
  language: ContentLanguage;
  onApproveScope: (
    proposalId: string,
    priorities: ScopePriorityAssignments,
  ) => Promise<boolean>;
  onGenerateScopeOptions: () => Promise<boolean>;
  onApproveReadiness: () => Promise<boolean>;
  onGenerateReadiness: () => Promise<boolean>;
  onInterviewAccept: () => Promise<boolean>;
  onInterviewAnswer: (answer: string) => Promise<boolean>;
  onInterviewFinish: () => Promise<boolean>;
  onResolveBlockingQuestion: (
    question: ClarificationQuestion,
    answer: string,
  ) => Promise<boolean>;
  onInterviewResume: () => Promise<boolean>;
  onInterviewSkip: () => Promise<boolean>;
  onInterviewStart: () => Promise<boolean>;
  onUpdateReadinessCriterion: (criterionId: string, statement: string) => void;
  readinessAssessment: ReadinessAssessment | null;
  readinessCriteria: readonly EditableAcceptanceCriterion[];
  readinessError: string | null;
  hasReadinessEdits: boolean;
  scopeNegotiation: ScopeNegotiation | null;
  scopeDraft: ScopeNegotiationDraft | null;
  scopeNegotiationError: string | null;
  onScopeDraftChange: (draft: ScopeNegotiationDraft) => void;
};

type BriefValueDisplayProps = {
  fieldKey: BriefFieldKey;
  notDecidedLabel: string;
  pendingValue: string;
  value: string;
};

function BriefValueDisplay({
  fieldKey,
  notDecidedLabel,
  pendingValue,
  value,
}: BriefValueDisplayProps) {
  return (
    <span className="block min-w-0">
      {value.split('\n').map((line, lineIndex) => {
        const trimmedLine = line.trim();

        if (trimmedLine.length === 0) {
          return (
            <span
              key={`${fieldKey}-space-${lineIndex}`}
              aria-hidden="true"
              className="block h-2"
            />
          );
        }

        if (trimmedLine.endsWith(':')) {
          return (
            <span
              key={`${fieldKey}-heading-${lineIndex}`}
              className="mt-2 block text-xs font-medium text-text-secondary first:mt-0"
            >
              {trimmedLine.slice(0, -1)}
            </span>
          );
        }

        if (trimmedLine.startsWith('- ')) {
          return (
            <span key={`${fieldKey}-item-${lineIndex}`} className="flex gap-2">
              <span aria-hidden="true" className="text-text-muted">
                —
              </span>
              <span>{trimmedLine.slice(2)}</span>
            </span>
          );
        }

        const separatorIndex = trimmedLine.indexOf(': ');
        if (separatorIndex > 0) {
          const heading = trimmedLine.slice(0, separatorIndex);
          const content = trimmedLine.slice(separatorIndex + 2);

          return (
            <span
              key={`${fieldKey}-detail-${lineIndex}`}
              className="mt-2 block first:mt-0"
            >
              <span className="block text-xs font-medium text-text-secondary">
                {heading}
              </span>
              <span className="block">
                {content === pendingValue ? notDecidedLabel : content}
              </span>
            </span>
          );
        }

        return (
          <span key={`${fieldKey}-line-${lineIndex}`} className="block">
            {line}
          </span>
        );
      })}
    </span>
  );
}

export function WorkspaceProgressIndicator({
  canOpenInterview = false,
  isBusy = false,
  language,
  onSelectStage,
  stages,
}: {
  canOpenInterview?: boolean;
  isBusy?: boolean;
  language: ContentLanguage;
  onSelectStage: (stageId: WorkspaceProgressStageId) => void;
  stages: readonly WorkspaceProgressStage[];
}) {
  const copy = uiCopy[language].workspace;

  return (
    <nav className="mt-4" aria-label={copy.progressLabel}>
      <ol className="grid grid-cols-4 gap-1.5 sm:gap-3">
        {stages.map(({ id, status }) => {
          const Icon =
            status === 'completed'
              ? CheckCircle2
              : status === 'current'
                ? CircleDot
                : Circle;
          const isQuestionsBusy =
            id === 'questions' && canOpenInterview && isBusy;
          const statusClasses =
            status === 'completed'
              ? 'text-positive hover:bg-surface-subtle'
              : status === 'current'
                ? 'bg-accent-soft/75 text-accent hover:bg-accent-soft'
                : 'text-text-muted hover:bg-surface-subtle hover:text-text-secondary';
          const labelWeightClass =
            status === 'current'
              ? 'font-semibold'
              : status === 'completed'
                ? 'font-medium'
                : 'font-normal';

          return (
            <li key={id} className="min-w-0">
              <button
                type="button"
                aria-current={status === 'current' ? 'step' : undefined}
                aria-disabled={isQuestionsBusy ? true : undefined}
                data-stage={id}
                data-status={status}
                className={`workspace-stepper__button flex min-h-11 w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg px-1.5 py-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${statusClasses}`}
                onClick={() => onSelectStage(id)}
              >
                <Icon
                  aria-hidden="true"
                  className="workspace-stepper__icon size-5 shrink-0"
                  strokeWidth={status === 'current' ? 2 : 1.75}
                />
                <span
                  className={`text-[11px] leading-4 sm:text-xs ${labelWeightClass}`}
                >
                  {copy.stages[id]}
                </span>
                {status !== 'current' ? (
                  <span className="sr-only">
                    {` (${copy.stageStatus[status]})`}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function OutputEditor({
  analysis,
  clarificationError,
  draftSaveStatus,
  editor,
  interviewSnapshot,
  isApplyingScope,
  isApprovingReadiness,
  isAssessingReadiness,
  isClarifying,
  isNegotiatingScope,
  language,
  onApproveScope,
  onApproveReadiness,
  onGenerateReadiness,
  onGenerateScopeOptions,
  onInterviewAccept,
  onInterviewAnswer,
  onInterviewFinish,
  onResolveBlockingQuestion,
  onInterviewResume,
  onInterviewSkip,
  onInterviewStart,
  onUpdateReadinessCriterion,
  readinessAssessment,
  readinessCriteria,
  readinessError,
  hasReadinessEdits,
  scopeNegotiation,
  scopeDraft,
  scopeNegotiationError,
  onScopeDraftChange,
}: OutputEditorProps) {
  const copy = uiCopy[language];
  const sections = [
    { id: 'brief', label: copy.output.brief, icon: FileText },
    {
      id: 'scope',
      label: copy.output.scopePlan,
      icon: SlidersHorizontal,
    },
    {
      id: 'readiness',
      label: copy.output.readiness,
      icon: ShieldCheck,
    },
  ] as const satisfies ReadonlyArray<{
    id: OutputSection;
    label: string;
    icon: typeof FileText;
  }>;
  const statusPresentation = {
    confirmed: {
      className: 'text-positive',
      icon: CheckCircle2,
      label: copy.output.ready,
    },
    unclear: {
      className: 'text-caution',
      icon: CircleHelp,
      label: copy.output.unclear,
    },
    missing: {
      className: 'text-text-muted',
      icon: CircleDashed,
      label: copy.output.missing,
    },
    edited: {
      className: 'text-accent',
      icon: Pencil,
      label: copy.output.edited,
    },
    incomplete: {
      className: 'text-caution',
      icon: CircleDashed,
      label: copy.output.incomplete,
    },
  } as const;
  const resultCopy = uiCopy[analysis.language];
  const briefFieldGroups = briefFieldGroupsFor(language);
  const [activeSection, setActiveSection] = useState<OutputSection>('brief');
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const [isClarificationOpen, setIsClarificationOpen] = useState(false);
  const [isClarificationClosing, setIsClarificationClosing] = useState(false);
  const [editingBriefField, setEditingBriefField] =
    useState<BriefFieldKey | null>(null);
  const [collapsedBriefGroups, setCollapsedBriefGroups] = useState<
    ReadonlySet<number>
  >(() => new Set());
  const tabListRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const ensureActiveTabVisible = useCallback(() => {
    if (isClarificationOpen) {
      return;
    }

    const tablist = tabListRef.current;
    const activeIndex = outputSectionOrder.indexOf(activeSection);
    const activeTab =
      activeIndex === -1 ? null : (tabRefs.current[activeIndex] ?? null);
    if (tablist === null || activeTab === null) {
      return;
    }

    const listRect = tablist.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();

    if (listRect.width > 0 && tabRect.width > 0) {
      if (tabRect.right > listRect.right) {
        tablist.scrollLeft += Math.ceil(tabRect.right - listRect.right);
      } else if (tabRect.left < listRect.left) {
        tablist.scrollLeft -= Math.ceil(listRect.left - tabRect.left);
      }
      return;
    }

    if (typeof activeTab.scrollIntoView === 'function') {
      activeTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [activeSection, isClarificationOpen]);

  useEffect(() => {
    ensureActiveTabVisible();
  }, [ensureActiveTabVisible, language]);

  useEffect(() => {
    window.addEventListener('resize', ensureActiveTabVisible, {
      passive: true,
    });
    return () => {
      window.removeEventListener('resize', ensureActiveTabVisible);
    };
  }, [ensureActiveTabVisible]);
  const currentQuestions = analysis.clarificationQuestions;
  const blockingQuestions = blockingClarificationQuestions(
    analysis,
    readinessAssessment,
  );
  const canOpenInterview =
    interviewSnapshot?.phase === 'reviewing' ||
    (interviewSnapshot?.phase !== 'complete' && currentQuestions.length > 0);
  const canOpenClarification =
    canOpenInterview ||
    (interviewSnapshot?.phase === 'complete' && blockingQuestions.length > 0);
  const hasManualBriefEdits = briefFieldDefinitions.some(([key]) =>
    editor.isBriefFieldEdited(key),
  );
  const progressStages = workspaceProgressStages({
    analysis,
    interviewSnapshot,
    readinessAssessment,
    hasReadinessEdits,
    scopeDraft,
  });
  const isBusy =
    isClarifying ||
    isApplyingScope ||
    isNegotiatingScope ||
    isAssessingReadiness ||
    isApprovingReadiness;

  const sectionText = () => {
    switch (activeSection) {
      case 'brief':
        return formatBriefForCopy(
          analysis.brief,
          editor.briefValues,
          analysis.language,
        );
      case 'scope':
        return editor.briefValues.scope;
      case 'readiness':
        return readinessAssessment === null
          ? ''
          : formatAcceptanceChecklistForCopy(
              analysis,
              readinessAssessment,
              readinessCriteria,
              analysis.language,
              editor.deliverables,
              readinessAssessment.acceptanceCriteriaApproved &&
                !hasReadinessEdits,
            );
    }
  };

  const copySection = async (text = sectionText()) => {
    try {
      await copyText(text);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('error');
    }
  };

  const selectSection = (section: OutputSection) => {
    setActiveSection(section);
    setEditingBriefField(null);
    setCopyStatus('idle');
  };

  const markEdited = () => setCopyStatus('idle');

  const openClarification = () => {
    setEditingBriefField(null);
    setIsClarificationClosing(false);
    setIsClarificationOpen(true);
    if (interviewSnapshot?.phase !== 'complete') {
      void onInterviewStart();
    }
  };

  const closeClarification = (nextSection?: 'scope' | 'readiness') => {
    if (nextSection !== undefined) {
      selectSection(nextSection);
    }
    setIsClarificationClosing(true);
  };

  const selectStage = (stageId: WorkspaceProgressStageId) => {
    const target = workspaceStageAction(stageId, canOpenClarification);

    if (target.type === 'clarification') {
      if (!isBusy) {
        openClarification();
      }
      return;
    }

    selectSection(target.section);
  };

  const toggleBriefGroup = (groupIndex: number) => {
    setCollapsedBriefGroups((currentGroups) => {
      const nextGroups = new Set(currentGroups);

      if (nextGroups.has(groupIndex)) {
        nextGroups.delete(groupIndex);
      } else {
        nextGroups.add(groupIndex);
      }

      return nextGroups;
    });
  };

  const copyScopeProposal = async (
    proposalId: string,
    priorities: ScopePriorityAssignments,
  ): Promise<boolean> => {
    const proposal = scopeNegotiation?.proposals.find(
      ({ id }) => id === proposalId,
    );

    if (proposal === undefined) {
      return false;
    }

    try {
      await copyText(
        formatScopeProposalForCopy(
          analysis,
          proposal,
          priorities,
          analysis.language,
          editor.deliverables,
          scopeDraft?.status ?? 'draft',
        ),
      );
      return true;
    } catch {
      return false;
    }
  };

  const agreeScopeProposal = (
    proposalId: string,
    priorities: ScopePriorityAssignments,
  ) => onApproveScope(proposalId, priorities);

  const copyAcceptanceChecklist = async (): Promise<boolean> => {
    if (readinessAssessment === null) {
      return false;
    }

    try {
      await copyText(
        formatAcceptanceChecklistForCopy(
          analysis,
          readinessAssessment,
          readinessCriteria,
          analysis.language,
          editor.deliverables,
          readinessAssessment.acceptanceCriteriaApproved && !hasReadinessEdits,
        ),
      );
      return true;
    } catch {
      return false;
    }
  };

  return (
    <section
      className="min-w-0 rounded-xl border border-border bg-surface lg:col-start-2 lg:row-start-1"
      aria-labelledby="output-heading"
    >
      <div className="p-5 sm:p-6">
        <div className="output-editor__toolbar pb-2">
          <div className="flex items-start justify-between gap-3 sm:items-center">
            <div className="min-w-0">
              <h2 id="output-heading" className="text-lg font-semibold">
                {copy.workspace.title}
              </h2>
              <DraftSaveIndicator
                className="mt-1"
                language={language}
                status={draftSaveStatus}
              />
            </div>
            {!isClarificationOpen && activeSection !== 'readiness' ? (
              <Button
                className="size-11 min-h-11 min-w-11 shrink-0 rounded-lg p-0"
                variant="secondary"
                aria-label={
                  copyStatus === 'copied'
                    ? copy.output.copied
                    : copy.output.copy
                }
                title={
                  copyStatus === 'copied'
                    ? copy.output.copied
                    : copy.output.copy
                }
                onClick={() => void copySection()}
              >
                {copyStatus === 'copied' ? (
                  <Check aria-hidden="true" />
                ) : (
                  <CopyIcon aria-hidden="true" />
                )}
              </Button>
            ) : null}
          </div>

          {!isClarificationOpen ? (
            <WorkspaceProgressIndicator
              canOpenInterview={canOpenClarification}
              isBusy={isBusy}
              language={language}
              onSelectStage={selectStage}
              stages={progressStages}
            />
          ) : null}

          {!isClarificationOpen ? (
            <div
              ref={tabListRef}
              className="mt-3 flex gap-2 overflow-x-auto scroll-px-3 border-b border-border sm:gap-3"
              role="tablist"
              aria-label={copy.output.sectionsLabel}
            >
              {sections.map(({ id, label, icon: Icon }, index) => (
                <button
                  key={id}
                  ref={(element) => {
                    tabRefs.current[index] = element;
                  }}
                  id={`${id}-tab`}
                  type="button"
                  role="tab"
                  tabIndex={activeSection === id ? 0 : -1}
                  aria-selected={activeSection === id}
                  aria-controls={`${id}-panel`}
                  className={`flex h-10 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:px-3.5 ${
                    activeSection === id
                      ? 'border-accent text-foreground'
                      : 'border-transparent text-text-secondary hover:border-border-strong hover:text-foreground'
                  }`}
                  onClick={() => selectSection(id)}
                  onKeyDown={(event) => {
                    if (
                      event.key !== 'ArrowLeft' &&
                      event.key !== 'ArrowRight' &&
                      event.key !== 'Home' &&
                      event.key !== 'End'
                    ) {
                      return;
                    }

                    event.preventDefault();
                    const nextIndex = nextWorkspaceTabIndex(
                      index,
                      event.key,
                      sections.length,
                    );
                    const nextSection = sections[nextIndex];
                    if (nextSection === undefined) {
                      return;
                    }
                    selectSection(nextSection.id);
                    tabRefs.current[nextIndex]?.focus();
                  }}
                >
                  <Icon
                    aria-hidden="true"
                    className="size-4 shrink-0"
                    strokeWidth={1.5}
                  />
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-4 border-b border-border" />
          )}
        </div>

        {analysis.language !== language ? (
          <p
            role="status"
            className="mt-4 border-l-2 border-accent px-3 text-sm leading-6 text-text-secondary"
          >
            {copy.workspace.languageNotice(
              languageName(analysis.language, copy),
              languageName(language, copy),
            )}
          </p>
        ) : null}

        {isClarificationOpen ? (
          <div
            className={`clarification-panel mt-6 max-w-2xl rounded-xl border border-border bg-background px-4 py-5 sm:px-6 ${
              isClarificationClosing ? 'clarification-panel--closing' : ''
            }`}
            onAnimationEnd={(event) => {
              if (
                event.target === event.currentTarget &&
                isClarificationClosing
              ) {
                setIsClarificationOpen(false);
                setIsClarificationClosing(false);
              }
            }}
          >
            <ClarificationFlow
              blockingQuestions={blockingQuestions}
              error={clarificationError}
              hasScopeAgreement={analysis.scopeOverlay !== undefined}
              isSubmitting={isClarifying}
              onAccept={onInterviewAccept}
              onAnswer={onInterviewAnswer}
              onClose={closeClarification}
              onFinish={onInterviewFinish}
              onResolveBlocker={onResolveBlockingQuestion}
              onResume={onInterviewResume}
              onSkip={onInterviewSkip}
              onStart={onInterviewStart}
              questions={currentQuestions}
              language={language}
              snapshot={interviewSnapshot}
            />
          </div>
        ) : null}

        <div className={isClarificationOpen ? 'hidden' : undefined}>
          <p className="sr-only" aria-live="polite">
            {copyStatus === 'copied'
              ? copy.output.copiedAnnouncement
              : copyStatus === 'error'
                ? copy.output.copyFailedAnnouncement
                : ''}
          </p>

          {copyStatus === 'error' ? (
            <p role="alert" className="mt-4 text-sm text-negative">
              {copy.output.copyError}
            </p>
          ) : null}

          {activeSection === 'brief' ? (
            <div id="brief-panel" role="tabpanel" aria-labelledby="brief-tab">
              {hasManualBriefEdits || editingBriefField !== null ? (
                <div
                  role="status"
                  className="mt-4 flex flex-wrap items-center justify-between gap-2 border-l-2 border-accent px-3 text-sm leading-6 text-text-secondary"
                >
                  <p>{copy.output.manualEditNotice(canOpenClarification)}</p>
                  {canOpenClarification ? (
                    <Button
                      variant="secondary"
                      disabled={isBusy}
                      onClick={openClarification}
                    >
                      {copy.output.answerQuestions()}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {briefFieldGroups.map((group, groupIndex) => {
                const isOpen = !collapsedBriefGroups.has(groupIndex);
                const confirmedCount = group.fields.filter(([key]) => {
                  const status = editableBriefFieldStatus(
                    analysis.brief[key].status,
                    editor.briefValues[key],
                    editor.isBriefFieldEdited(key),
                  );
                  return status === 'confirmed' || status === 'edited';
                }).length;
                const groupContentId = `brief-group-${groupIndex}-content`;

                return (
                  <section
                    key={group.label}
                    aria-labelledby={`brief-group-${groupIndex}`}
                    className="pt-4"
                  >
                    <button
                      type="button"
                      className="output-editor__group-trigger flex min-h-10 w-full items-center justify-between gap-4 rounded-md px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                      aria-expanded={isOpen}
                      aria-controls={groupContentId}
                      onClick={() => toggleBriefGroup(groupIndex)}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <ChevronDown
                          aria-hidden="true"
                          className="output-editor__group-chevron size-4 shrink-0 text-text-secondary"
                          data-open={isOpen}
                          strokeWidth={1.5}
                        />
                        <span
                          id={`brief-group-${groupIndex}`}
                          className="truncate text-base font-semibold"
                        >
                          {group.label}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-text-secondary">
                        {copy.output.groupProgress(
                          confirmedCount,
                          group.fields.length,
                        )}
                      </span>
                    </button>

                    <div
                      id={groupContentId}
                      className="output-editor__group-collapse"
                      data-open={isOpen}
                      aria-hidden={!isOpen}
                    >
                      <div
                        className="output-editor__group-collapse-inner"
                        inert={!isOpen}
                      >
                        <dl className="mt-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-background">
                          {group.fields.map(([key, label]) => {
                            const field = analysis.brief[key];
                            const isEditing = editingBriefField === key;
                            const value = editor.briefValues[key];
                            const fieldStatus = editableBriefFieldStatus(
                              field.status,
                              value,
                              editor.isBriefFieldEdited(key),
                            );
                            const status = statusPresentation[fieldStatus];
                            const StatusIcon = status.icon;
                            const hasDisplayValue =
                              value.trim().length > 0 &&
                              value.trim() !==
                                resultCopy.requirements.pendingValue;

                            return (
                              <div
                                key={key}
                                className="grid min-h-14 sm:grid-cols-[10rem_minmax(0,1fr)]"
                              >
                                <dt className="flex min-h-8 min-w-0 items-center justify-between gap-3 px-4 pt-3 text-sm font-medium sm:min-h-14 sm:flex-col sm:items-start sm:justify-center sm:gap-0 sm:py-2">
                                  {isEditing ? (
                                    <label htmlFor={`brief-${key}`}>
                                      {label}
                                    </label>
                                  ) : (
                                    label
                                  )}
                                  <span
                                    className={`flex shrink-0 items-center gap-1.5 text-xs font-normal sm:mt-0.5 ${status.className}`}
                                  >
                                    <StatusIcon
                                      aria-hidden="true"
                                      className="size-3.5 shrink-0"
                                      strokeWidth={1.5}
                                    />
                                    {status.label}
                                  </span>
                                </dt>
                                <dd className="min-w-0 break-words text-sm leading-6 sm:col-start-2 sm:row-start-1">
                                  {isEditing ? (
                                    <div className="flex min-h-14 items-start gap-2 p-2">
                                      <AutoResizeTextarea
                                        id={`brief-${key}`}
                                        autoFocus
                                        className="output-editor__field"
                                        textareaSize="compact"
                                        value={editor.briefValues[key]}
                                        onChange={(event) => {
                                          markEdited();
                                          editor.updateBriefField(
                                            key,
                                            event.target.value,
                                          );
                                        }}
                                        onKeyDown={(event) => {
                                          if (event.key === 'Escape') {
                                            setEditingBriefField(null);
                                          }
                                        }}
                                      />
                                      <button
                                        type="button"
                                        className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                                        aria-label={copy.output.finishEditing(
                                          label,
                                        )}
                                        title={copy.output.done}
                                        onClick={() =>
                                          setEditingBriefField(null)
                                        }
                                      >
                                        <Check
                                          aria-hidden="true"
                                          className="size-4"
                                          strokeWidth={1.5}
                                        />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      className="group/value grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-4 pb-3 pt-1 text-left text-foreground transition-colors hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:min-h-14 sm:items-center sm:py-2.5"
                                      aria-label={copy.output.editField(label)}
                                      title={copy.output.edit}
                                      onClick={() => setEditingBriefField(key)}
                                    >
                                      {hasDisplayValue ? (
                                        <BriefValueDisplay
                                          fieldKey={key}
                                          notDecidedLabel={
                                            resultCopy.output.notDecided
                                          }
                                          pendingValue={
                                            resultCopy.requirements.pendingValue
                                          }
                                          value={value}
                                        />
                                      ) : (
                                        <span
                                          aria-hidden="true"
                                          className="text-text-muted"
                                        >
                                          —
                                        </span>
                                      )}
                                      <Pencil
                                        aria-hidden="true"
                                        className="mt-1 size-4 shrink-0 text-text-muted transition-colors group-hover/value:text-foreground sm:mt-0"
                                        strokeWidth={1.5}
                                      />
                                    </button>
                                  )}
                                </dd>
                              </div>
                            );
                          })}
                        </dl>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          ) : null}

          {activeSection === 'scope' ? (
            <ScopeNegotiationPanel
              key={
                scopeNegotiation?.analysisFingerprint ??
                analysis.scopeOverlay?.analysisFingerprint ??
                'scope-negotiation'
              }
              analysis={analysis}
              deliverables={editor.deliverables}
              error={scopeNegotiationError}
              isApplying={isApplyingScope}
              isGenerating={isNegotiatingScope}
              language={language}
              negotiation={scopeNegotiation}
              scopeDraft={scopeDraft}
              onAgree={agreeScopeProposal}
              onCopy={copyScopeProposal}
              onGenerate={onGenerateScopeOptions}
              onScopeDraftChange={onScopeDraftChange}
            />
          ) : null}

          {activeSection === 'readiness' ? (
            <ReadinessPanel
              analysis={analysis}
              assessment={readinessAssessment}
              criteria={readinessCriteria}
              deliverables={editor.deliverables}
              error={readinessError}
              hasUnapprovedEdits={hasReadinessEdits}
              isApproving={isApprovingReadiness}
              isGenerating={isAssessingReadiness}
              language={language}
              onApprove={onApproveReadiness}
              onCopy={copyAcceptanceChecklist}
              onGenerate={onGenerateReadiness}
              onResolveBlockers={openClarification}
              onUpdateCriterion={onUpdateReadinessCriterion}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
