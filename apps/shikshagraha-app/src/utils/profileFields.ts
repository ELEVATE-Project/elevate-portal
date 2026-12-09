import { SHARED_KEYS } from '../constants/sharedKeys';

export const hasFlow = () =>
  typeof window !== 'undefined' &&
  Boolean(localStorage.getItem(SHARED_KEYS.FLOW)?.trim());

export interface ProfileField {
  name: string;
  isRequired?: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const getValue = (profile: Record<string, unknown>, fieldName: string) =>
  profile[fieldName];

export const hasValue = (value: unknown): boolean => {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (isRecord(value)) return Object.values(value).some(hasValue);
  return true;
};

export const extractMandatoryFields = (fields: unknown): ProfileField[] => {
  if (!Array.isArray(fields)) return [];
  return fields.filter(
    (field): field is ProfileField =>
      isRecord(field) &&
      field.isRequired === true &&
      typeof field.name === 'string'
  );
};
