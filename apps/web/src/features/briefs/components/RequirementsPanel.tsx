import { ChevronDown } from 'lucide-react';

import type { Requirement } from '../../../lib/briefs-api';

type RequirementsPanelProps = {
  originalRequest: string;
  requirements: Requirement[];
};

const requirementGroups = [
  {
    status: 'confirmed',
    label: 'Confirmed',
    dotClassName: 'bg-positive',
    countClassName: 'text-positive',
  },
  {
    status: 'unclear',
    label: 'Needs clarity',
    dotClassName: 'bg-caution',
    countClassName: 'text-caution',
  },
  {
    status: 'missing',
    label: 'Not provided',
    dotClassName: 'bg-text-muted',
    countClassName: 'text-text-muted',
  },
] as const;

export function RequirementsPanel({
  originalRequest,
  requirements,
}: RequirementsPanelProps) {
  return (
    <aside className="min-w-0 rounded-xl border border-border bg-surface lg:col-start-1 lg:row-start-1">
      <div className="space-y-8 px-6 py-8 sm:px-8 lg:px-6 xl:px-8">
        <section aria-labelledby="original-request-heading">
          <h2 id="original-request-heading" className="text-base font-medium">
            Original request
          </h2>
          <div className="mt-3 rounded-lg border border-border bg-background px-4 py-3">
            <p className="whitespace-pre-wrap text-sm leading-6 text-text-secondary">
              {originalRequest}
            </p>
          </div>
        </section>

        <section aria-labelledby="requirements-heading">
          <h2 id="requirements-heading" className="text-base font-medium">
            What we understood
          </h2>

          <div className="mt-3 border-y border-border">
            {requirementGroups.map((group) => {
              const groupedRequirements = requirements.filter(
                (requirement) => requirement.status === group.status,
              );

              return (
                <details
                  key={group.status}
                  className="requirement-group border-b border-border last:border-b-0"
                  open={group.status === 'confirmed'}
                >
                  <summary className="flex cursor-pointer items-center gap-3 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset">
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
                      className="requirement-chevron size-4 shrink-0 text-text-muted transition-transform duration-150"
                      strokeWidth={1.5}
                    />
                  </summary>

                  {groupedRequirements.length === 0 ? (
                    <p className="border-t border-border py-4 pl-5 text-sm text-text-muted">
                      Nothing in this section
                    </p>
                  ) : (
                    <div className="border-t border-border pl-5">
                      {groupedRequirements.map((requirement) => (
                        <article
                          key={requirement.id}
                          className="border-b border-border py-4 last:border-b-0"
                        >
                          <h4 className="text-sm font-medium">
                            {requirement.label}
                          </h4>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-text-secondary">
                            {requirement.value}
                          </p>

                          {'evidence' in requirement ? (
                            <details className="requirement-evidence mt-3">
                              <summary className="w-fit cursor-pointer text-xs font-medium text-text-secondary underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                                {requirement.evidence.length === 1
                                  ? 'View source'
                                  : `View ${requirement.evidence.length} sources`}
                              </summary>
                              <div className="mt-3 space-y-3 border-l border-border-strong pl-3">
                                {requirement.evidence.map((item, index) => (
                                  <figure
                                    key={`${requirement.id}-evidence-${index}`}
                                  >
                                    <figcaption className="text-xs text-text-muted">
                                      {item.source === 'original_request'
                                        ? 'From the original request'
                                        : 'From a client answer'}
                                    </figcaption>
                                    <blockquote className="mt-1 text-sm leading-5 text-foreground">
                                      “{item.excerpt}”
                                    </blockquote>
                                  </figure>
                                ))}
                              </div>
                            </details>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  )}
                </details>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
