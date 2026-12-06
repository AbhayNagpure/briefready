import type { Requirement } from '../../../lib/briefs-api';

type RequirementsPanelProps = {
  originalRequest: string;
  requirements: Requirement[];
};

const requirementGroups = [
  {
    status: 'confirmed',
    label: 'Confirmed',
    description: 'Supported by explicit client wording',
    dotClassName: 'bg-positive',
    borderClassName: 'border-positive',
  },
  {
    status: 'unclear',
    label: 'Unclear',
    description: 'Mentioned but still needs definition',
    dotClassName: 'bg-caution',
    borderClassName: 'border-caution',
  },
  {
    status: 'missing',
    label: 'Missing',
    description: 'Not provided in the original request',
    dotClassName: 'bg-text-muted',
    borderClassName: 'border-border-strong',
  },
] as const;

const humanizeCategory = (category: Requirement['category']) =>
  category.replaceAll('_', ' ');

export function RequirementsPanel({
  originalRequest,
  requirements,
}: RequirementsPanelProps) {
  return (
    <aside className="min-w-0 border-b border-border bg-surface lg:border-r lg:border-b-0">
      <div className="space-y-10 px-6 py-8 sm:px-8 lg:px-6 xl:px-8">
        <section aria-labelledby="original-request-heading">
          <h2 id="original-request-heading" className="text-base font-medium">
            Original request
          </h2>
          <div className="mt-4 border-l-2 border-accent pl-4">
            <p className="whitespace-pre-wrap text-sm leading-6 text-text-secondary">
              {originalRequest}
            </p>
          </div>
        </section>

        <section aria-labelledby="requirements-heading">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="requirements-heading" className="text-base font-medium">
              Requirements
            </h2>
            <span className="text-xs tabular-nums text-text-muted">
              {requirements.length}{' '}
              {requirements.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          <div className="mt-6 space-y-10">
            {requirementGroups.map((group) => {
              const groupedRequirements = requirements.filter(
                (requirement) => requirement.status === group.status,
              );

              return (
                <section
                  key={group.status}
                  aria-labelledby={`${group.status}-heading`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 size-2 shrink-0 rounded-sm ${group.dotClassName}`}
                    />
                    <div>
                      <h3
                        id={`${group.status}-heading`}
                        className="text-sm font-medium"
                      >
                        {group.label} ({groupedRequirements.length})
                      </h3>
                      <p className="mt-1 text-xs leading-4 text-text-muted">
                        {group.description}
                      </p>
                    </div>
                  </div>

                  {groupedRequirements.length === 0 ? (
                    <p className="mt-4 pl-5 text-sm text-text-muted">
                      No {group.label.toLowerCase()} requirements
                    </p>
                  ) : (
                    <div className="mt-4 space-y-5">
                      {groupedRequirements.map((requirement) => (
                        <article
                          key={requirement.id}
                          className={`border-l-2 pl-4 ${group.borderClassName}`}
                        >
                          <h4 className="text-sm font-medium">
                            {requirement.label}
                          </h4>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-text-secondary">
                            {requirement.value}
                          </p>

                          {'evidence' in requirement ? (
                            <div className="mt-3 space-y-3">
                              {requirement.evidence.map((item, index) => (
                                <figure
                                  key={`${requirement.id}-evidence-${index}`}
                                >
                                  <figcaption className="text-xs text-text-muted">
                                    {item.source === 'original_request'
                                      ? `Original request quotation · offsets ${item.startIndex}–${item.endIndex}`
                                      : `Client answer ${item.clientAnswerId}`}
                                  </figcaption>
                                  <blockquote className="mt-1 border-l border-border-strong pl-3 text-sm leading-5 text-foreground">
                                    “{item.excerpt}”
                                  </blockquote>
                                </figure>
                              ))}
                            </div>
                          ) : null}

                          <p className="mt-3 text-xs text-text-muted">
                            {requirement.id} ·{' '}
                            {humanizeCategory(requirement.category)}
                          </p>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
