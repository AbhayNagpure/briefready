import {
  Check,
  Clipboard,
  FileText,
  ListChecks,
  MessageCircleQuestion,
  Pencil,
} from 'lucide-react';
import { useState } from 'react';

import { AutoResizeTextarea } from '../../../components/ui/AutoResizeTextarea';
import { Button } from '../../../components/ui/Button';
import type {
  AnalyzeResponse,
  ClarificationAnswer,
} from '../../../lib/briefs-api';
import {
  languageName,
  uiCopy,
  type ContentLanguage,
} from '../../../lib/language';
import {
  briefFieldGroupsFor,
  formatBriefForCopy,
  formatDeliverablesForCopy,
  formatQuestionsForCopy,
  type BriefFieldKey,
} from '../output-formatters';
import type { useEditableAnalysis } from '../useEditableAnalysis';
import { ClarificationFlow } from './ClarificationFlow';

type OutputSection = 'brief' | 'deliverables' | 'questions';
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
  analysis: AnalyzeResponse;
  clarificationError: string | null;
  editor: ReturnType<typeof useEditableAnalysis>;
  isClarifying: boolean;
  language: ContentLanguage;
  onClarify: (answers: ClarificationAnswer[]) => Promise<boolean>;
};

export function OutputEditor({
  analysis,
  clarificationError,
  editor,
  isClarifying,
  language,
  onClarify,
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
  ] as const satisfies ReadonlyArray<{
    id: OutputSection;
    label: string;
    icon: typeof FileText;
  }>;
  const statusPresentation = {
    confirmed: { className: 'text-positive', label: copy.output.ready },
    unclear: { className: 'text-caution', label: copy.output.unclear },
    missing: { className: 'text-text-muted', label: copy.output.missing },
  } as const;
  const resultCopy = uiCopy[analysis.language];
  const briefFieldGroups = briefFieldGroupsFor(language);
  const [activeSection, setActiveSection] = useState<OutputSection>('brief');
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const [isClarificationOpen, setIsClarificationOpen] = useState(false);
  const [isClarificationClosing, setIsClarificationClosing] = useState(false);
  const [editingBriefField, setEditingBriefField] =
    useState<BriefFieldKey | null>(null);
  const currentQuestions = analysis.clarificationQuestions;

  const sectionText = () => {
    switch (activeSection) {
      case 'brief':
        return formatBriefForCopy(analysis.brief, editor.briefValues, language);
      case 'deliverables':
        return formatDeliverablesForCopy(editor.deliverables, language);
      case 'questions':
        return formatQuestionsForCopy(editor.questions, language);
    }
  };

  const copySection = async () => {
    try {
      await copyText(sectionText());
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
  };

  const closeClarification = () => {
    setIsClarificationClosing(true);
  };

  return (
    <section
      className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface lg:col-start-2 lg:row-start-1"
      aria-labelledby="output-heading"
    >
      <div className="px-6 py-8 sm:px-8 lg:px-8 xl:px-12">
        <div className="flex flex-col justify-between gap-5 border-b border-border pb-4 sm:flex-row sm:items-center">
          <h2 id="output-heading" className="text-xl font-medium">
            {copy.workspace.title}
          </h2>
          {!isClarificationOpen ? (
            <div className="flex flex-wrap gap-2">
              {currentQuestions.length > 0 ? (
                <Button onClick={openClarification} disabled={isClarifying}>
                  <MessageCircleQuestion aria-hidden="true" />
                  {copy.output.answerQuestions(currentQuestions.length)}
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => void copySection()}>
                {copyStatus === 'copied' ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Clipboard aria-hidden="true" />
                )}
                {copyStatus === 'copied'
                  ? copy.output.copied
                  : copy.output.copy}
              </Button>
            </div>
          ) : null}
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
              onClose={closeClarification}
              onSubmit={onClarify}
              questions={currentQuestions}
              language={language}
            />
          </div>
        ) : null}

        <div className={isClarificationOpen ? 'hidden' : undefined}>
          <div
            className="mt-6 flex gap-1 overflow-x-auto border-b border-border"
            role="tablist"
            aria-label={copy.output.sectionsLabel}
          >
            {sections.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                id={`${id}-tab`}
                type="button"
                role="tab"
                aria-selected={activeSection === id}
                aria-controls={`${id}-panel`}
                className={`flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors duration-150 ${
                  activeSection === id
                    ? 'border-accent text-foreground'
                    : 'border-transparent text-text-secondary hover:border-border-strong hover:text-foreground'
                }`}
                onClick={() => selectSection(id)}
              >
                <Icon aria-hidden="true" className="size-4" strokeWidth={1.5} />
                {label}
              </button>
            ))}
          </div>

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
              {briefFieldGroups.map((group, groupIndex) => (
                <section
                  key={group.label}
                  aria-labelledby={`brief-group-${groupIndex}`}
                  className="pt-6"
                >
                  <div className="mb-3 flex items-baseline justify-between gap-4 px-1">
                    <h3
                      id={`brief-group-${groupIndex}`}
                      className="text-base font-medium"
                    >
                      {group.label}
                    </h3>
                    <p className="text-xs tabular-nums text-text-muted">
                      {copy.output.groupProgress(
                        group.fields.filter(
                          ([key]) => analysis.brief[key].status === 'confirmed',
                        ).length,
                        group.fields.filter(
                          ([key]) => analysis.brief[key].status !== 'confirmed',
                        ).length,
                      )}
                    </p>
                  </div>
                  <dl className="overflow-hidden rounded-xl border border-border bg-background">
                    {group.fields.map(([key, label]) => {
                      const field = analysis.brief[key];
                      const isEditing = editingBriefField === key;
                      const value = editor.briefValues[key];

                      return (
                        <div
                          key={key}
                          className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 border-b border-border px-4 py-4 last:border-b-0 sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:px-5 sm:py-5"
                        >
                          <dt className="min-w-0 text-sm font-medium sm:pt-0.5">
                            {isEditing ? (
                              <label htmlFor={`brief-${key}`}>{label}</label>
                            ) : (
                              label
                            )}
                            <span className="mt-1.5 flex items-center gap-2 text-xs font-normal">
                              <span
                                aria-hidden="true"
                                className={`size-1.5 shrink-0 rounded-sm ${
                                  field.status === 'confirmed'
                                    ? 'bg-positive'
                                    : field.status === 'unclear'
                                      ? 'bg-caution'
                                      : 'bg-text-muted'
                                }`}
                              />
                              <span
                                className={
                                  statusPresentation[field.status].className
                                }
                              >
                                {statusPresentation[field.status].label}
                              </span>
                            </span>
                          </dt>
                          <dd className="col-span-2 min-w-0 text-sm leading-6 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                            {isEditing ? (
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
                            ) : field.status === 'missing' ? (
                              <span className="text-text-muted">
                                {resultCopy.output.notDecided}
                              </span>
                            ) : (
                              <span className="block text-foreground">
                                {value.split('\n').map((line, lineIndex) => {
                                  const trimmedLine = line.trim();

                                  if (trimmedLine.length === 0) {
                                    return (
                                      <span
                                        key={`${key}-space-${lineIndex}`}
                                        aria-hidden="true"
                                        className="block h-2"
                                      />
                                    );
                                  }

                                  if (trimmedLine.endsWith(':')) {
                                    return (
                                      <span
                                        key={`${key}-heading-${lineIndex}`}
                                        className="mt-2 block text-xs font-medium text-text-secondary first:mt-0"
                                      >
                                        {trimmedLine.slice(0, -1)}
                                      </span>
                                    );
                                  }

                                  if (trimmedLine.startsWith('- ')) {
                                    return (
                                      <span
                                        key={`${key}-item-${lineIndex}`}
                                        className="flex gap-2"
                                      >
                                        <span
                                          aria-hidden="true"
                                          className="text-text-muted"
                                        >
                                          —
                                        </span>
                                        <span>{trimmedLine.slice(2)}</span>
                                      </span>
                                    );
                                  }

                                  const separatorIndex =
                                    trimmedLine.indexOf(': ');
                                  if (separatorIndex > 0) {
                                    const heading = trimmedLine.slice(
                                      0,
                                      separatorIndex,
                                    );
                                    const content = trimmedLine.slice(
                                      separatorIndex + 2,
                                    );

                                    return (
                                      <span
                                        key={`${key}-detail-${lineIndex}`}
                                        className="mt-2 block first:mt-0"
                                      >
                                        <span className="block text-xs font-medium text-text-secondary">
                                          {heading}
                                        </span>
                                        <span className="block">
                                          {content ===
                                          resultCopy.requirements.pendingValue
                                            ? resultCopy.output.notDecided
                                            : content}
                                        </span>
                                      </span>
                                    );
                                  }

                                  return (
                                    <span
                                      key={`${key}-line-${lineIndex}`}
                                      className="block"
                                    >
                                      {line}
                                    </span>
                                  );
                                })}
                              </span>
                            )}
                          </dd>
                          <dd className="col-start-2 row-start-1 text-right sm:col-start-3">
                            <button
                              type="button"
                              className="inline-flex size-8 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                              aria-label={
                                isEditing
                                  ? copy.output.finishEditing(label)
                                  : copy.output.editField(label)
                              }
                              title={
                                isEditing ? copy.output.done : copy.output.edit
                              }
                              onClick={() =>
                                setEditingBriefField(isEditing ? null : key)
                              }
                            >
                              {isEditing ? (
                                <Check
                                  aria-hidden="true"
                                  className="size-4"
                                  strokeWidth={1.5}
                                />
                              ) : (
                                <Pencil
                                  aria-hidden="true"
                                  className="size-4"
                                  strokeWidth={1.5}
                                />
                              )}
                            </button>
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </section>
              ))}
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
        </div>
      </div>
    </section>
  );
}
