import { apiFetch as fetch } from './networkClient';
import { schemaRead } from './LoginService';
import { API_ENDPOINTS } from '../utils/API/APIEndpoints';
import { FORM_CONFIG } from '../constants/form';
import { SHARED_KEYS } from '../constants/sharedKeys';
import { keepAllowedCharacters } from '../utils/stringUtils';
import type { ProfileField } from '../utils/profileFields';

interface AccountFormResponse {
  result?: {
    data?: {
      fields?: {
        result?: ProfileField[];
        meta?: Record<string, unknown>;
      };
    };
  };
}

export const readAccountForm = (options?: Parameters<typeof schemaRead>[2]) => {
  const flow = localStorage.getItem(SHARED_KEYS.FLOW);
  const schemaType = flow ? keepAllowedCharacters(flow) : undefined;
  if (flow && !schemaType)
    throw new Error('Flow contains no valid schema type characters.');
  return schemaRead(schemaType, FORM_CONFIG.DEFAULT_SUB_TYPE, options);
};

// Keep the raw Response so Account retains its existing status/auth handling.
export const readAccountProfile = (token: string) =>
  fetch(API_ENDPOINTS.userProfileRead, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-auth-token': token,
    },
  });

export const getAccountFormData = (
  response: AccountFormResponse | null | undefined
) => ({
  fields: response?.result?.data?.fields?.result ?? [],
  meta: response?.result?.data?.fields?.meta ?? {},
});

export const getAccountProfile = (
  data: { result?: Record<string, unknown> } | null | undefined
) =>
  (data?.result?.response || data?.result) as
    | Record<string, unknown>
    | undefined;
