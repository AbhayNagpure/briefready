import {
  Check,
  Clipboard,
  FileText,
  ListChecks,
  MessageCircleQuestion,
} from 'lucide-react';
import { useState } from 'react';

import { AutoResizeTextarea } from '../../../components/ui/AutoResizeTextarea';
import { Button } from '../../../components/ui/Button';
import type {
  AnalyzeResponse,
  ClarificationAnswer,
} from '../../../lib/briefs-api';
import {
  briefFieldGroups,
  formatBriefForCopy,
  formatDeliverablesForCopy,
  formatQuestionsForCopy,
  type BriefFieldKey,
} from '../output-formatters';
import type { useEditableAnalysis } from '../useEditableAnalysis';
import { ClarificationFlow } from './ClarificationFlow';

type OutputSection = 'brief' | 'deliverables' | 'questions';
type CopyStatus = 'copied' | 'error' | 'idle';

type OutputEditorProps = {
  analysis: AnalyzeResponse;
  clarificationError: string | null;
  editor: ReturnType<typeof useEditableAnalysis>;
  isClarifying: boolean;
  onClarify: (answers: ClarificationAnswer[]) => Promise<boolean>;
};

const sections = [
  { id: 'brief', label: 'Brief', icon: FileText },
  { id: 'deliverables', label: 'Deliverables', icon: ListChecks },
  {
    id: 'questions',
    label: 'Questions',
    icon: MessageCircleQuestion,
  },
] as const satisfies ReadonlyArray<{
  id: OutputSection;
  label: string;
  icon: typeof FileText;
}>;

const statusPresentation = {
  confirmed: { className: 'text-positive', label: 'Ready' },
  unclear: { className: 'text-caution', label: 'Needs clarity' },
  missing: { className: 'text-text-muted', label: 'Not provided' },
} as const;

export function OutputEditor({
  analysis,
  clarificationError,
  editor,
  isClarifying,
  onClarify,
}: OutputEditorProps) {
  const [activeSection, setActiveSection] = useState<OutputSection>('brief');
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const [isClarificationOpen, setIsClarificationOpen] = useState(false);
  const [editingBriefField, setEditingBriefField] =
    useState<BriefFieldKey | null>(null);
  const currentQuestions = analysis.clarificationQuestions;

  const sectionText = () => {
    switch (activeSection) {
      case 'brief':
        return formatBriefForCopy(analysis.brief, editor.briefValues);
      case 'deliverables':
        return formatDeliverablesForCopy(editor.deliverables);
      case 'questions':
        return formatQuestionsForCopy(editor.questions);
    }
  };

  const copySection = async () => {
    try {
      await navigator.clipboard.writeText(sectionText());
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

  return (
    <section
      className="min-w-0 bg-background lg:col-start-2 lg:row-start-1"
      aria-labelledby="output-heading"
    >
      <div className="px-6 py-8 sm:px-8 lg:px-8 xl:px-12">
        <div className="flex flex-col justify-between gap-5 border-b border-border pb-4 sm:flex-row sm:items-center">
          <h2 id="output-heading" className="text-xl font-medium">
            Your project plan
          </h2>
          {!isClarificationOpen ? (
            <div className="flex flex-wrap gap-2">
              {currentQuestions.length > 0 ? (
                <Button
                  onClick={() => {
                    setEditingBriefField(null);
                    setIsClarificationOpen(true);
                  }}
                  disabled={isClarifying}
                >
                  <MessageCircleQuestion aria-hidden="true" />
                  Answer {currentQuestions.length}{' '}
                  {currentQuestions.length === 1 ? 'question' : 'questions'}
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => void copySection()}>
                {copyStatus === 'copied' ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Clipboard aria-hidden="true" />
                )}
                {copyStatus === 'copied' ? 'Copied' : 'Copy'}
              </Button>
            </div>
          ) : null}
        </div>

        {isClarificationOpen ? (
          <div className="mt-6 max-w-2xl rounded-xl border border-border bg-surface px-4 py-5 sm:px-6">
            <ClarificationFlow
              error={clarificationError}
              isSubmitting={isClarifying}
              onClose={() => setIsClarificationOpen(false)}
              onSubmit={onClarify}
              questions={currentQuestions}
            />
          </div>
        ) : null}

        <div className={isClarificationOpen ? 'hidden' : undefined}>
          <div
            className="mt-6 flex gap-1 overflow-x-auto border-b border-border"
            role="tablist"
            aria-label="Analysis outputs"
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
              ? 'The current section was copied to the clipboard'
              : copyStatus === 'error'
                ? 'The current section could not be copied'
                : ''}
          </p>

          {copyStatus === 'error' ? (
            <p role="alert" className="mt-4 text-sm text-negative">
              Clipboard access was unavailable. Select the text and copy it
              manually.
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
                  <h3
                    id={`brief-group-${groupIndex}`}
                    className="text-sm font-medium"
                  >
                    {group.label}
                  </h3>
                  <dl className="mt-2 border-y border-border">
                    {group.fields.map(([key, label]) => {
                      const field = analysis.brief[key];
                      const isEditing = editingBriefField === key;

                      return (
                        <div
                          key={key}
                          className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 border-b border-border py-3 last:border-b-0 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:gap-x-6"
                        >
                          <dt className="min-w-0 text-sm font-medium">
                            {isEditing ? (
                              <label htmlFor={`brief-${key}`}>{label}</label>
                            ) : (
                              label
                            )}
                            <span
                              className={`mt-1 block text-xs font-normal ${statusPresentation[field.status].className}`}
                            >
                              {statusPresentation[field.status].label}
                            </span>
                          </dt>
                          <dd className="col-span-2 min-w-0 whitespace-pre-wrap text-sm leading-6 sm:col-span-1 sm:col-start-2 sm:row-start-1">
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
                            ) : (
                              <span
                                className={
                                  field.status === 'missing'
                                    ? 'text-text-muted'
                                    : 'text-foreground'
                                }
                              >
                                {editor.briefValues[key]}
                              </span>
                            )}
                          </dd>
                          <dd className="col-start-2 row-start-1 text-right sm:col-start-3">
                            <button
                              type="button"
                              className="text-xs font-medium text-text-secondary underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                              onClick={() =>
                                setEditingBriefField(isEditing ? null : key)
                              }
                            >
                              {isEditing ? 'Done' : 'Edit'}
                              <span className="sr-only"> {label}</span>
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
                  No confirmed implementation deliverables were identified.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {editor.deliverables.map((deliverable) => (
                    <article key={deliverable.id} className="py-4">
                      <div className="flex items-start gap-3">
                        <input
                          id={`${deliverable.id}-completed`}
                          type="checkbox"
                          aria-label={`Mark ${deliverable.name} complete`}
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
                            Deliverable name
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
                            Deliverable description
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
                  No unresolved requirements need clarification.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {editor.questions.map((question, index) => (
                    <article key={question.id} className="py-4">
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-xs text-text-muted">
                            Question {index + 1}
                          </span>
                          <label className="flex items-center gap-2 text-xs text-text-secondary">
                            Priority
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
                              <option value="high">High</option>
                              <option value="medium">Medium</option>
                              <option value="low">Low</option>
                            </select>
                          </label>
                        </div>
                        <div className="mt-2">
                          <label
                            htmlFor={`${question.id}-question`}
                            className="sr-only"
                          >
                            Question {index + 1}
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
