import {
  Check,
  Clipboard,
  FileText,
  ListChecks,
  MessageCircleQuestion,
} from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Textarea } from '../../../components/ui/Textarea';
import type { AnalyzeResponse } from '../../../lib/briefs-api';
import {
  briefFieldDefinitions,
  formatBriefForCopy,
  formatDeliverablesForCopy,
  formatQuestionsForCopy,
} from '../output-formatters';
import type { useEditableAnalysis } from '../useEditableAnalysis';

type OutputSection = 'brief' | 'deliverables' | 'questions';
type CopyStatus = 'copied' | 'error' | 'idle';

type OutputEditorProps = {
  analysis: AnalyzeResponse;
  editor: ReturnType<typeof useEditableAnalysis>;
};

const sections = [
  { id: 'brief', label: 'Project brief', icon: FileText },
  { id: 'deliverables', label: 'Deliverables checklist', icon: ListChecks },
  {
    id: 'questions',
    label: 'Client questions',
    icon: MessageCircleQuestion,
  },
] as const satisfies ReadonlyArray<{
  id: OutputSection;
  label: string;
  icon: typeof FileText;
}>;

const statusClassNames = {
  confirmed: 'text-positive',
  unclear: 'text-caution',
  missing: 'text-text-muted',
} as const;

export function OutputEditor({ analysis, editor }: OutputEditorProps) {
  const [activeSection, setActiveSection] = useState<OutputSection>('brief');
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');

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
    setCopyStatus('idle');
  };

  const markEdited = () => setCopyStatus('idle');

  return (
    <section className="min-w-0 bg-background" aria-labelledby="output-heading">
      <div className="px-6 py-8 sm:px-8 lg:px-8 xl:px-12">
        <div className="flex flex-col justify-between gap-5 border-b border-border pb-5 sm:flex-row sm:items-end">
          <div>
            <h2 id="output-heading" className="text-xl font-medium">
              Analysis output
            </h2>
            <p className="mt-2 text-sm text-text-secondary">
              Review and edit the generated document before sharing it.
            </p>
          </div>
          <Button variant="secondary" onClick={() => void copySection()}>
            {copyStatus === 'copied' ? (
              <Check aria-hidden="true" />
            ) : (
              <Clipboard aria-hidden="true" />
            )}
            {copyStatus === 'copied' ? 'Copied' : 'Copy section'}
          </Button>
        </div>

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
          <div
            id="brief-panel"
            role="tabpanel"
            aria-labelledby="brief-tab"
            className="divide-y divide-border"
          >
            {briefFieldDefinitions.map(([key, label]) => {
              const field = analysis.brief[key];

              return (
                <div key={key} className="py-6">
                  <div className="flex items-baseline justify-between gap-4">
                    <label
                      htmlFor={`brief-${key}`}
                      className="text-sm font-medium"
                    >
                      {label}
                    </label>
                    <span
                      className={`text-xs capitalize ${statusClassNames[field.status]}`}
                    >
                      {field.status}
                    </span>
                  </div>
                  <Textarea
                    id={`brief-${key}`}
                    className="mt-2"
                    textareaSize="compact"
                    value={editor.briefValues[key]}
                    onChange={(event) => {
                      markEdited();
                      editor.updateBriefField(key, event.target.value);
                    }}
                  />
                </div>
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
                No confirmed implementation deliverables were identified.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {editor.deliverables.map((deliverable) => (
                  <article key={deliverable.id} className="py-6">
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
                      <div className="min-w-0 flex-1 space-y-4">
                        <div>
                          <label
                            htmlFor={`${deliverable.id}-name`}
                            className="text-xs font-medium text-text-secondary"
                          >
                            Deliverable
                          </label>
                          <input
                            id={`${deliverable.id}-name`}
                            className="mt-1 h-10 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-foreground shadow-control transition-[background-color,border-color,box-shadow] duration-150 placeholder:text-text-muted hover:border-foreground/30 focus-visible:border-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/20"
                            value={deliverable.name}
                            onChange={(event) => {
                              markEdited();
                              editor.updateDeliverable(deliverable.id, {
                                name: event.target.value,
                              });
                            }}
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`${deliverable.id}-description`}
                            className="text-xs font-medium text-text-secondary"
                          >
                            Description
                          </label>
                          <Textarea
                            id={`${deliverable.id}-description`}
                            className="mt-1"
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
                        <p className="text-xs text-text-muted">
                          {deliverable.id} · Requirements:{' '}
                          {deliverable.requirementIds.join(', ')}
                        </p>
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
                  <article key={question.id} className="py-6">
                    <div className="flex items-start gap-4">
                      <span className="mt-2 text-sm tabular-nums text-text-muted">
                        {index + 1}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor={`${question.id}-question`}
                          className="sr-only"
                        >
                          Question {index + 1}
                        </label>
                        <Textarea
                          id={`${question.id}-question`}
                          textareaSize="compact"
                          value={question.question}
                          onChange={(event) => {
                            markEdited();
                            editor.updateQuestion(question.id, {
                              question: event.target.value,
                            });
                          }}
                        />
                        <div className="mt-3 flex flex-col justify-between gap-3 text-xs sm:flex-row sm:items-center">
                          <label className="flex items-center gap-2 text-text-secondary">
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
                          <span className="text-text-muted">
                            {question.id} · Requirements:{' '}
                            {question.requirementIds.join(', ')}
                          </span>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
