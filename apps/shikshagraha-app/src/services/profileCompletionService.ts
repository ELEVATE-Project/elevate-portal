import { SHARED_KEYS } from '../constants/sharedKeys';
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
    readAccountForm({ handleUnauthorized: false, throwOnError: true }),
    readAccountProfile(token),
  ]);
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
