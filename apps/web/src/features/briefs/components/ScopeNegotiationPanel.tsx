import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Copy,
  RefreshCw,
  Send,
  WalletCards,
} from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../../components/ui/Button';
import type {
  AnalyzeResponse,
  ScopeNegotiation,
} from '../../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../../lib/language';
import {
  markScopeDraftAsSent,
  type ScopeNegotiationDraft,
} from '../draft-storage';
import type {
  EditableDeliverable,
  ScopePriorityAssignments,
} from '../output-formatters';

type ScopePriority = ScopePriorityAssignments[number]['priority'];

type ScopeNegotiationPanelProps = {
  analysis: AnalyzeResponse;
  deliverables: readonly EditableDeliverable[];
  error: string | null;
  isApplying: boolean;
  isGenerating: boolean;
  language: ContentLanguage;
  negotiation: ScopeNegotiation | null;
  scopeDraft: ScopeNegotiationDraft | null;
  onAgree: (
    proposalId: string,
    priorities: ScopePriorityAssignments,
  ) => Promise<boolean>;
  onCopy: (
    proposalId: string,
    priorities: ScopePriorityAssignments,
  ) => Promise<boolean>;
  onGenerate: () => Promise<boolean>;
  onScopeDraftChange: (draft: ScopeNegotiationDraft) => void;
};

const priorityOrder = ['essential', 'optional', 'deferred'] as const;

export function ScopeNegotiationPanel({
  analysis,
  deliverables,
  error,
  isApplying,
  isGenerating,
  language,
  negotiation,
  scopeDraft,
  onAgree,
  onCopy,
  onGenerate,
  onScopeDraftChange,
}: ScopeNegotiationPanelProps) {
  const copy = uiCopy[language].negotiation;
  const firstProposal = negotiation?.proposals[0];
  const selectedProposalId =
    scopeDraft?.selectedProposalId ?? firstProposal?.id ?? null;
  const priorities = scopeDraft?.priorities ?? firstProposal?.priorities ?? [];
  const status =
    scopeDraft?.status ??
    (analysis.scopeOverlay === undefined ? 'draft' : 'agreed');
  const [isConfirmingAgreement, setIsConfirmingAgreement] = useState(false);
  const [copyResult, setCopyResult] = useState<'copied' | 'error' | null>(null);
  const requirementsById = new Map(
    analysis.requirements.map((requirement) => [requirement.id, requirement]),
  );
  const selectedProposal = negotiation?.proposals.find(
    ({ id }) => id === selectedProposalId,
  );
  const isBusy = isApplying || isGenerating;

  const selectProposal = (proposalId: string) => {
    const proposal = negotiation?.proposals.find(({ id }) => id === proposalId);

    if (proposal === undefined) {
      return;
    }

    onScopeDraftChange({
      selectedProposalId: proposal.id,
      priorities: proposal.priorities,
      status: 'draft',
    });
  };

  const moveDeliverable = (deliverableId: string, priority: ScopePriority) => {
    const deliverable = deliverables.find(({ id }) => id === deliverableId);
    const proposalId = selectedProposalId ?? firstProposal?.id;
    if (deliverable === undefined || proposalId === undefined) {
      return;
    }

    const requirementIds = new Set(deliverable.requirementIds);
    onScopeDraftChange({
      selectedProposalId: proposalId,
      priorities: priorities.map((assignment) =>
        requirementIds.has(assignment.requirementId)
          ? { ...assignment, priority }
          : assignment,
      ),
      status: 'draft',
    });
    setCopyResult(null);
  };

  const priorityGroups = (assignments: ScopePriorityAssignments) => (
    <div className="grid gap-3 sm:grid-cols-3">
      {priorityOrder.map((priority) => {
        const requirements = assignments.flatMap((assignment) => {
          const requirement = requirementsById.get(assignment.requirementId);
          return assignment.priority === priority && requirement !== undefined
            ? [requirement]
            : [];
        });

        return (
          <section
            key={priority}
            className="rounded-lg border border-border bg-surface px-3 py-3"
          >
            <h4 className="text-xs font-semibold text-text-secondary">
              {copy[priority]}
            </h4>
            {requirements.length === 0 ? (
              <p className="mt-2 text-sm text-text-muted">{copy.noItems}</p>
            ) : (
              <ul className="mt-2 space-y-2 text-sm leading-5">
                {requirements.map((requirement) => (
                  <li key={requirement.id}>{requirement.value}</li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );

  const priorityForDeliverable = (
    requirementIds: readonly string[],
  ): ScopePriority =>
    priorities.find(({ requirementId }) =>
      requirementIds.includes(requirementId),
    )?.priority ?? 'optional';

  const originalScope = (
    <section className="rounded-lg border border-border bg-background p-4">
      <h4 className="text-xs font-semibold text-text-secondary">
        {copy.originalScope}
      </h4>
      <ul className="mt-2 space-y-2 text-sm leading-5">
        {analysis.deliverables.map((deliverable) => (
          <li key={deliverable.id}>
            <span className="font-medium">{deliverable.name}</span>
            {deliverable.description === deliverable.name ? null : (
              <span className="block text-text-secondary">
                {deliverable.description}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div
      id="scope-panel"
      role="tabpanel"
      aria-labelledby="scope-tab"
      className="py-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-2xl">
          <h3 className="text-base font-semibold">{copy.title}</h3>
          <p className="mt-1 text-sm leading-6 text-text-secondary">
            {copy.description}
          </p>
        </div>
        <Button
          className="shrink-0"
          disabled={isBusy || analysis.deliverables.length === 0}
          onClick={() => void onGenerate()}
          variant={
            analysis.scopeOverlay === undefined ? 'primary' : 'secondary'
          }
        >
          {analysis.scopeOverlay === undefined ? null : (
            <RefreshCw aria-hidden="true" />
          )}
          {isGenerating
            ? copy.creating
            : analysis.scopeOverlay === undefined
              ? copy.create
              : copy.refresh}
        </Button>
      </div>

      {analysis.deliverables.length === 0 ? (
        <p className="mt-4 text-sm text-text-secondary">
          {copy.noConfirmedWork}
        </p>
      ) : null}

      {error !== null ? (
        <div
          role="alert"
          className="mt-4 flex flex-col gap-3 rounded-lg border border-negative/40 bg-negative/5 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="text-negative">{error}</span>
          <Button
            className="shrink-0"
            disabled={isBusy}
            onClick={() => void onGenerate()}
            variant="secondary"
          >
            {copy.tryAgain}
          </Button>
        </div>
      ) : null}

      {analysis.scopeOverlay !== undefined ? (
        <section className="mt-5 rounded-lg border border-positive/50 bg-positive/5 p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-positive"
              strokeWidth={1.5}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{copy.approved}</h3>
                <span className="rounded-full border border-positive/50 px-2 py-0.5 text-xs text-positive">
                  {copy.agreedStatus}
                </span>
              </div>
              <p className="mt-1 text-sm leading-6 text-text-secondary">
                {copy.approvedDescription}
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            {originalScope}
            {priorityGroups(analysis.scopeOverlay.priorities)}
          </div>
        </section>
      ) : null}

      {negotiation !== null ? (
        <>
          <section className="mt-6" aria-labelledby="scope-findings-heading">
            <h3 id="scope-findings-heading" className="text-sm font-semibold">
              {copy.findings}
            </h3>
            {negotiation.findings.length === 0 ? (
              <p className="mt-2 text-sm text-text-secondary">
                {copy.noFindings}
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {negotiation.findings.map((finding) => {
                  const Icon =
                    finding.type === 'potential_conflict'
                      ? AlertTriangle
                      : finding.field === 'budget'
                        ? WalletCards
                        : Clock3;
                  const text =
                    finding.type === 'potential_conflict'
                      ? finding.summary
                      : finding.field === 'budget'
                        ? copy.missingBudget
                        : copy.missingDeadline;

                  return (
                    <li
                      key={finding.id}
                      className="flex gap-3 rounded-lg bg-background px-3 py-3 text-sm leading-5"
                    >
                      <Icon
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-caution"
                        strokeWidth={1.5}
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-caution">
                          {finding.type === 'potential_conflict'
                            ? copy.potentialConflict
                            : copy.missingInformation}
                        </span>
                        <span className="mt-0.5 block">{text}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="mt-7" aria-labelledby="scope-options-heading">
            <h3 id="scope-options-heading" className="text-sm font-semibold">
              {copy.alternatives}
            </h3>
            <div className="mt-3 space-y-3">
              {negotiation.proposals.map((proposal, index) => {
                const isSelected = proposal.id === selectedProposalId;
                return (
                  <article
                    key={proposal.id}
                    className={`rounded-lg border bg-background p-4 ${
                      isSelected ? 'border-accent' : 'border-border'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-xs text-text-muted">
                          {copy.option(index + 1)}
                        </p>
                        <h4 className="mt-1 font-semibold">{proposal.title}</h4>
                        <p className="mt-1 text-sm leading-6 text-text-secondary">
                          {proposal.summary}
                        </p>
                      </div>
                      <Button
                        className="shrink-0"
                        disabled={isBusy || isSelected}
                        onClick={() => selectProposal(proposal.id)}
                        variant="secondary"
                      >
                        {isSelected ? copy.selectedOption : copy.chooseOption}
                      </Button>
                    </div>
                    <div className="mt-4">
                      {priorityGroups(proposal.priorities)}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {selectedProposal !== undefined ? (
            <section
              className="mt-7 rounded-lg border border-border bg-background p-4 sm:p-5"
              aria-labelledby="custom-scope-heading"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 id="custom-scope-heading" className="font-semibold">
                    {copy.customise}
                  </h3>
                  <p className="mt-1 text-sm text-text-secondary">
                    {selectedProposal.title}
                  </p>
                </div>
                <div
                  className="flex flex-wrap gap-1"
                  aria-label={copy.statusLabel}
                >
                  {(['draft', 'awaiting', 'agreed'] as const).map(
                    (proposalStatus) => (
                      <span
                        key={proposalStatus}
                        className={`rounded-full border px-2.5 py-1 text-xs ${
                          status === proposalStatus
                            ? 'border-accent bg-accent-soft text-foreground'
                            : 'border-border text-text-muted'
                        }`}
                      >
                        {proposalStatus === 'draft'
                          ? copy.draft
                          : proposalStatus === 'awaiting'
                            ? copy.awaiting
                            : copy.agreedStatus}
                      </span>
                    ),
                  )}
                </div>
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
                {originalScope}
                <div className="grid gap-3 sm:grid-cols-3">
                  {priorityOrder.map((priority) => (
                    <section
                      key={priority}
                      className="rounded-lg border border-border bg-surface p-3"
                    >
                      <h4 className="text-xs font-semibold text-text-secondary">
                        {copy[priority]}
                      </h4>
                      <div className="mt-2 space-y-2">
                        {deliverables
                          .filter(
                            (deliverable) =>
                              priorityForDeliverable(
                                deliverable.requirementIds,
                              ) === priority,
                          )
                          .map((deliverable) => (
                            <div
                              key={deliverable.id}
                              className="rounded-md border border-border bg-background p-2.5"
                            >
                              <p className="text-sm font-medium leading-5">
                                {deliverable.name}
                              </p>
                              <label className="mt-2 block text-xs text-text-secondary">
                                {copy.moveTo}
                                <select
                                  className="mt-1 h-9 w-full rounded-md border border-border-strong bg-surface px-2 text-sm text-foreground focus-visible:border-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/20"
                                  disabled={isBusy}
                                  value={priority}
                                  onChange={(event) =>
                                    moveDeliverable(
                                      deliverable.id,
                                      event.target.value as ScopePriority,
                                    )
                                  }
                                >
                                  {priorityOrder.map((option) => (
                                    <option key={option} value={option}>
                                      {copy[option]}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                          ))}
                      </div>
                    </section>
                  ))}
                </div>
              </div>

              <div className="mt-4">
                <h4 className="text-xs font-semibold text-text-secondary">
                  {copy.tradeoffs}
                </h4>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {selectedProposal.tradeoffs.map((tradeoff, index) => (
                    <dl
                      key={`${selectedProposal.id}-tradeoff-${index}`}
                      className="rounded-lg border border-border px-3 py-3 text-sm"
                    >
                      <dt className="text-xs font-medium text-positive">
                        {copy.benefit}
                      </dt>
                      <dd className="mt-1 leading-5">{tradeoff.benefit}</dd>
                      <dt className="mt-3 text-xs font-medium text-caution">
                        {copy.compromise}
                      </dt>
                      <dd className="mt-1 leading-5">{tradeoff.compromise}</dd>
                    </dl>
                  ))}
                </div>
              </div>

              {copyResult === 'error' ? (
                <p role="alert" className="mt-4 text-sm text-negative">
                  {copy.copyFailed}
                </p>
              ) : null}

              {isConfirmingAgreement ? (
                <div className="mt-4 rounded-lg border border-caution/50 bg-accent-soft p-4">
                  <h4 className="font-semibold">{copy.confirmAgreement}</h4>
                  <p className="mt-1 text-sm leading-6 text-text-secondary">
                    {copy.confirmAgreementDescription}
                  </p>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <Button
                      disabled={isApplying}
                      onClick={() => setIsConfirmingAgreement(false)}
                      variant="secondary"
                    >
                      {copy.cancel}
                    </Button>
                    <Button
                      disabled={isApplying}
                      onClick={() => {
                        void onAgree(selectedProposal.id, priorities).then(
                          (applied) => {
                            if (applied) {
                              setIsConfirmingAgreement(false);
                            }
                          },
                        );
                      }}
                    >
                      {isApplying ? copy.applying : copy.confirm}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
                  <Button
                    disabled={isBusy}
                    onClick={() => {
                      setCopyResult(null);
                      void onCopy(selectedProposal.id, priorities).then(
                        (copied) => {
                          setCopyResult(copied ? 'copied' : 'error');
                        },
                      );
                    }}
                    variant="secondary"
                  >
                    <Copy aria-hidden="true" />
                    {copyResult === 'copied'
                      ? copy.copiedProposal
                      : copy.copyProposal}
                  </Button>
                  <Button
                    disabled={isBusy || status !== 'draft'}
                    onClick={() =>
                      onScopeDraftChange(
                        markScopeDraftAsSent({
                          selectedProposalId: selectedProposal.id,
                          priorities,
                          status: 'draft',
                        }),
                      )
                    }
                    variant="secondary"
                  >
                    <Send aria-hidden="true" />
                    {status === 'draft' ? copy.markSent : copy.markedSent}
                  </Button>
                  <Button
                    disabled={isBusy}
                    onClick={() => setIsConfirmingAgreement(true)}
                  >
                    {copy.agree}
                  </Button>
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
