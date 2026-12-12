import {
  AlertTriangle,
  CheckCircle2,
  CircleHelp,
  ClipboardCheck,
  Copy,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useState } from 'react';

import { AutoResizeTextarea } from '../../../components/ui/AutoResizeTextarea';
import { Button } from '../../../components/ui/Button';
import type {
  AnalyzeResponse,
  ReadinessAssessment,
} from '../../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../../lib/language';
import type { EditableDeliverable } from '../output-formatters';
import {
  displayedReadinessStatus,
  partitionReadinessDecisions,
  type EditableAcceptanceCriterion,
} from '../readiness-state';

type ReadinessPanelProps = {
  analysis: AnalyzeResponse;
  assessment: ReadinessAssessment | null;
  criteria: readonly EditableAcceptanceCriterion[];
  deliverables: readonly EditableDeliverable[];
  error: string | null;
  hasUnapprovedEdits: boolean;
  isApproving: boolean;
  isGenerating: boolean;
  language: ContentLanguage;
  onApprove: () => Promise<boolean>;
  onCopy: () => Promise<boolean>;
  onGenerate: () => Promise<boolean>;
  onResolveBlockers: () => void;
  onUpdateCriterion: (criterionId: string, statement: string) => void;
};

export function ReadinessPanel({
  analysis,
  assessment,
  criteria,
  deliverables,
  error,
  hasUnapprovedEdits,
  isApproving,
  isGenerating,
  language,
  onApprove,
  onCopy,
  onGenerate,
  onResolveBlockers,
  onUpdateCriterion,
}: ReadinessPanelProps) {
  const copy = uiCopy[language].readiness;
  const [isConfirmingApproval, setIsConfirmingApproval] = useState(false);
  const [copyResult, setCopyResult] = useState<'copied' | 'error' | null>(null);
  const isBusy = isApproving || isGenerating;

  if (assessment === null) {
    return (
      <div
        id="readiness-panel"
        role="tabpanel"
        aria-labelledby="readiness-tab"
        className="py-5"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <h3 className="text-base font-semibold">{copy.title}</h3>
            <p className="mt-1 text-sm leading-6 text-text-secondary">
              {copy.description}
            </p>
          </div>
          <Button disabled={isBusy} onClick={() => void onGenerate()}>
            {isGenerating ? copy.checking : copy.check}
          </Button>
        </div>
        {error !== null ? (
          <div
            role="alert"
            className="mt-4 flex flex-col gap-3 rounded-lg border border-negative/40 bg-negative/5 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="text-negative">{error}</span>
            <Button
              disabled={isBusy}
              onClick={() => void onGenerate()}
              variant="secondary"
            >
              {copy.retry}
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  const decisions = partitionReadinessDecisions(assessment);
  const status = displayedReadinessStatus(assessment, hasUnapprovedEdits);
  const statusPresentation = {
    blocked: {
      icon: ShieldAlert,
      label: copy.blocked,
      className: 'border-negative/40 bg-negative/5 text-negative',
    },
    needs_acceptance_review: {
      icon: ClipboardCheck,
      label: copy.needsReview,
      className: 'border-caution/40 bg-caution/5 text-caution',
    },
    ready_to_start: {
      icon: CheckCircle2,
      label: copy.ready,
      className: 'border-positive/40 bg-positive/5 text-positive',
    },
  } as const;
  const currentStatus = statusPresentation[status];
  const StatusIcon = currentStatus.icon;
  const requirementById = new Map(
    analysis.requirements.map((requirement) => [requirement.id, requirement]),
  );
  const criteriaByDeliverable = new Map<
    string,
    EditableAcceptanceCriterion[]
  >();
  criteria.forEach((criterion) => {
    const values = criteriaByDeliverable.get(criterion.deliverableId) ?? [];
    values.push(criterion);
    criteriaByDeliverable.set(criterion.deliverableId, values);
  });
  const acceptanceDeliverables = deliverables.filter((deliverable) =>
    criteriaByDeliverable.has(deliverable.id),
  );
  const hasValidCriteria =
    criteria.length > 0 &&
    criteria.every(({ statement }) => statement.trim().length > 0);
  const canResolveBlockers =
    decisions.blocking.length > 0 &&
    analysis.clarificationQuestions.some((question) =>
      question.requirementIds.some((requirementId) =>
        decisions.blocking.some(
          (decision) => decision.requirementId === requirementId,
        ),
      ),
    );

  const decisionList = (
    decisionItems: ReadinessAssessment['unresolvedDecisions'],
    fallbackReason: string,
  ) => (
    <ul className="mt-3 space-y-2">
      {decisionItems.map((decision) => {
        const requirement = requirementById.get(decision.requirementId);
        const question = analysis.clarificationQuestions.find(
          ({ requirementIds }) =>
            requirementIds.includes(decision.requirementId),
        );

        return (
          <li
            key={decision.requirementId}
            className="rounded-lg border border-border bg-background px-3 py-3"
          >
            <p className="text-sm font-medium">
              {question?.question ?? requirement?.label}
            </p>
            <p className="mt-1 text-xs leading-5 text-text-secondary">
              {question?.whyItMatters ?? fallbackReason}
            </p>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div
      id="readiness-panel"
      role="tabpanel"
      aria-labelledby="readiness-tab"
      className="py-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-base font-semibold">{copy.title}</h3>
          <p className="mt-1 text-sm leading-6 text-text-secondary">
            {copy.description}
          </p>
        </div>
        <Button
          disabled={isBusy}
          onClick={() => void onGenerate()}
          variant="secondary"
        >
          <RefreshCw aria-hidden="true" />
          {isGenerating ? copy.checking : copy.check}
        </Button>
      </div>

      <div
        role="status"
        className={`mt-5 flex items-center gap-2 rounded-lg border px-3 py-3 text-sm font-medium ${currentStatus.className}`}
      >
        <StatusIcon aria-hidden="true" className="size-5" strokeWidth={1.5} />
        {currentStatus.label}
      </div>

      {error !== null ? (
        <p role="alert" className="mt-4 text-sm text-negative">
          {error}
        </p>
      ) : null}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="blocking-decisions-heading">
          <div className="flex items-center justify-between gap-3">
            <h4
              id="blocking-decisions-heading"
              className="text-sm font-semibold"
            >
              {copy.blocking}
            </h4>
            <span className="text-xs tabular-nums text-text-secondary">
              {decisions.blocking.length}
            </span>
          </div>
          {decisions.blocking.length === 0 ? (
            <p className="mt-3 text-sm text-text-secondary">
              {copy.noBlocking}
            </p>
          ) : (
            decisionList(decisions.blocking, copy.blockingReason)
          )}
          {canResolveBlockers ? (
            <Button
              className="mt-3"
              disabled={isBusy}
              onClick={onResolveBlockers}
              variant="secondary"
            >
              <CircleHelp aria-hidden="true" />
              {copy.resolve}
            </Button>
          ) : null}
        </section>

        <section aria-labelledby="non-blocking-decisions-heading">
          <div className="flex items-center justify-between gap-3">
            <h4
              id="non-blocking-decisions-heading"
              className="text-sm font-semibold"
            >
              {copy.nonBlocking}
            </h4>
            <span className="text-xs tabular-nums text-text-secondary">
              {decisions.nonBlocking.length}
            </span>
          </div>
          {decisions.nonBlocking.length === 0 ? (
            <p className="mt-3 text-sm text-text-secondary">
              {copy.noNonBlocking}
            </p>
          ) : (
            decisionList(decisions.nonBlocking, copy.nonBlockingReason)
          )}
        </section>
      </div>

      <section className="mt-7" aria-labelledby="acceptance-criteria-heading">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h4
            id="acceptance-criteria-heading"
            className="text-sm font-semibold"
          >
            {copy.criteria}
          </h4>
          <Button
            disabled={criteria.length === 0 || isBusy}
            onClick={() => {
              setCopyResult(null);
              void onCopy().then((copied) =>
                setCopyResult(copied ? 'copied' : 'error'),
              );
            }}
            variant="secondary"
          >
            <Copy aria-hidden="true" />
            {copyResult === 'copied'
              ? copy.copiedChecklist
              : copy.copyChecklist}
          </Button>
        </div>

        {copyResult === 'error' ? (
          <p role="alert" className="mt-3 text-sm text-negative">
            {copy.copyFailed}
          </p>
        ) : null}

        {acceptanceDeliverables.length === 0 ? (
          <p className="mt-3 text-sm text-text-secondary">{copy.noCriteria}</p>
        ) : (
          <div className="mt-3 space-y-3">
            {acceptanceDeliverables.map((deliverable) => (
              <section
                key={deliverable.id}
                className="rounded-lg border border-border bg-background p-4"
              >
                <h5 className="text-sm font-semibold">{deliverable.name}</h5>
                <div className="mt-3 space-y-2">
                  {(criteriaByDeliverable.get(deliverable.id) ?? []).map(
                    (criterion, index) => (
                      <div
                        key={criterion.id}
                        className="flex items-start gap-2"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent"
                        />
                        <label className="min-w-0 flex-1">
                          <span className="sr-only">
                            {copy.criterion(index + 1)}
                          </span>
                          <AutoResizeTextarea
                            className="output-editor__field"
                            textareaSize="compact"
                            value={criterion.statement}
                            onChange={(event) => {
                              setCopyResult(null);
                              onUpdateCriterion(
                                criterion.id,
                                event.target.value,
                              );
                            }}
                          />
                        </label>
                      </div>
                    ),
                  )}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      {assessment.acceptanceCriteriaApproved && !hasUnapprovedEdits ? (
        <div className="mt-5 flex gap-3 rounded-lg border border-positive/40 bg-positive/5 px-4 py-3">
          <CheckCircle2
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-positive"
            strokeWidth={1.5}
          />
          <div>
            <p className="text-sm font-medium text-positive">{copy.approved}</p>
            {decisions.blocking.length > 0 ? (
              <p className="mt-1 text-xs leading-5 text-text-secondary">
                {copy.approvedWithBlockers}
              </p>
            ) : null}
          </div>
        </div>
      ) : isConfirmingApproval ? (
        <div className="mt-5 rounded-lg border border-caution/50 bg-accent-soft p-4">
          <h4 className="font-semibold">{copy.confirmApproval}</h4>
          <p className="mt-1 text-sm leading-6 text-text-secondary">
            {copy.confirmApprovalDescription}
          </p>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button
              disabled={isBusy}
              onClick={() => setIsConfirmingApproval(false)}
              variant="secondary"
            >
              {copy.cancel}
            </Button>
            <Button
              disabled={isBusy || !hasValidCriteria}
              onClick={() => {
                void onApprove().then((approved) => {
                  if (approved) {
                    setIsConfirmingApproval(false);
                  }
                });
              }}
            >
              {isApproving ? copy.approving : copy.confirm}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex justify-end">
          <Button
            disabled={isBusy || !hasValidCriteria}
            onClick={() => setIsConfirmingApproval(true)}
          >
            <ClipboardCheck aria-hidden="true" />
            {copy.approve}
          </Button>
        </div>
      )}

      {status === 'blocked' ? (
        <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-text-secondary">
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-caution"
          />
          {copy.blockingReason}
        </p>
      ) : null}
    </div>
  );
}
