import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

import { TO_BE_CONFIRMED, type Requirement } from '../../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../../lib/language';

type RequirementsPanelProps = {
  contentLanguage: ContentLanguage;
  language: ContentLanguage;
  originalRequest: string;
  requirements: Requirement[];
};

type RequirementStatus = Requirement['status'];

const toggleSetValue = <Value,>(
  currentValues: ReadonlySet<Value>,
  value: Value,
): ReadonlySet<Value> => {
  const nextValues = new Set(currentValues);

  if (nextValues.has(value)) {
    nextValues.delete(value);
  } else {
    nextValues.add(value);
  }

  return nextValues;
};

export function RequirementsPanel({
  contentLanguage,
  language,
  originalRequest,
  requirements,
}: RequirementsPanelProps) {
  const copy = uiCopy[language].requirements;
  const [openGroups, setOpenGroups] = useState<ReadonlySet<RequirementStatus>>(
    () => new Set(['confirmed']),
  );
  const [openEvidence, setOpenEvidence] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const requirementGroups = [
    {
      status: 'confirmed',
      label: copy.confirmed,
      dotClassName: 'bg-positive',
      countClassName: 'text-positive',
    },
    {
      status: 'unclear',
      label: copy.unclear,
      dotClassName: 'bg-caution',
      countClassName: 'text-caution',
    },
    {
      status: 'missing',
      label: copy.missing,
      dotClassName: 'bg-text-muted',
      countClassName: 'text-text-muted',
    },
  ] as const;

  return (
    <aside className="min-w-0 rounded-xl border border-border bg-surface lg:col-start-1 lg:row-start-1">
      <div className="space-y-8 px-6 py-8 sm:px-8 lg:px-6 xl:px-8">
        <section aria-labelledby="original-request-heading">
          <h2 id="original-request-heading" className="text-base font-medium">
            {copy.originalRequest}
          </h2>
          <div className="mt-3 rounded-lg border border-border bg-background px-4 py-3">
            <p className="whitespace-pre-wrap text-sm leading-6 text-text-secondary">
              {originalRequest}
            </p>
          </div>
        </section>

        <section aria-labelledby="requirements-heading">
          <h2 id="requirements-heading" className="text-base font-medium">
            {copy.understood}
          </h2>

          <div className="mt-3 border-y border-border">
            {requirementGroups.map((group) => {
              const groupedRequirements = requirements.filter(
                (requirement) => requirement.status === group.status,
              );
              const isGroupOpen = openGroups.has(group.status);
              const groupRegionId = `requirements-${group.status}`;

              return (
                <div
                  key={group.status}
                  className="requirement-group border-b border-border last:border-b-0"
                >
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset"
                    aria-expanded={isGroupOpen}
                    aria-controls={groupRegionId}
                    onClick={() =>
                      setOpenGroups((currentGroups) =>
                        toggleSetValue(currentGroups, group.status),
                      )
                    }
                  >
                    <span
                      aria-hidden="true"
                      className={`size-2 shrink-0 rounded-sm ${group.dotClassName}`}
                    />
                    <span className="min-w-0 flex-1 text-sm font-medium">
                      {group.label}
                    </span>
                    <span
                      className={`text-xs tabular-nums ${group.countClassName}`}
                    >
                      {groupedRequirements.length}
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className="requirement-chevron size-4 shrink-0 text-text-muted"
                      data-open={isGroupOpen}
                      strokeWidth={1.5}
                    />
                  </button>

                  <div
                    id={groupRegionId}
                    className="requirement-collapse"
                    data-open={isGroupOpen}
                    aria-hidden={!isGroupOpen}
                    inert={!isGroupOpen}
                  >
                    <div className="requirement-collapse__inner">
                      {groupedRequirements.length === 0 ? (
                        <p className="border-t border-border py-4 pl-5 text-sm text-text-muted">
                          {copy.empty}
                        </p>
                      ) : (
                        <div className="border-t border-border pl-5">
                          {groupedRequirements.map((requirement) => {
                            const isEvidenceOpen = openEvidence.has(
                              requirement.id,
                            );
                            const evidenceRegionId = `${requirement.id}-evidence`;

                            return (
                              <article
                                key={requirement.id}
                                className="border-b border-border py-4 last:border-b-0"
                              >
                                <h4 className="text-sm font-medium">
                                  {requirement.label}
                                </h4>
                                <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-text-secondary">
                                  {requirement.value === TO_BE_CONFIRMED
                                    ? uiCopy[contentLanguage].requirements
                                        .pendingValue
                                    : requirement.value}
                                </p>

                                {'evidence' in requirement ? (
                                  <div className="mt-3">
                                    <button
                                      type="button"
                                      className="flex items-center gap-1.5 text-xs font-medium text-text-secondary underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                                      aria-expanded={isEvidenceOpen}
                                      aria-controls={evidenceRegionId}
                                      onClick={() =>
                                        setOpenEvidence((currentEvidence) =>
                                          toggleSetValue(
                                            currentEvidence,
                                            requirement.id,
                                          ),
                                        )
                                      }
                                    >
                                      {requirement.evidence.length === 1
                                        ? copy.viewSource
                                        : copy.viewSources(
                                            requirement.evidence.length,
                                          )}
                                      <ChevronDown
                                        aria-hidden="true"
                                        className="requirement-chevron size-3 shrink-0"
                                        data-open={isEvidenceOpen}
                                        strokeWidth={1.5}
                                      />
                                    </button>
                                    <div
                                      id={evidenceRegionId}
                                      className="requirement-collapse"
                                      data-open={isEvidenceOpen}
                                      aria-hidden={!isEvidenceOpen}
                                      inert={!isEvidenceOpen}
                                    >
                                      <div className="requirement-collapse__inner">
                                        <div className="mt-3 space-y-3 border-l border-border-strong pl-3">
                                          {requirement.evidence.map(
                                            (item, index) => (
                                              <figure
                                                key={`${requirement.id}-evidence-${index}`}
                                              >
                                                <figcaption className="text-xs text-text-muted">
                                                  {item.source ===
                                                  'original_request'
                                                    ? copy.originalSource
                                                    : copy.answerSource}
                                                </figcaption>
                                                <blockquote className="mt-1 text-sm leading-5 text-foreground">
                                                  “{item.excerpt}”
                                                </blockquote>
                                              </figure>
                                            ),
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                ) : null}
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
