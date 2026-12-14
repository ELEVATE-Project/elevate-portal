import axios, { rethrowNetworkError, apiFetch as fetch } from './networkClient';

import { useRouter } from 'next/router';
import { getBaseUrl } from '../utils/API/APIEndpoints';
import { getEnvValue } from '@shared-lib';
import { API_ENDPOINTS } from '../utils/API/APIEndpoints';
import { handleUnauthorizedError } from '../utils/Helper';
import { FORM_CONFIG } from '../constants/form';

interface LoginParams {
  username?: string;
  identifier?: string;
  password?: string;
  otp?: string | number;
}
interface AuthParams {
  token: string;
}
interface TenantParams {
  tenantId: string;
  token: string;
}
interface AuthParamsProfile {
  token: string;
  userId: string;
  tenantId: string;
}
export const signin = async ({
  username,
  identifier,
  password,
  otp,
}: LoginParams): Promise<any> => {
  const finalUsername = username || identifier || '';
  const apiUrl: string = `${API_ENDPOINTS.accountLogin}`;
  const isMobile = /^\+?[0-9]+$/.test(finalUsername);
  let requestBody: any = {};

  if (otp !== undefined) {
    const otpValue = typeof otp === 'string' ? Number(otp) : otp;
    requestBody = {
      identifier: finalUsername,
      otp: otpValue,
      ...(isMobile ? { phone_code: '+91' } : {}),
    };
  } else {
    requestBody = {
      identifier: finalUsername,
      password,
      ...(isMobile ? { phone_code: '+91' } : {}),
    };
  }

  try {
    const response = await axios.post(apiUrl, requestBody, {
      headers: {
        'Content-Type': 'application/json',
      },
    });
    return response?.data;
  } catch (error) {
    rethrowNetworkError(error);
    console.error('Login error:', error);
    return error;
  }
};

export const authenticateLoginUser = async ({
  token,
}: AuthParams): Promise<any> => {
  const apiUrl: string = `${getBaseUrl()}/interface/v1/user/auth`;
  try {
    const response = await axios.get(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`, // Token passed as a parameter
      },
    });
    return response?.data;
  } catch (error) {
    rethrowNetworkError(error);
    console.error('error in login', error);
    // throw error;
    return error;
  }
};
export const readHomeListForm = async (token: string) => {
  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    throw new Error('NEXT_PUBLIC_BASE_URL is not defined');
  }

  const apiUrl = `${baseUrl}/user/v1/organization-feature/read`;

  try {
    const { data } = await axios.get(apiUrl, {
      headers: {
        'X-Auth-Token': token,
      },
    });
    return data;
  } catch (err: unknown | any) {
    rethrowNetworkError(err);
    handleUnauthorizedError(err);
    if (axios.isAxiosError(err)) {
      console.error(
        'Error fetching tenant data:',
        err.response?.status,
        err.response?.data
      );
      throw new Error(`API error: ${err.response?.status}`);
    }
    console.error('Unexpected error:', err);
    throw err;
  }
};
export const authenticateUser = async ({
  token,
  userId,
  tenantId,
}: AuthParamsProfile): Promise<any> => {
  const apiUrl: string = `${getBaseUrl()}/interface/v1/user/read/${userId}?fieldvalue=true`;
  try {
    const response = await axios.get(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        tenantId: localStorage.getItem('tenantId') ?? getEnvValue('NEXT_PUBLIC_TENANT_ID') ?? '', // Fallback to getEnvValue if missing
      },
    });
    handleUnauthorizedError(undefined, response);

    return response?.data;
  } catch (error: any) {
    rethrowNetworkError(error);
    handleUnauthorizedError(error);
    console.error('error in login', error);
    // throw error;
    return error;
  }
};

export const fetchTenantData = async ({
  tenantId,
  token,
}: TenantParams): Promise<any> => {
  const apiUrl = `${getBaseUrl()}/interface/v1/tenant/read`;

  try {
    const response = await axios.get(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      params: { tenantId }, // Passing tenantId as a query parameter
    });

    handleUnauthorizedError(undefined, response);

    return response?.data;
  } catch (error: any) {
    rethrowNetworkError(error);
    handleUnauthorizedError(error);
    console.error('Error fetching tenant data:', error);
    return error;
  }
};

export const fetchRoleData = async (): Promise<any> => {
  const apiUrl = `${API_ENDPOINTS.roleRead}`;
  const tenantId = localStorage.getItem('tenantCode');
  try {
    const response = await axios.get(apiUrl, {
      headers: {
        tenantId: tenantId,
      },
    });

    return response?.data;
  } catch (error: any) {
    rethrowNetworkError(error);
    console.error('Error fetching tenant data:', error);
    return error;
  }
};
export const getSubroles = async (parentEntityId: string) => {
  const tenantId = localStorage.getItem('tenantCode') ?? '';

  try {
    const response = await fetch(
      `${getBaseUrl()}/entity-management/v1/entities/subEntityList/${parentEntityId}?type=professional_subroles`,
      {
        headers: {
          tenantId: tenantId, // guaranteed to be a string
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Request failed with status ${response.status}: ${errorBody}`
      );
    }

    return await response.json();
  } catch (error) {
    rethrowNetworkError(error);
    console.error('Failed to fetch subroles:', error);
    throw error;
  }
};

export const schemaRead = async (
  type: string = FORM_CONFIG.DEFAULT_TYPE,
  sub_type: string = FORM_CONFIG.DEFAULT_SUB_TYPE,
  options: { handleUnauthorized?: boolean; throwOnError?: boolean } = {}
): Promise<any> => {
  const apiUrl: string = `${API_ENDPOINTS.formRead}`;
  const tenantId = localStorage.getItem('tenantCode') || '';
  try {
    const response = await axios.post(
      apiUrl,
      {
        type,
        sub_type,
      },
      {
        headers: {
          'Content-Type': 'application/json',
          tenantId: tenantId,
        },
      }
    );

    if (options.handleUnauthorized !== false) handleUnauthorizedError(undefined, response);

    return response?.data;
  } catch (error: any) {
    rethrowNetworkError(error);
    if (options.handleUnauthorized !== false) handleUnauthorizedError(error);
    console.error('error in schemaRead', error);
    if (options.throwOnError) throw error;
    return error;
  }
};

export const loginSchemaRead = async (typeVal: string): Promise<any> => {
  // Fetch the login-specific schema so tenants can configure authentication
  // fields independently from the registration form.
  const apiUrl: string = `${API_ENDPOINTS.formRead}`;
  const tenantId = localStorage.getItem('tenantCode') || '';
  try {
    const response = await axios.post(
      apiUrl,
      {
        type: typeVal,
        sub_type: FORM_CONFIG.LOGIN_SUB_TYPE,
      },
      {
        headers: {
          'Content-Type': 'application/json',
          tenantId: tenantId,
        },
      }
    );

    handleUnauthorizedError(undefined, response);

    return response?.data;
  } catch (error: any) {
    rethrowNetworkError(error);
    handleUnauthorizedError(error);
    console.error('error in loginSchemaRead', error);
    return error;
  }
};

export const fetchTermsAndConditions = async (token?: string): Promise<any> => {
  const apiUrl: string = `${API_ENDPOINTS.formRead}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  try {
    const response = await axios.post(
      apiUrl,
      {
        type: FORM_CONFIG.TERMS_TYPE,
        sub_type: FORM_CONFIG.TERMS_SUB_TYPE,
      },
      { headers }
    );

    handleUnauthorizedError(undefined, response);

    return response?.data;
  } catch (error: any) {
    rethrowNetworkError(error);
    handleUnauthorizedError(error);
    console.error('error in fetchTermsAndConditions', error);
    throw error;
  }
};

export const registerUserService = async (requestData: any) => {
  const modifiedRequestData = requestData?.requestData || requestData;
  const tenantId = localStorage.getItem('tenantCode') || '';

  try {
    const response = await axios.post(
      `${API_ENDPOINTS.userCreate}`,
      modifiedRequestData,
      {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/plain, */*',
          tenantId: tenantId,
        },
      }
    );
    return response.data;
  } catch (error) {
    rethrowNetworkError(error);
    if (axios.isAxiosError(error)) {
      console.error('Error submitting registration data:', error);
      return error.response;
    } else {
      console.error('Unexpected error:', error);
      return error;
    }
  }
};

export const fetchContentOnUdise = async (udise: string): Promise<any> => {
  const apiUrl = `${API_ENDPOINTS.udiseSearch(udise)}`;
  const tenantId = localStorage.getItem('tenantCode') ?? '';

  try {
    const response = await axios.get(apiUrl, {
      headers: {
        tenantId: tenantId,
      },
    });
    return response?.data;
  } catch (error) {
    rethrowNetworkError(error);
    console.error('error in fetching user details', error);
    return error;
  }
};

export const sendOtp = async (requestData: any) => {
  try {
    const response = await axios.post(`${API_ENDPOINTS.sendOtp}`, requestData, {
      headers: {
        'Content-Type': 'application/json',
        // 'X-auth-token': '', // If token is dynamic, pass it as param
      },
    });
    return response.data;
  } catch (error) {
    rethrowNetworkError(error);
    if (axios.isAxiosError(error)) {
      console.error('Error sending OTP:', error.response?.data);
      return error.response?.data;
    } else {
      console.error('Unexpected error:', error);
    }
  }
};
export const sendForgetOtp = async (requestData: any) => {
  try {
    const response = await axios.post(
      `${API_ENDPOINTS.sendForgetOtp}`,
      requestData,
      {
        headers: {
          'Content-Type': 'application/json',
          // 'X-auth-token': '', // If token is dynamic, pass it as param
        },
      }
    );
    return response.data;
  } catch (error) {
    rethrowNetworkError(error);
    if (axios.isAxiosError(error)) {
      console.error('Error sending OTP:', error.response?.data);
      return error.response?.data;
    } else {
      console.error('Unexpected error:', error);
    }
  }
};

export const readIndividualTenantData = async (tenantId: string) => {
  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    throw new Error('NEXT_PUBLIC_BASE_URL is not defined');
  }

  const apiUrl = `${baseUrl}/interface/v1/user/tenant/read/${tenantId}`;

  try {
    const { data } = await axios.get(apiUrl);
    return data;
  } catch (err: unknown) {
    rethrowNetworkError(err);
    if (axios.isAxiosError(err)) {
      console.error(
        'Error fetching tenant data:',
        err.response?.status,
        err.response?.data
      );
      throw new Error(`API error: ${err.response?.status}`);
    }
    console.error('Unexpected error:', err);
    throw err;
  }
};
export const verifyOtpService = async (requestData: any) => {
  try {
    const response = await axios.post(
      `${API_ENDPOINTS.ForgotPassword}`,
      requestData,
      {
        headers: {
          'Content-Type': 'application/json',
          // Origin: 'localhost',
        },
      }
    );
    return response.data;
  } catch (error) {
    rethrowNetworkError(error);
    if (axios.isAxiosError(error)) {
      console.error('Error resetting password:', error.response?.data);
      return error.response?.data;
    } else {
      console.error('Unexpected error:', error);
    }
  }
};

export const resetPassword = async (payload: {
  newPassword: string;
  token: string;
}) => {
  try {
    const response = await axios.post(
      `${getBaseUrl()}/interface/v1/user/forgot-password`,
      payload
    );
    return response.data;
  } catch (error) {
    rethrowNetworkError(error);
    console.error('Error during resetPassword API call:', error);
    throw error;
  }
};

// services/loginService.ts
export const fetchBranding = async (origin?: string) => {
  const apiUrl = `${API_ENDPOINTS.tenantRead}`;
  try {
    const response = await axios.get(apiUrl, {
      headers: {
        tenantId: origin,
      },
    });

    return response?.data;
  } catch (error: any) {
    rethrowNetworkError(error);
    console.error('Error fetching tenant data:', error);
    return error;
  }
};
