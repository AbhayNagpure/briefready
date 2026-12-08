import { BriefcaseBusiness, UserRound } from 'lucide-react';

import { uiCopy, type ContentLanguage } from '../../../lib/language';
import type { RequesterRole } from '../requester-role';

const requesterRoles: RequesterRole[] = ['freelancer', 'client'];

type RequesterRoleSelectorProps = {
  disabled?: boolean;
  language: ContentLanguage;
  onChange: (role: RequesterRole) => void;
  value: RequesterRole;
};

export function RequesterRoleSelector({
  disabled = false,
  language,
  onChange,
  value,
}: RequesterRoleSelectorProps) {
  const copy = uiCopy[language].input;

  return (
    <fieldset
      className="requester-role-selector"
      disabled={disabled}
      aria-label={copy.roleMenuLabel}
    >
      <legend className="sr-only">{copy.roleMenuLabel}</legend>

      {requesterRoles.map((role) => {
        const Icon = role === 'freelancer' ? BriefcaseBusiness : UserRound;

        return (
          <label
            key={role}
            className="requester-role-selector__option"
            data-selected={value === role}
          >
            <input
              type="radio"
              className="sr-only"
              name="requesterRole"
              value={role}
              checked={value === role}
              onChange={() => onChange(role)}
            />
            <Icon aria-hidden="true" className="size-4" strokeWidth={1.6} />
            <span>{copy[role]}</span>
          </label>
        );
      })}
    </fieldset>
  );
}
