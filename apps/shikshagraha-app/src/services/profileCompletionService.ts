import { SHARED_KEYS } from '../constants/sharedKeys';
import { handleUnauthorizedError, UnauthorizedError } from '../utils/Helper';
import {
  getAccountFormData,
  getAccountProfile,
  readAccountForm,
  readAccountProfile,
} from './accountService';
import {
  extractMandatoryFields,
  getValue,
  hasValue,
} from '../utils/profileFields';

export {
  extractMandatoryFields,
  getValue,
  hasValue,
} from '../utils/profileFields';
export { hasFlow } from '../utils/profileFields';

export const isMandatoryProfileComplete = async (): Promise<boolean> => {
  const token = localStorage.getItem(SHARED_KEYS.ACCESS_TOKEN) || '';
  const [form, response] = await Promise.all([
    readAccountForm({ throwOnError: true }).then((form) => {
      if (handleUnauthorizedError(form)) throw new UnauthorizedError();
      return form;
    }),
    readAccountProfile(token).then((response) => {
      if (handleUnauthorizedError(undefined, response))
        throw new UnauthorizedError();
      return response;
    }),
  ]).catch((error) => {
    if (error instanceof UnauthorizedError) throw error;
    if (handleUnauthorizedError(error)) throw new UnauthorizedError();
    throw error;
  });
  if (
    !form ||
    form instanceof Error ||
    !Object.prototype.hasOwnProperty.call(form, 'result')
  ) {
    throw new Error('Could not read the profile form.');
  }
  if (form.responseCode && form.responseCode !== 'OK')
    throw new Error('Could not read the profile form.');
  if (!response.ok && response.status !== 404) {
    throw new Error(`Could not read the profile (${response.status}).`);
  }
  const body = response.status === 404 ? '' : await response.text();
  const data = body.trim() ? JSON.parse(body) : null;
  if (handleUnauthorizedError(data)) throw new UnauthorizedError();
  if (data?.responseCode && data.responseCode !== 'OK') {
    throw new Error('Could not read the profile.');
  }
  const fields = extractMandatoryFields(getAccountFormData(form).fields);
  if (fields.length === 0) return true;
  const profile = getAccountProfile(data);
  if (!profile || typeof profile !== 'object' || !hasValue(profile))
    return false;
  return fields.every((field) => hasValue(getValue(profile, field.name)));
};
