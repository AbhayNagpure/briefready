import { uiCopy, type ContentLanguage } from '../../lib/language';

export type RequesterRole = 'freelancer' | 'client';

type RequesterRoleContent = {
  buttonLabel: string;
  exampleRequest: string;
  heading: string;
  helperText: string;
  inputLabel: string;
  loadingLabel: string;
  placeholder: string;
  subtitle: string;
};

export const requesterRoleContent = uiCopy.english.role satisfies Record<
  RequesterRole,
  RequesterRoleContent
>;

export const requesterRoleContentFor = (language: ContentLanguage) =>
  uiCopy[language].role;

export const shouldConfirmExampleReplacement = (
  currentRequest: string,
  exampleRequest: string,
): boolean =>
  currentRequest.trim().length > 0 && currentRequest !== exampleRequest;
