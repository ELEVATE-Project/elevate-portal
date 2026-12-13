import axios, { handleApiError, rethrowNetworkError, apiFetch as fetch } from '../services/networkClient';

import {
  Role,
  FormContextType,
  FormValues,
  InputTypes,
  Storage,
  ALLOWED_AUTH_MODES,
} from './app.constant';
import { State } from './Interfaces';

import AppConst from './AppConst/AppConst';
import { getEnvValue } from '@shared-lib';
import { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { API_ENDPOINTS } from './API/APIEndpoints';
import { SHARED_KEYS } from '../constants/sharedKeys';
import { hasFlow } from './profileFields';
import { setPostLoginStatus } from '../services/postLoginStatus';
interface Value {
  value: string;
  label: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
  cohortId?: string;
}

interface CohortDetail {
  cohortId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
}
export const generateUUID = () => {
  let d = new Date().getTime();
  let d2 =
    (typeof performance !== 'undefined' &&
      performance.now &&
      performance.now() * 1000) ||
    0;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    let r = Math.random() * 16;
    if (d > 0) {
      r = (d + r) % 16 | 0;
      d = Math.floor(d / 16);
    } else {
      r = (d2 + r) % 16 | 0;
      d2 = Math.floor(d2 / 16);
    }
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
};

export const getInitials = (name: any) => {
  if (!name) return ''; // Handle empty input
  const words = name?.trim().split(' ');
  return words?.length > 1
    ? words[0][0].toUpperCase() + words[1][0].toUpperCase()
    : words[0][0].toUpperCase();
};

export const getUserFullName = (user?: {
  firstName?: string;
  lastName: string;
  name?: string;
}): string => {
  let userData;
  if (user) {
    userData = user;
  } else {
    userData = localStorage.getItem(Storage.USER_DATA);
    userData = JSON.parse(userData || '{}');
  }

  if (userData?.firstName) {
    const lastName = userData?.lastName || '';
    return `${userData.firstName} ${lastName}`;
  } else if (userData?.firstName) {
    return userData.firstName;
  }

  return '';
};

export const generateUsernameAndPassword = (
  stateCode: string,
  role: string,
  yearOfJoining?: string
) => {
  const currentYear = new Date().getFullYear().toString().slice(-2); // Last two digits of the current year
  const randomNum = Math.floor(10000 + Math.random() * 90000).toString(); //NOSONAR

  const rolePrefixes: Record<string, string> = {
    [FormContextType.TEACHER]: 'FSC',
    [FormContextType.STUDENT]: 'SC',
    [FormContextType.TEAM_LEADER]: 'TLSC',
    [FormContextType.CONTENT_CREATOR]: 'SCTA', //prefix is not fix till now assume this SCTA(State Content Team Associate)
  };

  if (!(role in rolePrefixes)) {
    console.warn(`Unknown role: ${role}`); // Log a warning for unknown roles
    return null; // Return null or handle as needed
  }
  const yearSuffix = yearOfJoining ? yearOfJoining?.slice(-2) : currentYear;
  const prefix = rolePrefixes[role];
  const username = `${prefix}${stateCode}${yearSuffix}${randomNum}`;

  return { username, password: randomNum };
};

export const transformLabel = (label: string): string => {
  if (typeof label !== 'string') {
    return label;
  }
  return label
    ?.toLowerCase() // Convert to lowercase to standardize
    .replace(/[_-]/g, ' ') // Replace underscores and hyphens with spaces
    .replace(/\b\w/g, (char) => char.toUpperCase()); // Capitalize the first letter of each word
};

export const transformArray = (arr: State[]): State[] => {
  if (!arr || !Array.isArray(arr)) {
    return arr;
  }
  return arr?.map((item) => ({
    ...item,
    label: transformLabel(item.label),
  }));
};

export const firstLetterInUpperCase = (label: string): string => {
  if (!label) {
    return '';
  }

  return label
    ?.split(' ')
    ?.map((word) => word?.charAt(0).toUpperCase() + word?.slice(1))
    ?.join(' ');
};
export const capitalizeFirstLetterOfEachWordInArray = (
  arr: string[]
): string[] => {
  if (!arr) {
    return arr;
  }
  return arr?.map((str) =>
    str?.replace(/\b[a-z]/g, (char) => char.toUpperCase())
  );
};
export const fieldTextValidation = (text: string) => {
  if (!text) {
    return false;
  }
  const regex = /^[A-Za-z\s]+$/;
  return regex.test(text);
};

export const getCurrentYearPattern = () => {
  const currentYear = new Date().getFullYear();

  // Build the dynamic part for the current century
  let regexPart = '';
  if (currentYear >= 2000 && currentYear < 2100) {
    const lastDigit = currentYear % 10;
    const middleDigit = Math.floor((currentYear % 100) / 10);

    regexPart = `20[0-${
      middleDigit - 1
    }][0-9]|20${middleDigit}[0-${lastDigit}]`;
  }

  // Full regex covering 1900–1999, 2000 to current year
  return `^(19[0-9]{2}|${regexPart})$`;
};

export const mapFields = (formFields: any, Details: any) => {
  const initialFormData: any = {};

  formFields.fields.forEach((item: any) => {
    const customFieldValue = Details?.customFields?.find(
      (field: any) => field.fieldId === item.fieldId
    );

    const getValue = (data: any, field: any) => {
      if (item.default) {
        return item.default;
      }
      if (item?.isMultiSelect) {
        if (data[item.name] && item?.maxSelections > 1) {
          return [field?.value];
        } else if (item?.type === InputTypes.CHECKBOX) {
          return String(field?.value).split(',');
        } else {
          return field?.value?.toLowerCase();
        }
      } else if (item?.type === InputTypes.RADIO) {
        if (
          field?.value === FormValues?.REGULAR ||
          field?.value === FormValues?.REMOTE
        ) {
          return field?.code;
        }
        return field?.value || null;
      } else if (item?.type === InputTypes.NUMERIC) {
        return parseInt(String(field?.value));
      } else if (item?.type === InputTypes.TEXT) {
        return String(field?.value);
      } else {
        if (
          field?.value === FormValues.FEMALE ||
          field?.value === FormValues.MALE ||
          field?.value === FormValues.TRANSGENDER
        ) {
          return field?.value?.toLowerCase();
        }
        return field?.value?.toLowerCase();
      }
    };

    if (item.coreField) {
      if (item?.isMultiSelect) {
        if (Details[item.name] && item?.maxSelections > 1) {
          initialFormData[item.name] = [Details[item.name]];
        } else if (item?.type === 'checkbox') {
          initialFormData[item.name] = String(Details[item.name]).split(',');
        } else {
          initialFormData[item.name] = Details[item.name];
        }
      } else if (item?.type === 'radio') {
        initialFormData[item.name] = Details[item.name] || null;
      } else if (item?.type === 'numeric') {
        initialFormData[item.name] = Number(Details[item.name]);
      } else if (item?.type === 'text' && Details[item.name]) {
        initialFormData[item.name] = String(Details[item.name]);
      } else {
        if (Details[item.name]) {
          initialFormData[item.name] = Details[item.name];
        }
      }
    } else {
      const fieldValue = getValue(Details, customFieldValue);

      if (fieldValue) {
        initialFormData[item.name] = fieldValue;
      }
    }
  });

  return initialFormData;
};

// Helper function to get options by category
export const getOptionsByCategory = (frameworks: any, categoryCode: string) => {
  // Find the category by code
  const category = frameworks.categories.find(
    (category: any) => category.code === categoryCode
  );

  return (
    category?.terms?.map((term: any) => ({
      name: term.name,
      code: term.code,
      associations: term.associations,
    })) || []
  );
};

interface Association {
  identifier: string;
  code: string;
  name: string;
  category: string;
  status: string;
  [key: string]: any; // To include any additional fields
}

interface DataItem {
  name: string;
  code: string;
  associations: Association[];
}
export const getAssociationsByCode = (
  data: DataItem[],
  code: string
): Association[] | [] => {
  const foundItem = data.find((item) => item.code === code);
  return foundItem ? foundItem.associations : [];
};

export const getAssociationsByName = (
  data: DataItem[],
  name: string
): Association[] | [] => {
  const foundItem = data.find((item) => item.name === name);
  return foundItem ? foundItem.associations : [];
};

export const findCommonAssociations = (data1: any[], data2: any[]) => {
  return data1
    .map((item1) => {
      const item2 = data2.find((item) => item.code === item1.code);
      if (item2) {
        const commonAssociations = item1.associations.filter((assoc1: any) =>
          item2.associations.some(
            (assoc2: any) => assoc1.identifier === assoc2.identifier
          )
        );
        return {
          name: item1.name,
          code: item1.code,
          associations: commonAssociations,
        };
      }
      return null;
    })
    .filter(Boolean);
};

export function mergeCohortDetails(
  values: Value[],
  cohortDetails: CohortDetail[]
): Value[] {
  const filteredValues = values.map((value) => ({
    value: value.value,
    label: value.label,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    createdBy: value.createdBy,
    updatedBy: value.updatedBy,
  }));

  const newValues = cohortDetails.map((cohort) => ({
    value: cohort.name,
    label: cohort.name,
    createdAt: cohort.createdAt,
    updatedAt: cohort.updatedAt,
    createdBy: cohort.createdBy,
    updatedBy: cohort.updatedBy,
    cohortId: cohort.cohortId,
  }));

  return [...filteredValues, ...newValues];
}

interface DataItem {
  name: string;
  code: string;
  associations: Association[];
}

export const normalizeData = (data: any[]): DataItem[] => {
  if (!Array.isArray(data)) {
    console.warn('Invalid data format:', data);
    return [];
  }

  return data.flatMap((item) => {
    // Handle first data structure
    if (item.boards && Array.isArray(item.boards)) {
      return item.boards.map((board: any) => ({
        name: board.name || '',
        code: board.code || '',
        associations: item.associations || [],
      }));
    }

    return {
      name: item.name || '',
      code: item.code || '',
      associations: item.associations || [],
    };
  });
};

export const getAssociationsByCodeNew = (
  data: DataItem[] = [],
  code: string
): Association[] => {
  const normalizedData = normalizeData(data);

  const foundItem = normalizedData.find((item) => item.name === code);
  return foundItem?.associations || [];
};

export const getYouTubeThumbnail = (url: string): string => {
  const regex =
    /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:[^\/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const match = url.match(regex);

  if (match && match[1]) {
    const videoId = match[1];
    return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  } else {
    return '';
  }
};

export const filterAndMapAssociations = (
  category: string,
  options: any[],
  associationsList?: any[],
  codeKey: string = 'code'
) => {
  if (!Array.isArray(options)) {
    console.error('Options is not an array:', options);
    return [];
  }

  if (!associationsList || associationsList.length === 0) {
    return [];
  }

  return options
    ?.filter((option) => {
      const optionCode = option[codeKey];

      return associationsList.some(
        (assoc) => assoc[codeKey] === optionCode && assoc.category === category
      );
    })
    .map((option) => ({
      name: option.name,
      code: option.code,
      associations: option.associations || [],
    }));
};

export const getFilenameFromDataURL = (
  dataURLs: string[]
): (string | null)[] => {
  return dataURLs?.map((dataURL) => {
    // Check if the dataURL has a custom filename parameter
    const matches = dataURL.match(/filename=([^;&]+)/); // Look for `filename` in the query
    if (matches && matches[1]) {
      return decodeURIComponent(matches[1]);
    }

    return null;
  });
};
const convertImageUrlToDataUrl = async (imageUrl: string): Promise<string> => {
  try {
    const response = await axios.get(imageUrl, { responseType: 'arraybuffer' });
    const base64 = Buffer.from(response.data, 'binary').toString('base64');
    return `data:image/png;base64,${base64}`;
  } catch (error) {
    rethrowNetworkError(error);
    console.error('Error converting image URL to Data URL:', error);
    throw new Error('Failed to convert image to data URL');
  }
};

export default async ({ req, res }: any) => {
  const { imageUrl } = req.query;

  if (!imageUrl) {
    return res.status(400).json({ error: 'Image URL is required' });
  }

  try {
    const dataUrl = await convertImageUrlToDataUrl(imageUrl);
    res.status(200).json({ dataUrl });
  } catch (error) {
    res.status(500).json({ error: 'Failed to convert image' });
  }
};

export const convertAllImagesToDataUrls = async (imageUrls: string[]) => {
  const dataUrls: string[] = [];

  for (const imageUrl of imageUrls) {
    const dataUrl = await convertImageUrlToDataUrl(imageUrl);
    dataUrls.push(dataUrl);
  }

  return dataUrls;
};

export function convertImageToDataURL(imagePath: string, callback: any) {
  // Fetch the image as a blob
  globalThis.fetch(imagePath)
    .then((response) => response.blob())
    .then((blob) => {
      // Create a FileReader to convert the blob into a Data URL
      const reader = new FileReader();

      reader.onloadend = function () {
        // This is the Data URL of the image
        const dataUrl = reader.result;
        callback(dataUrl); // Call the callback with the Data URL
      };

      // Read the blob as a Data URL
      reader.readAsDataURL(blob);
    })
    .catch((error) => console.error('Error converting image:', error));
}

export const getLastDayDate = (): string => {
  const currentDate = new Date();
  currentDate.setDate(currentDate.getDate() - 1); // Subtract 1 day
  const year = currentDate.getFullYear();
  const month = String(currentDate.getMonth() + 1).padStart(2, '0'); // Month is zero-indexed
  const day = String(currentDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
export const calculateAge = (dob: any) => {
  const today = new Date();
  const age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    return age - 1;
  }
  return age;
};
export const calculateAgeFromDate = (dobString: any) => {
  const dob = new Date(dobString);
  const today = new Date();

  let age = today.getFullYear() - dob.getFullYear();

  const hasBirthdayPassedThisYear =
    today.getMonth() > dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate());

  if (!hasBirthdayPassedThisYear) {
    age--;
  }

  return age;
};
export const formatDateToDDMMYYYY = (dateStr: any) => {
  const date = new Date(dateStr);

  // Check for invalid date
  if (isNaN(date.getTime())) {
    return '-';
  }

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0'); // JS months are 0-indexed
  const year = date.getFullYear();

  return `${day}-${month}-${year}`;
};
export const preserveLocalStorage = () => {
  const keysToKeep = [
    'preferredLanguage',
    'mui-mode',
    'mui-color-scheme-dark',
    'mui-color-scheme-light',
    'hasSeenTutorial',
  ];

  const valuesToKeep: { [key: string]: any } = {};

  keysToKeep.forEach((key: string) => {
    const value = localStorage.getItem(key);
    if (value !== null) {
      valuesToKeep[key] = value;
    }
  });

  localStorage.clear();

  keysToKeep.forEach((key: string) => {
    if (valuesToKeep[key] !== undefined) {
      localStorage.setItem(key, valuesToKeep[key]);
    }
  });
};

export const formatDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

export const toPascalCase = (name: string | any) => {
  if (typeof name !== 'string') {
    return name;
  }
};

export const filterSchema = (schemaObj: any, role: any) => {
  const locationFields =
    role === 'mentor' ? ['block', 'village'] : ['batch', 'center'];

  const extractedFields: any = {};
  locationFields.forEach((field) => {
    if (schemaObj.schema.properties[field]) {
      extractedFields[field] = {
        title: schemaObj.schema.properties[field].title,
        fieldId: schemaObj.schema.properties[field].fieldId,
        field_type: schemaObj.schema.properties[field].field_type,
        maxSelection: schemaObj.schema.properties[field].maxSelection,
        isMultiSelect: schemaObj.schema.properties[field].isMultiSelect,
        'ui:widget': schemaObj.uiSchema[field]?.['ui:widget'] || 'select',
      };
    }
  });

  const newSchema = JSON.parse(JSON.stringify(schemaObj)); // Deep copy
  locationFields.forEach((field) => {
    delete newSchema.schema.properties[field];
    delete newSchema.uiSchema[field];
  });

  return { newSchema, extractedFields };
};

export function getReassignPayload(
  removedId: Array<string>,
  newCohortId: Array<string>
) {
  console.log('######### testss removedId', removedId);
  console.log('######### testss newCohortId', newCohortId);
  try {
    const cohortId = newCohortId;
    const removedIds = removedId.filter((id: string) => !cohortId.includes(id));
    return { cohortId, removedIds };
  } catch (e) {
    const removedIds: any = [];
    return { cohortId: newCohortId, removedIds };
  }
}
export const getUserDataFromLocal = (key: any) => {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    console.error('Error reading from localStorage:', error);
    return null;
  }
};
// export const navigateToMitraURL = (url: string) => {
//   try {
//     const currentUrl = window.location.href;
//     const encodedUrl = encodeURIComponent(currentUrl);
//     const accessToken = localStorage.getItem(
//       AppConst.STORAGE_KEYS.ACCESS_TOKEN
//     );
//     if (!accessToken) {
//       console.error('No access token found for MITRA navigation');
//       alert('Authentication token missing. Please login again.');
//       return;
//     }

//     // let mitraUrl = url.trim();

//     // const separator = mitraUrl.includes('?') ? '&' : '?';
//     // mitraUrl += `${separator}accToken=${accessToken}&rerouteUrl=${encodedUrl}`;

//     window.location.href = mitraUrl;
//   } catch (error) {
//     console.error('Error navigating to MITRA:', error);
//     alert('Error navigating to MITRA application. Please try again.');
//   }
// };
// Flag to prevent multiple redirects when multiple API calls fail simultaneously
let isAuthRedirecting = false;

export class UnauthorizedError extends Error {
  constructor() {
    super('Session expired. Please log in again.');
    this.name = 'UnauthorizedError';
  }
}

export const handleUnauthorizedError = (
  error?: any,
  response?: any
): boolean => {
  const is401 =
    error?.status === 401 ||
    error?.response?.status === 401 ||
    error?.response?.data?.responseCode === 401 ||
    error?.responseCode === 401 ||
    response?.status === 401 ||
    response?.statusCode === 401 ||
    response?.data?.responseCode === 401 ||
    response?.data?.statusCode === 401;
  
  if (is401 && !isAuthRedirecting) {
    isAuthRedirecting = true;
    
    // Keep the caller's destination and language so login can resume the
    // handoff. Credentials and all other previous-session data are removed.
    const context = [
      SHARED_KEYS.REDIRECT_URL,
      SHARED_KEYS.FLOW,
      SHARED_KEYS.PREFERRED_LANGUAGE,
      SHARED_KEYS.PREFERRED_LANGUAGE_LEGACY,
    ].map((key) => [key, localStorage.getItem(key)] as const);
    localStorage.clear();
    context.forEach(([key, value]) => {
      if (value !== null) localStorage.setItem(key, value);
    });
    
    // Clear all cookies
    const parentDomain = getParentDomain();
    document.cookie.split(';').forEach((cookie) => {
      const name = cookie.split('=')[0]?.trim() ?? '';
      if (name) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
        if (parentDomain) {
          document.cookie = `${name}=; domain=${parentDomain}; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
        }
      }
    });
    
    // Redirect to login with session expiry message
    window.location.replace(window.location.origin + '?unAuth=true');
    return true;
  }

  return is401;
};

// Reset function for testing purposes
export const resetAuthRedirectFlag = () => {
  isAuthRedirecting = false;
};

export const getParentDomain = (hostName?: string) => {
  if (typeof window === 'undefined' && !hostName) return '';
  const hostname = hostName || window.location.hostname;
  const parts = hostname.split('.');
  if (parts.length >= 2) {
    return '.' + parts.slice(-2).join('.');
  }
  return '';
};

export const setAccessTokenCookie = (accessToken: string) => {
  const mitraUrl = getEnvValue('NEXT_PUBLIC_MITRA_URL');
  let domain = '';

  if (mitraUrl) {
    try {
      // Check if it's a full URL
      const url =
        mitraUrl.startsWith('http') ? new URL(mitraUrl) : { hostname: mitraUrl };
      domain = getParentDomain(url.hostname);
    } catch (e) {
      console.error('Error parsing NEXT_PUBLIC_MITRA_URL:', e);
    }
  }

  if (!domain) {
    domain = getParentDomain();
  }

  if (domain) {
    document.cookie = `accessToken=${accessToken}; domain=${domain}; path=/; max-age=86400; secure; SameSite=Lax`;
  }
};

export const checkUserAcceptedTerms = async (
  token: string
): Promise<boolean> => {
  if (!token) return false;
  try {
    const response = await fetch(API_ENDPOINTS.userProfileRead, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-auth-token': token,
      },
    });

    if (handleUnauthorizedError(undefined, response)) throw new UnauthorizedError();
    if (!response.ok) {
      return false;
    }

    const data = await response.json();
    if (handleUnauthorizedError(data)) throw new UnauthorizedError();
    const profile = data?.result?.response || data?.result;
    return profile?.has_accepted_terms_and_conditions === true;
  } catch (error) {
    rethrowNetworkError(error);
    if (error instanceof UnauthorizedError) throw error;
    if (handleUnauthorizedError(error)) throw new UnauthorizedError();
    console.error('Error checking user accepted terms:', error);
    return false;
  }
};

export const updateUserAcceptedTerms = async (
  token: string
): Promise<boolean> => {
  if (!token) return false;
  try {
    const response = await fetch(API_ENDPOINTS.userProfileUpdate, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-auth-token': token,
      },
      body: JSON.stringify({
        has_accepted_terms_and_conditions: true,
      }),
    });

    if (handleUnauthorizedError(undefined, response)) throw new UnauthorizedError();
    if (!response.ok) {
      console.error(
        'Failed to update terms acceptance on server:',
        response.status
      );
      return false;
    }

    return true;
  } catch (error) {
    rethrowNetworkError(error);
    if (error instanceof UnauthorizedError) throw error;
    if (handleUnauthorizedError(error)) throw new UnauthorizedError();
    console.error('Error updating terms acceptance:', error);
    return false;
  }
};

/**
 * Helper to extract a parameter value from a URL string, handling single or double encoding,
 * query strings with '?' or malformed query strings with '&' or '%26', and URL hash.
 */
export const extractParamFromUrlString = (
  urlStr: string,
  paramNames: string[]
): string | null => {
  if (!urlStr) return null;
  let decoded = urlStr;
  for (let i = 0; i < 3; i++) {
    if (decoded.includes('%')) {
      try {
        decoded = decodeURIComponent(decoded);
      } catch {
        break;
      }
    } else {
      break;
    }
  }

  for (const name of paramNames) {
    const regex = new RegExp(`(?:[?&]|%26|%3F)${name}(?:=|%3D)([^&#%]*)`, 'i');
    const match = decoded.match(regex);
    if (match && match[1]) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return match[1];
      }
    }

    try {
      let parseable = decoded;
      if (!parseable.includes('?') && parseable.includes('&')) {
        parseable = parseable.replace('&', '?');
      }
      const parsed = new URL(parseable);
      const val = parsed.searchParams.get(name);
      if (val) return val;
    } catch {
      // ignore
    }
  }

  return null;
};

/**
 * Removes specified query parameters from a URL string (including malformed '%26param%3Dvalue' or '&param=value').
 */
export const cleanParamsFromUrlString = (
  urlStr: string,
  paramNames: string[]
): string => {
  if (!urlStr) return urlStr;
  let result = urlStr;
  for (let i = 0; i < 3; i++) {
    if (result.includes('%')) {
      try {
        result = decodeURIComponent(result);
      } catch {
        break;
      }
    } else {
      break;
    }
  }

  paramNames.forEach((param) => {
    const regex = new RegExp(
      `(?:[?&]|%26|%3F)${param}(?:=|%3D)[^&#%]*`,
      'gi'
    );
    result = result.replace(regex, '');
  });

  if (result.includes('&') && !result.includes('?')) {
    result = result.replace('&', '?');
  }
  result = result.replace(/\?&+/g, '?');
  result = result.replace(/&&+/g, '&');
  result = result.replace(/[?&]$/, '');
  return result;
};

/**
 * Reads query params (flow, accToken, redirectUrl, preferred_language) from the current URL
 * or from an encoded redirectUrl (including %26flow%3D... or &flow=...), saves them into localStorage,
 * and cleans sensitive/temporary params (accToken, flow) from the visible browser URL bar without reloading.
 */
export const extractAndStoreUrlParams = () => {
  if (typeof window === 'undefined')
    return { flow: null, accToken: null, redirectUrl: null };

  try {
    const url = new URL(window.location.href);
    const searchParams = url.searchParams;

    // A new redirectUrl starts a fresh handoff; omitted context must not be
    // inherited from the previous caller. URL values are stored again below.
    const rawRedirectUrl =
      searchParams.get(SHARED_KEYS.REDIRECT_URL) ||
      searchParams.get(SHARED_KEYS.REDIRECT_URL_LEGACY);
    if (rawRedirectUrl) {
      [
        SHARED_KEYS.FLOW,
        SHARED_KEYS.ACCESS_TOKEN,
        SHARED_KEYS.ACCESS_TOKEN_LEGACY,
        SHARED_KEYS.TOKEN,
        SHARED_KEYS.REFRESH_TOKEN,
        SHARED_KEYS.REFRESH_TOKEN_LEGACY,
        SHARED_KEYS.PREFERRED_LANGUAGE,
        SHARED_KEYS.PREFERRED_LANGUAGE_LEGACY,
      ].forEach((key) => localStorage.removeItem(key));
      document.cookie = 'accToken=; path=/; max-age=0';
    }
    const storedRedirectUrl = localStorage.getItem(SHARED_KEYS.REDIRECT_URL);
    // Repeated extraction after URL cleanup must not restore stale parameters
    // embedded in a stored destination. Only parse a newly supplied URL.
    let redirectCandidate = rawRedirectUrl;
    if (redirectCandidate) {
      for (let i = 0; i < 3; i++) {
        if (redirectCandidate.includes('%')) {
          try {
            redirectCandidate = decodeURIComponent(redirectCandidate);
          } catch {
            break;
          }
        } else {
          break;
        }
      }
    }

    // 2. Extract flow: check direct query params first, then check inside redirectCandidate, then window.location.href, then localStorage
    let flow = searchParams.get(SHARED_KEYS.FLOW);
    if (!flow && redirectCandidate) {
      flow = extractParamFromUrlString(redirectCandidate, [SHARED_KEYS.FLOW]);
    }
    if (!flow && typeof window !== 'undefined') {
      flow = extractParamFromUrlString(window.location.href, [SHARED_KEYS.FLOW]);
    }
    if (!flow && typeof window !== 'undefined') {
      flow = localStorage.getItem(SHARED_KEYS.FLOW);
    }
    if (flow) {
      localStorage.setItem(SHARED_KEYS.FLOW, flow);
    }

    // 3. Extract accToken: check direct query params first, then check inside redirectCandidate
    let accToken =
      searchParams.get(SHARED_KEYS.ACCESS_TOKEN) ||
      searchParams.get(SHARED_KEYS.ACCESS_TOKEN_LEGACY) ||
      searchParams.get(SHARED_KEYS.TOKEN);
    if (!accToken && redirectCandidate) {
      accToken = extractParamFromUrlString(redirectCandidate, [
        SHARED_KEYS.ACCESS_TOKEN,
        SHARED_KEYS.ACCESS_TOKEN_LEGACY,
        SHARED_KEYS.TOKEN,
      ]);
    }
    if (accToken) {
      localStorage.setItem(SHARED_KEYS.ACCESS_TOKEN, accToken);
      const isSecure = window.location.protocol === 'https:';
      const secureFlag = isSecure ? '; secure' : '';
      document.cookie = `accToken=${accToken}; path=/; max-age=86400${secureFlag}; SameSite=Lax`;
    }

    // 4. Extract refToken: check direct query params first, then check inside redirectCandidate
    let refToken =
      searchParams.get(SHARED_KEYS.REFRESH_TOKEN) ||
      searchParams.get(SHARED_KEYS.REFRESH_TOKEN_LEGACY);
    if (!refToken && redirectCandidate) {
      refToken = extractParamFromUrlString(redirectCandidate, [
        SHARED_KEYS.REFRESH_TOKEN,
        SHARED_KEYS.REFRESH_TOKEN_LEGACY,
      ]);
    }
    if (refToken) {
      localStorage.setItem(SHARED_KEYS.REFRESH_TOKEN, refToken);
    }

    // 5. Extract preferred_language
    let queryLang =
      searchParams.get(SHARED_KEYS.PREFERRED_LANGUAGE) ||
      searchParams.get(SHARED_KEYS.PREFERRED_LANGUAGE_LEGACY);
    if (!queryLang && redirectCandidate) {
      queryLang = extractParamFromUrlString(redirectCandidate, [
        SHARED_KEYS.PREFERRED_LANGUAGE,
        SHARED_KEYS.PREFERRED_LANGUAGE_LEGACY,
      ]);
    }
    if (queryLang) {
      const normalized = queryLang.trim().toLowerCase();
      localStorage.setItem(SHARED_KEYS.PREFERRED_LANGUAGE, normalized);
      localStorage.setItem(SHARED_KEYS.PREFERRED_LANGUAGE_LEGACY, normalized);
    }

    // 6. Only store redirectUrl in localStorage when sent through params
    if (rawRedirectUrl) {
      localStorage.setItem(SHARED_KEYS.REDIRECT_URL, rawRedirectUrl);
    }
    const finalRedirectUrl = rawRedirectUrl || storedRedirectUrl;

    // 7. Clean direct standalone query parameters (accToken, flow, redirectUrl, etc.) from visible URL bar without reloading
    let urlChanged = false;
    [
      'accToken',
      'accessToken',
      'token',
      'flow',
      'refToken',
      'refreshToken',
      'redirectUrl',
      'redirecturl',
    ].forEach((param) => {
      if (searchParams.has(param)) {
        searchParams.delete(param);
        urlChanged = true;
      }
    });

    if (urlChanged && window.history && window.history.replaceState) {
      const cleanUrl =
        url.pathname + (url.search ? url.search : '') + url.hash;
      window.history.replaceState(null, '', cleanUrl);
    }

    return { flow, accToken, redirectUrl: finalRedirectUrl, refToken };
  } catch (e) {
    console.error('Error in extractAndStoreUrlParams:', e);
    return { flow: null, accToken: null, redirectUrl: null };
  }
};

/**
 * Clears all localStorage, sessionStorage, cookies, and IndexedDB across all domains and paths.
 */
export const clearAllStorageAndCookies = () => {
  if (typeof window === 'undefined') return;

  // 1. Clear LocalStorage
  try {
    localStorage.clear();
  } catch {
    // ignore
  }

  // 2. Clear SessionStorage
  try {
    sessionStorage.clear();
  } catch {
    // ignore
  }

  // 3. Clear all Cookies across all paths and domain combinations
  try {
    const hostname = window.location.hostname;
    const parentDomain = getParentDomain();

    const domains: (string | undefined)[] = [undefined, '', hostname, `.${hostname}`];
    if (parentDomain) {
      domains.push(parentDomain);
      if (!parentDomain.startsWith('.')) {
        domains.push(`.${parentDomain}`);
      }
    }
    const hostParts = hostname.split('.');
    for (let i = 0; i < hostParts.length - 1; i++) {
      const d = '.' + hostParts.slice(i).join('.');
      if (!domains.includes(d)) {
        domains.push(d);
      }
    }

    const paths = ['/', window.location.pathname, ''];

    const cookieNames = new Set<string>();
    if (document.cookie) {
      document.cookie.split(';').forEach((cookie) => {
        const parts = cookie.split('=');
        const name = parts[0]?.trim();
        if (name) {
          cookieNames.add(name);
        }
      });
    }

    const commonCookieNames = [
      'accToken',
      'accessToken',
      'refToken',
      'refreshToken',
      'userId',
      'userStatus',
      'frameworkId',
      'token',
      'authToken',
      'auth-token',
      'X-auth-token',
      'preferred_language',
      'preferredLanguage',
    ];
    commonCookieNames.forEach((name) => cookieNames.add(name));

    cookieNames.forEach((name) => {
      paths.forEach((path) => {
        domains.forEach((domain) => {
          const domainStr = domain ? `domain=${domain}; ` : '';
          const pathStr = path ? `path=${path}; ` : '';
          document.cookie = `${name}=; ${domainStr}${pathStr}expires=Thu, 01 Jan 1970 00:00:00 UTC; max-age=0;`;
          document.cookie = `${name}=; ${domainStr}${pathStr}expires=Thu, 01 Jan 1970 00:00:00 UTC; max-age=0; secure; SameSite=Lax;`;
          document.cookie = `${name}=; ${domainStr}${pathStr}expires=Thu, 01 Jan 1970 00:00:00 UTC; max-age=0; secure; SameSite=None;`;
        });
      });
    });
  } catch {
    // ignore
  }

  // 4. Clear IndexedDB if supported
  try {
    if (window.indexedDB && typeof window.indexedDB.databases === 'function') {
      window.indexedDB.databases().then((databases) => {
        databases.forEach((database) => {
          if (database.name) {
            window.indexedDB.deleteDatabase(database.name);
          }
        });
      }).catch(() => {
        // ignore
      });
    }
  } catch {
    // ignore
  }
};

let redirectVersion = 0;
const pendingRedirects = new WeakMap<
  AppRouterInstance,
  { token: string; promise: Promise<void> }
>();

// Every authentication entry point uses this handoff. Repeated calls for the
// same login share one check; stale results cannot redirect a different page.
export const performRedirect = (
  accessToken: string,
  router: AppRouterInstance,
  defaultRoute = '/home',
  refreshToken?: string
): Promise<void> => {
  const pending = pendingRedirects.get(router);
  if (pending?.token === accessToken) return pending.promise;
  const version = ++redirectVersion;
  const pathname = window.location.pathname;
  const isCurrent = () =>
    version === redirectVersion && window.location.pathname === pathname;
  const promise = performRedirectInternal(
    accessToken, router, defaultRoute, refreshToken, isCurrent
  ).catch((error) => {
    return handleApiError(error, () => {
      if (!(error instanceof UnauthorizedError)) throw error;
    });
  }).finally(() => {
    if (version === redirectVersion) setPostLoginStatus({ loading: false });
    if (pendingRedirects.get(router)?.promise === promise) pendingRedirects.delete(router);
  });
  pendingRedirects.set(router, { token: accessToken, promise });
  return promise;
};

const performRedirectInternal = async (
  accessToken: string,
  router: AppRouterInstance,
  defaultRoute: string,
  refreshToken: string | undefined,
  isCurrent: () => boolean
) => {
  // Rebuild the caller URL with current tokens, flow, and language, then clear
  // local auth state so the embedded application cannot leak session data.
  const hasTnC =
    typeof window !== 'undefined' &&
    localStorage.getItem(SHARED_KEYS.TERMS_ENABLED) === 'true';
  let tcAccepted =
    typeof window !== 'undefined' &&
    localStorage.getItem(SHARED_KEYS.TERMS_ACCEPTED) === 'true';

  // Check if existing user has already accepted terms in profile
  if (hasTnC && !tcAccepted && accessToken) {
    const alreadyAccepted = await checkUserAcceptedTerms(accessToken);
    if (!isCurrent()) return;
    if (alreadyAccepted) {
      tcAccepted = true;
      if (typeof window !== 'undefined') {
        localStorage.setItem(SHARED_KEYS.TERMS_ACCEPTED, 'true');
      }
    }
  }

  if (hasTnC && !tcAccepted) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(SHARED_KEYS.ACCESS_TOKEN, accessToken);
      if (refreshToken) {
        localStorage.setItem(SHARED_KEYS.REFRESH_TOKEN, refreshToken);
      }
      const isSecure = window.location.protocol === 'https:';
      const secureFlag = isSecure ? '; secure' : '';
      document.cookie = `accToken=${accessToken}; path=/; max-age=86400${secureFlag}; SameSite=Lax`;
    }
    router.replace('/terms');
    return;
  }

  const redirectUrl =
    typeof window !== 'undefined'
      ? localStorage.getItem(SHARED_KEYS.REDIRECT_URL)
      : null;

  const flowVal =
    typeof window !== 'undefined'
      ? localStorage.getItem(SHARED_KEYS.FLOW)
      : null;

  if (hasFlow()) {
    // Account must retain the session and original destination when completion
    // is needed. Only the existing final handoff below clears browser storage.
    localStorage.setItem(SHARED_KEYS.ACCESS_TOKEN, accessToken);
    if (refreshToken) localStorage.setItem(SHARED_KEYS.REFRESH_TOKEN, refreshToken);
    const sessionIsCurrent = () =>
      isCurrent() &&
      localStorage.getItem(SHARED_KEYS.ACCESS_TOKEN) === accessToken &&
      localStorage.getItem(SHARED_KEYS.FLOW) === flowVal &&
      localStorage.getItem(SHARED_KEYS.REDIRECT_URL) === redirectUrl;
    setPostLoginStatus({ loading: true, error: '' });
    try {
      const { isMandatoryProfileComplete } = await import('../services/profileCompletionService');
      const complete = await isMandatoryProfileComplete();
      if (!sessionIsCurrent()) return;
      if (!complete) {
        router.replace('/account');
        return;
      }
    } catch (error) {
      if (error instanceof UnauthorizedError) return;
      if (!sessionIsCurrent()) return;
      handleApiError(error, () => {
        console.error('Error checking required profile fields:', error);
        setPostLoginStatus({ error: 'profileCheckFailed' });
        router.replace('/account');
      });
      return;
    }
  }

  if (!isCurrent()) return;

  const langVal =
    typeof window !== 'undefined'
      ? localStorage.getItem(SHARED_KEYS.PREFERRED_LANGUAGE) ||
        localStorage.getItem(SHARED_KEYS.PREFERRED_LANGUAGE_LEGACY)
      : null;

  const refTokenVal =
    refreshToken ||
    (typeof window !== 'undefined'
      ? localStorage.getItem(SHARED_KEYS.REFRESH_TOKEN)
      : null);

  if (redirectUrl) {
    let targetUrl = redirectUrl;
    try {
      let parseableUrl = redirectUrl;
      for (let i = 0; i < 3; i++) {
        if (parseableUrl.includes('%')) {
          try {
            parseableUrl = decodeURIComponent(parseableUrl);
          } catch {
            break;
          }
        } else {
          break;
        }
      }
      if (parseableUrl.includes('&') && !parseableUrl.includes('?')) {
        parseableUrl = parseableUrl.replace('&', '?');
      }
      const urlObj = new URL(parseableUrl);
      if (flowVal && !urlObj.searchParams.has('flow')) {
        urlObj.searchParams.set('flow', flowVal);
      }
      urlObj.searchParams.set('accToken', accessToken);
      if (refTokenVal) {
        urlObj.searchParams.set('refToken', refTokenVal);
      }
      if (langVal) {
        if (urlObj.searchParams.has('preferredLanguage')) {
          urlObj.searchParams.set('preferredLanguage', langVal);
        } else {
          urlObj.searchParams.set('preferred_language', langVal);
        }
      }
      targetUrl = urlObj.toString();
    } catch {
      const separator = targetUrl.includes('?') ? '&' : '?';
      const paramsList: string[] = [];
      if (flowVal && !targetUrl.includes('flow=')) {
        paramsList.push(`flow=${encodeURIComponent(flowVal)}`);
      }
      paramsList.push(`accToken=${encodeURIComponent(accessToken)}`);
      if (refTokenVal) {
        paramsList.push(`refToken=${encodeURIComponent(refTokenVal)}`);
      }
      if (
        langVal &&
        !targetUrl.includes('preferred_language=') &&
        !targetUrl.includes('preferredLanguage=')
      ) {
        paramsList.push(`preferred_language=${encodeURIComponent(langVal)}`);
      }
      targetUrl = `${targetUrl}${separator}${paramsList.join('&')}`;
    }

    // Clear all localStorage, sessionStorage, cookies, and IndexedDB before redirecting back!
    clearAllStorageAndCookies();

    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      window.location.replace(targetUrl);
    } else {
      router.replace(targetUrl);
    }
  } else {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(SHARED_KEYS.REDIRECT_URL);
    }
    router.replace(defaultRoute);
  }
};

export const getAllowedAuthMode = (): string[] => {
  const allowedAuthModeStr = localStorage.getItem('allowed_auth_mode');
  if (allowedAuthModeStr) {
    try {
      const parsed = JSON.parse(allowedAuthModeStr);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch (e) {
      console.error('Error parsing allowed_auth_mode from localStorage:', e);
    }
  }
  return [];
};

export const getAutoRegister = (): boolean => {
  if (typeof window === 'undefined') return false;
  const autoRegisterVal = localStorage.getItem('auto_register');
  return autoRegisterVal === 'true';
};
