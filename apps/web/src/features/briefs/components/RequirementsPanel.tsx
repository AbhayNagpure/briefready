import {
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';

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
  const [closedGroups, setClosedGroups] = useState<
    ReadonlySet<RequirementStatus>
  >(() => new Set());
  const [openEvidence, setOpenEvidence] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [isOriginalRequestExpanded, setIsOriginalRequestExpanded] =
    useState(false);
  const [canExpandOriginalRequest, setCanExpandOriginalRequest] =
    useState(false);
  const originalRequestContentRef = useRef<HTMLDivElement>(null);
  const originalRequestContentId = useId();

  useLayoutEffect(() => {
    if (isOriginalRequestExpanded) {
      return;
    }

    const content = originalRequestContentRef.current;
    if (!content) {
      return;
    }

    const measureOverflow = () => {
      setCanExpandOriginalRequest(
        content.scrollHeight > content.clientHeight + 1,
      );
    };

    measureOverflow();
    const observer = new ResizeObserver(measureOverflow);
    observer.observe(content);

    return () => observer.disconnect();
  }, [isOriginalRequestExpanded, originalRequest]);

  const toggleOriginalRequest = () => {
    if (isOriginalRequestExpanded) {
      originalRequestContentRef.current?.scrollTo({ top: 0 });
    }

    setIsOriginalRequestExpanded((current) => !current);
  };
  const requirementGroups = (
    [
      {
        status: 'confirmed',
        label: copy.confirmed,
        Icon: CircleCheck,
        iconClassName: 'text-positive',
        countClassName: 'bg-positive/10 text-positive',
        segmentClassName: 'bg-positive',
      },
      {
        status: 'unclear',
        label: copy.unclear,
        Icon: CircleHelp,
        iconClassName: 'text-caution',
        countClassName: 'bg-caution/10 text-caution',
        segmentClassName: 'bg-caution',
      },
      {
        status: 'missing',
        label: copy.missing,
        Icon: CircleDashed,
        iconClassName: 'text-text-muted',
        countClassName: 'bg-text-muted/10 text-text-muted',
        segmentClassName: 'bg-text-muted',
      },
    ] as const
  ).map((group) => ({
    ...group,
    requirements: requirements.filter(
      (requirement) => requirement.status === group.status,
    ),
  }));

  return (
    <aside className="min-w-0 rounded-xl border border-border bg-surface lg:col-start-1 lg:row-start-1">
      <div className="space-y-6 px-5 py-6 sm:px-6">
        <section aria-labelledby="original-request-heading">
          <h2 id="original-request-heading" className="text-base font-medium">
            {copy.originalRequest}
          </h2>
          <div
            className="original-request-preview mt-3 min-w-0 rounded-lg border border-border bg-background"
            data-expanded={isOriginalRequestExpanded}
          >
            <div
              ref={originalRequestContentRef}
              id={originalRequestContentId}
              className={`original-request-preview__content px-4 py-3 ${canExpandOriginalRequest ? 'pb-12 pr-12' : ''}`}
            >
              <p className="break-words whitespace-pre-wrap text-sm leading-6 text-text-secondary">
                {originalRequest}
              </p>
            </div>

            {canExpandOriginalRequest ? (
              <button
                type="button"
                className="original-request-preview__toggle"
                aria-controls={originalRequestContentId}
                aria-expanded={isOriginalRequestExpanded}
                aria-label={
                  isOriginalRequestExpanded
                    ? copy.collapseOriginalRequest
                    : copy.expandOriginalRequest
                }
                title={
                  isOriginalRequestExpanded
                    ? copy.collapseOriginalRequest
                    : copy.expandOriginalRequest
                }
                onClick={toggleOriginalRequest}
              >
                {isOriginalRequestExpanded ? (
                  <Minimize2 aria-hidden="true" />
                ) : (
                  <Maximize2 aria-hidden="true" />
                )}
              </button>
            ) : null}
          </div>
        </section>

        <section aria-labelledby="requirements-heading">
          <h2 id="requirements-heading" className="text-base font-medium">
            {copy.understood}
          </h2>

          <div
            className="mt-4 flex h-1.5 overflow-hidden rounded-full bg-surface-subtle"
            role="img"
            aria-label={requirementGroups
              .map((group) => `${group.label}: ${group.requirements.length}`)
              .join(', ')}
          >
            {requirementGroups.map((group) =>
              group.requirements.length > 0 ? (
                <span
                  key={group.status}
                  className={group.segmentClassName}
                  style={{ flexGrow: group.requirements.length }}
                />
              ) : null,
            )}
          </div>

          <div className="mt-3 space-y-1">
            {requirementGroups.map((group) => {
              const { Icon, requirements: groupedRequirements } = group;
              const hasRequirements = groupedRequirements.length > 0;
              const isGroupOpen =
                hasRequirements && !closedGroups.has(group.status);
              const groupRegionId = `requirements-${group.status}`;

              return (
                <div
                  key={group.status}
                  className="requirement-group"
                  data-disabled={!hasRequirements}
                >
                  <button
                    type="button"
                    className="requirement-group__trigger flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset disabled:cursor-default"
                    aria-expanded={hasRequirements ? isGroupOpen : undefined}
                    aria-controls={hasRequirements ? groupRegionId : undefined}
                    disabled={!hasRequirements}
                    onClick={() =>
                      setClosedGroups((currentGroups) =>
                        toggleSetValue(currentGroups, group.status),
                      )
                    }
                  >
                    <Icon
                      aria-hidden="true"
                      className={`size-[1.125rem] shrink-0 ${group.iconClassName}`}
                      strokeWidth={1.6}
                    />
                    <span className="min-w-0 flex-1 text-sm font-medium">
                      {group.label}
                    </span>
                    <span
                      className={`inline-flex min-w-6 items-center justify-center rounded-md px-1.5 py-0.5 text-[0.6875rem] font-medium tabular-nums ${group.countClassName}`}
                    >
                      {groupedRequirements.length}
                    </span>
                    {hasRequirements ? (
                      <ChevronDown
                        aria-hidden="true"
                        className="requirement-chevron size-4 shrink-0 text-text-muted"
                        data-open={isGroupOpen}
                        strokeWidth={1.5}
                      />
                    ) : (
                      <span aria-hidden="true" className="size-4" />
                    )}
                  </button>

                  {hasRequirements ? (
                    <div
                      id={groupRegionId}
                      className="requirement-collapse"
                      data-open={isGroupOpen}
                      aria-hidden={!isGroupOpen}
                      inert={!isGroupOpen}
                    >
                      <div className="requirement-collapse__inner">
                        <div className="space-y-4 px-3 pb-4 pl-10 pt-2">
                          {groupedRequirements.map((requirement) => {
                            const isEvidenceOpen = openEvidence.has(
                              requirement.id,
                            );
                            const evidenceRegionId = `${requirement.id}-evidence`;

                            return (
                              <article key={requirement.id} className="min-w-0">
                                <h4 className="text-sm font-medium">
                                  {requirement.label}
                                </h4>
                                <p className="mt-1 break-words whitespace-pre-wrap text-sm leading-6 text-text-secondary">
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
                                                <blockquote className="mt-1 break-words text-sm leading-5 text-foreground">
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
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
