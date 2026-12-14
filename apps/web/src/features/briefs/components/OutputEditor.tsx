import {
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  CircleHelp,
  Copy as CopyIcon,
  FileText,
  ListChecks,
  MessageCircleQuestion,
  Pencil,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useRef, useState } from 'react';

import { AutoResizeTextarea } from '../../../components/ui/AutoResizeTextarea';
import { Button } from '../../../components/ui/Button';
import type {
  AnalyzeResponse,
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
  briefFieldGroupsFor,
  editableBriefFieldStatus,
  formatBriefForCopy,
  formatDeliverablesForCopy,
  formatQuestionsForCopy,
  formatAcceptanceChecklistForCopy,
  formatScopeProposalForCopy,
  type BriefFieldKey,
  type ScopePriorityAssignments,
} from '../output-formatters';
import type {
  ProjectDraftSaveStatus,
  ScopeNegotiationDraft,
} from '../draft-storage';
import type { EditableAcceptanceCriterion } from '../readiness-state';
import type { useEditableAnalysis } from '../useEditableAnalysis';
import type { RequesterRole } from '../requester-role';
import { recommendedWorkspaceStep } from '../workspace-guidance';
import { ClarificationFlow } from './ClarificationFlow';
import { DraftSaveIndicator } from './DraftSaveIndicator';
import { ScopeNegotiationPanel } from './ScopeNegotiationPanel';
import { ReadinessPanel } from './ReadinessPanel';
import { nextWorkspaceTabIndex } from './workspace-tabs';

type OutputSection =
  'brief' | 'deliverables' | 'questions' | 'scope' | 'readiness';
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
  requesterRole: RequesterRole;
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

export function OutputEditor({
  requesterRole,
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
    { id: 'deliverables', label: copy.output.deliverables, icon: ListChecks },
    {
      id: 'questions',
      label: copy.output.questions,
      icon: MessageCircleQuestion,
    },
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
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const currentQuestions = analysis.clarificationQuestions;
  const canOpenInterview =
    interviewSnapshot?.phase === 'reviewing' ||
    (interviewSnapshot?.phase !== 'complete' && currentQuestions.length > 0);
  const recommendedStep = recommendedWorkspaceStep({
    analysis,
    interviewSnapshot,
    readinessAssessment,
    hasReadinessEdits,
    scopeDraft,
  });
  const guidance = copy.workspace.steps[recommendedStep];
  const recommendedSection = {
    questions: null,
    reviewAnswers: null,
    scope: 'scope',
    agreement: 'scope',
    readiness: 'readiness',
    blockers: 'readiness',
    checklist: 'readiness',
    brief: 'brief',
    share: null,
  } as const;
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
      case 'deliverables':
        return formatDeliverablesForCopy(
          editor.deliverables,
          analysis.language,
        );
      case 'questions':
        return formatQuestionsForCopy(editor.questions, analysis.language);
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
    void onInterviewStart();
  };

  const closeClarification = () => {
    setIsClarificationClosing(true);
  };

  const followRecommendation = () => {
    if (
      recommendedStep === 'questions' ||
      recommendedStep === 'reviewAnswers'
    ) {
      openClarification();
    } else if (recommendedStep === 'share') {
      selectSection('brief');
      void copySection(
        formatBriefForCopy(
          analysis.brief,
          editor.briefValues,
          analysis.language,
        ),
      );
    } else {
      selectSection(recommendedSection[recommendedStep]);
    }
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
        <div className="output-editor__toolbar sticky top-16 z-20 -mx-5 -mt-5 bg-surface px-5 pb-2 pt-5 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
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
            {!isClarificationOpen ? (
              <div className="flex flex-wrap gap-2">
                {recommendedSection[recommendedStep] !== activeSection ? (
                  <Button
                    className="h-auto min-h-11 max-w-full rounded-lg px-4 py-2"
                    onClick={followRecommendation}
                    disabled={isBusy}
                    variant={
                      activeSection === 'scope' || activeSection === 'readiness'
                        ? 'secondary'
                        : 'primary'
                    }
                  >
                    {guidance.action}
                  </Button>
                ) : null}
                {activeSection === 'readiness' ? null : (
                  <Button
                    className="size-11 min-h-11 min-w-11 rounded-lg p-0"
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
                )}
              </div>
            ) : null}
          </div>

          {!isClarificationOpen ? (
            <p className="mt-3 max-w-2xl text-sm leading-6 text-text-secondary">
              {guidance[requesterRole]}
            </p>
          ) : null}

          {!isClarificationOpen ? (
            <div
              className="mt-3 flex gap-1 overflow-x-auto border-b border-border"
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
                  className={`flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus ${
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
                    className="size-4"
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
              error={clarificationError}
              isSubmitting={isClarifying}
              onAccept={onInterviewAccept}
              onAnswer={onInterviewAnswer}
              onClose={closeClarification}
              onFinish={onInterviewFinish}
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

          {activeSection === 'deliverables' ? (
            <div
              id="deliverables-panel"
              role="tabpanel"
              aria-labelledby="deliverables-tab"
            >
              {editor.deliverables.length === 0 ? (
                <p className="py-8 text-sm text-text-secondary">
                  {copy.output.noDeliverables}
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {editor.deliverables.map((deliverable) => (
                    <article key={deliverable.id} className="py-4">
                      <div className="flex items-start gap-3">
                        <input
                          id={`${deliverable.id}-completed`}
                          type="checkbox"
                          aria-label={copy.output.markComplete(
                            deliverable.name,
                          )}
                          className="mt-1 size-4 shrink-0 accent-accent"
                          checked={deliverable.completed}
                          onChange={(event) => {
                            markEdited();
                            editor.updateDeliverable(deliverable.id, {
                              completed: event.target.checked,
                            });
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <label
                            htmlFor={`${deliverable.id}-name`}
                            className="sr-only"
                          >
                            {copy.output.deliverableName}
                          </label>
                          <input
                            id={`${deliverable.id}-name`}
                            className="output-editor__title-input h-10 w-full rounded-md border px-3 text-sm font-medium text-foreground transition-[background-color,border-color,box-shadow] duration-150 placeholder:text-text-muted focus-visible:border-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/20"
                            value={deliverable.name}
                            onChange={(event) => {
                              markEdited();
                              editor.updateDeliverable(deliverable.id, {
                                name: event.target.value,
                              });
                            }}
                          />
                          <label
                            htmlFor={`${deliverable.id}-description`}
                            className="sr-only"
                          >
                            {copy.output.deliverableDescription}
                          </label>
                          <AutoResizeTextarea
                            id={`${deliverable.id}-description`}
                            className="output-editor__field mt-2"
                            textareaSize="compact"
                            value={deliverable.description}
                            onChange={(event) => {
                              markEdited();
                              editor.updateDeliverable(deliverable.id, {
                                description: event.target.value,
                              });
                            }}
                          />
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {activeSection === 'questions' ? (
            <div
              id="questions-panel"
              role="tabpanel"
              aria-labelledby="questions-tab"
            >
              {canOpenInterview &&
              recommendedStep !== 'questions' &&
              recommendedStep !== 'reviewAnswers' ? (
                <Button
                  className="mt-4"
                  variant="secondary"
                  disabled={isBusy}
                  onClick={openClarification}
                >
                  {copy.output.answerQuestions()}
                </Button>
              ) : null}
              {editor.questions.length === 0 ? (
                <p className="py-8 text-sm text-text-secondary">
                  {copy.output.noQuestions}
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {editor.questions.map((question, index) => (
                    <article key={question.id} className="py-4">
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-xs text-text-muted">
                            {copy.output.question(index + 1)}
                          </span>
                          <label className="flex items-center gap-2 text-xs text-text-secondary">
                            {copy.output.priority}
                            <select
                              className="h-8 rounded-sm border border-border-strong bg-surface px-2 text-xs text-foreground focus-visible:border-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/20"
                              value={question.priority}
                              onChange={(event) => {
                                markEdited();
                                editor.updateQuestion(question.id, {
                                  priority: event.target
                                    .value as typeof question.priority,
                                });
                              }}
                            >
                              <option value="high">{copy.output.high}</option>
                              <option value="medium">
                                {copy.output.medium}
                              </option>
                              <option value="low">{copy.output.low}</option>
                            </select>
                          </label>
                        </div>
                        <div className="mt-2">
                          <label
                            htmlFor={`${question.id}-question`}
                            className="sr-only"
                          >
                            {copy.output.question(index + 1)}
                          </label>
                          <AutoResizeTextarea
                            id={`${question.id}-question`}
                            className="output-editor__field"
                            textareaSize="compact"
                            value={question.question}
                            onChange={(event) => {
                              markEdited();
                              editor.updateQuestion(question.id, {
                                question: event.target.value,
                              });
                            }}
                          />
                          {question.suggestedAnswers.length > 0 ? (
                            <ul className="mt-2 space-y-1 text-xs leading-5 text-text-secondary">
                              {question.suggestedAnswers.map((option) => (
                                <li key={option.label}>
                                  {option.label}
                                  {option.tradeoff === null
                                    ? ''
                                    : ` — ${option.tradeoff}`}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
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
