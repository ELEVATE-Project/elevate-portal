// @ts-nocheck
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Form from '@rjsf/mui';
import validator from '@rjsf/validator-ajv8';
import axios from 'axios';
import Grid from '@mui/material/Grid';
import { Box, Button, Snackbar } from '@mui/material';
import {
  TextField,
  Container,
  Typography,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Alert,
} from '@mui/material';
import _ from 'lodash'; // Lodash for deep comparison
import CustomMultiSelectWidget from './RJSFWidget/CustomMultiSelectWidget';
import CustomCheckboxWidget from './RJSFWidget/CustomCheckboxWidget';
import CustomDateWidget from './RJSFWidget/CustomDateWidget';
import SearchTextFieldWidget from './RJSFWidget/SearchTextFieldWidget';
import CustomSingleSelectWidget from './RJSFWidget/CustomSingleSelectWidget';
import CustomRadioWidget from './RJSFWidget/CustomRadioWidget';
import CustomTextFieldWidget from './RJSFWidget/CustomTextFieldWidget';
import {
  calculateAgeFromDate,
  toPascalCase,
  transformLabel,
  setAccessTokenCookie,
  performRedirect,
  handleUnauthorizedError,
} from '../utils/Helper';
import UdiaseWithButton from './RJSFWidget/UdiaseWithButton';
import CustomEmailWidget from './RJSFWidget/CustomEmailWidget';
import {
  authenticateLoginUser,
  authenticateUser,
  fetchTenantData,
  schemaRead,
  signin,
  registerUserService,
  sendOtp,
  verifyOtpService,
} from '../services/LoginService';
import { useRouter } from 'next/navigation';
import OTPDialog from './OTPDialog';
import DynamicNotificationDialog from './DynamicNotificationDialog';
import { getOrgId } from '@shared-lib';
import { API_ENDPOINTS } from '../utils/API/APIEndpoints';
import { translatePipe } from '../utils/translatePipe';
import { Close } from '@mui/icons-material';
import IconButton from '@mui/material/IconButton';
import { useTranslation } from 'react-i18next';
import {
  extractReferenceValues,
  extractReferenceSubmissionValue,
  extractReferenceId,
  isReferenceObject,
} from '../utils/referenceFieldUtils';

const SubmitButton: React.FC<SubmitButtonProps> = (props) => {
  const { uiSchema } = props;
  const { norender } = getSubmitButtonOptions(uiSchema);
  if (norender) {
    return null;
  }
  return <button type="submit" style={{ display: 'none' }}></button>;
};

const DynamicForm = ({
  schema,
  uiSchema,
  SubmitaFunction,
  isCallSubmitInHandle,
  prefilledFormData,
  FormSubmitFunction,
  extraFields,
  hideSubmit,
  onChange,
  fieldIdMapping,
  isUpdate = false,
  fixedSubmit = false,
  profileFields = [],
  submitButtonText,
  primaryColor,
  secondaryColor,
}: any) => {
  const { t, i18n } = useTranslation();
  const activePrimary =
    primaryColor ||
    (typeof window !== 'undefined'
      ? localStorage.getItem('primaryColor')
      : null) ||
    '#572E91';
  const activeSecondary =
    secondaryColor ||
    (typeof window !== 'undefined'
      ? localStorage.getItem('secondaryColor')
      : null) ||
    '#FF9911';
  const [submitted, setSubmitted] = useState(false);
  const formRef = useRef(null);
  const [formSchema, setFormSchema] = useState(schema);
  const [formUiSchemaOriginal, setFormUiSchemaOriginal] = useState(uiSchema);
  const [formUiSchema, setFormUiSchema] = useState(uiSchema);
  const [formData, setFormData] = useState({});
  const profileDataRef = useRef({});
  const entityOptionsCache = useRef(new Map());
  const dropdownFields = React.useMemo(
    () => isUpdate ? profileFields.filter((field) => field.type === 'drop_down' && field.name) : [],
    [isUpdate, profileFields]
  );
  const parentValues = JSON.stringify(dropdownFields.map((field) =>
    field.dependsOn ? formData[field.dependsOn] : null
  ));

  useEffect(() => {
    if (!isUpdate || !dropdownFields.length) return;
    let cancelled = false;
    const tenantId = localStorage.getItem('tenantCode') || '';
    dropdownFields.forEach(async (field) => {
      const parent = field.dependsOn && formData[field.dependsOn];
      const parentId = parent?._id;
      if (field.dependsOn && !parentId) {
        setFormUiSchema((prev) => ({ ...prev, [field.name]: {
          ...prev[field.name], 'ui:options': { ...prev[field.name]?.['ui:options'], enumOptions: [] },
          'ui:disabled': true,
        } }));
        return;
      }
      const url = field.dependsOn
        ? API_ENDPOINTS.subEntityList(parentId, field.name)
        : API_ENDPOINTS.entityListByType(field.name);
      if (field.dependsOn) setFormUiSchema((prev) => ({ ...prev, [field.name]: {
        ...prev[field.name], 'ui:disabled': true,
        'ui:options': { ...prev[field.name]?.['ui:options'], enumOptions: [] },
      } }));
      try {
        const cacheKey = `${tenantId}:${url}`;
        let request = entityOptionsCache.current.get(cacheKey);
        if (!request) {
          request = fetch(url, { headers: { tenantId } }).then((response) => {
            if (!response.ok) throw new Error(`Options request failed: ${response.status}`);
            return response.json();
          });
          entityOptionsCache.current.set(cacheKey, request);
          request.catch(() => entityOptionsCache.current.delete(cacheKey));
        }
        const body = await request;
        const result = body?.result?.data ?? body?.result ?? [];
        const options = (Array.isArray(result) ? result : []).map((item) => {
          const value = item._id ?? item.id ?? item.value ?? item.externalId;
          return { value, label: translatePipe(item.name ?? item.label, i18n.language, String(value)), _originalData: item };
        }).filter((option) => option.value != null);
        if (!cancelled) setFormUiSchema((prev) => ({ ...prev, [field.name]: {
          ...prev[field.name], 'ui:disabled': field.isEditable === false,
          'ui:options': { ...prev[field.name]?.['ui:options'], enumOptions: options },
        } }));
      } catch (error) {
        console.error(`Unable to load options for ${field.name}:`, error);
        if (!cancelled) setFormUiSchema((prev) => ({ ...prev, [field.name]: {
          ...prev[field.name], 'ui:options': { ...prev[field.name]?.['ui:options'], enumOptions: [] },
        } }));
      }
    });
    return () => { cancelled = true; };
  }, [isUpdate, dropdownFields, parentValues, i18n.language]);
  // Preserve the values loaded from profile-read so an account update only
  // validates fields the user actually changes.
  const initialProfileFormData = useRef<Record<string, any> | null>(null);
  const [dependentSchema, setDependentSchema] = useState([]);
  const [isInitialCompleted, setIsInitialCompleted] = useState(false);
  const [hideAndSkipFields, setHideAndSkipFields] = useState({});
  const [isRenderCompleted, setIsRenderCompleted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, boolean>>({});
  const [isTouched, setIsTouched] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showEmailMobileError, setShowEmailMobileError] = useState('');
  const [requestData, setRequestData] = useState<any>({});
  const router = useRouter();
  const [showError, setShowError] = useState(false);
  const [showProfileUpdateSuccess, setShowProfileUpdateSuccess] = useState(
    false
  );
  const [isOpenOTP, setIsOpenOTP] = useState(false);
  const [registerData, setRegisterData] = useState<any>({});
  const [hashCode, setHashCode] = useState('');
  const [subroles, setSubroles] = useState<any[]>([]);
  const [alertSeverity, setAlertSeverity] = useState('');
  const [dialogConfig, setDialogConfig] = useState({
    open: false,
    type: '' as 'success' | 'userExists' | 'error' | '',
    title: '',
    message: '',
    buttonText: 'OK',
    showCloseIcon: false,
    route: null as string | null,
    accessToken: '',
  });
  const [usernameError, setUsernameError] = useState('');
  const [isUsernameValid, setIsUsernameValid] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string[]>>({});
  const [firstNameUsernameError, setFirstNameUsernameError] = useState('');
  const [errorButton, setErrorButton] = useState(false);
  const [otpAttempts, setOtpAttempts] = useState(0);
  const [lastOtpAttemptTime, setLastOtpAttemptTime] = useState<number | null>(
    null
  );

  const isUserExistsError = (msg: string) => {
    const lowerMsg = msg?.toLowerCase() || '';
    return (
      lowerMsg.includes('already taken') ||
      lowerMsg.includes('already exists') ||
      lowerMsg.includes('already registered')
    );
  };
  const [otpDisabled, setOtpDisabled] = useState(false);
  const [otpDisabledMessage, setOtpDisabledMessage] = useState('');
  const [tooManyRequests, setTooManyRequests] = useState(false);
  const [shortCooldown, setShortCooldown] = useState(false);
  const [shortCooldownTimer, setShortCooldownTimer] = useState(0);
  const [cooldownExpiry, setCooldownExpiry] = useState<number | null>(null);
  const [rateLimitExpiry, setRateLimitExpiry] = useState<number | null>(null);
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [isErrorButtonFromRateLimit, setIsErrorButtonFromRateLimit] =
    useState(false);
  const [countdownUpdate, setCountdownUpdate] = useState(0);
  const [currentTime, setCurrentTime] = useState(Date.now());

  // Regex to Error Mapping
  const patternErrorMessages = {
    '^(?=.*[a-zA-Z])[a-zA-Z ]+$':
      t('patternLettersOnly'),
    '^[a-zA-Z][a-zA-Z ]*[a-zA-Z]$':
      t('patternLettersOnly'),
    '^[a-zA-Z0-9.@]+$': t('patternNoSpacesOrSpecial'),
    '^[0-9]{10}$': t('patternValidMobile'),
    '^\\d{10}$': t('patternNumbersOnly'),
    '^(?=.*[0-9])(?=.*[a-z])(?=.*[A-Z])(?=.*[~!@#$%^&*()_+`\\-={}:";\'<>?,./\\\\])(?!.*\\s).{8,}$':
      t('passwordRequirements'),
  };

  // Validation functions
  const isValidEmail = (email: string) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  };

  const isValidMobile = (mobile: string) => {
    return /^[6-9]\d{9}$/.test(mobile);
  };

  const isValidUsername = (username: string) => {
    if (!username) return false;
    const usernameField = formSchema?.properties?.Username;
    if (usernameField) {
      const minLength = usernameField.minLength || 3;
      const maxLength = usernameField.maxLength || 40;
      if (username.length < minLength || username.length > maxLength) {
        return false;
      }
      const pattern = usernameField.pattern;
      if (pattern) {
        const regex = new RegExp(pattern);
        return regex.test(username);
      }
    }
    return /^[a-zA-Z0-9@._-]{3,40}$/.test(username);
  };
  const getPatternErrorMessage = (
    pattern: string,
    fieldName: string,
    policyMsg?: string
  ): string => {
    if (policyMsg && policyMsg.trim() !== '') {
      return policyMsg;
    }
    const predefinedMessages = {
      '^(?=.*[a-zA-Z])[a-zA-Z ]+$':
        'Numbers and special characters are not allowed',
      '^[a-zA-Z][a-zA-Z ]*[a-zA-Z]$':
        'Numbers and special characters are not allowed',
      '^[a-zA-Z0-9.@]+$': 'Space and special characters are not allowed',
      '^[0-9]{10}$': 'Enter a valid Mobile Number',
      '^\\d{10}$': 'Characters and special characters are not allowed',
      '^(?=.*[0-9])(?=.*[a-z])(?=.*[A-Z])(?=.*[~!@#$%^&*()_+`\\-={}:";\'<>?,./\\\\])(?!.*\\s).{8,}$':
        'Password must be at least 8 characters long and include an uppercase letter, a lowercase letter, a number, a special character, and no spaces.',
    };

    if (predefinedMessages[pattern]) {
      return predefinedMessages[pattern];
    }
    return generateIntelligentErrorMessage(pattern, fieldName);
  };

  const generateIntelligentErrorMessage = (
    pattern: string,
    fieldName: string
  ): string => {
    try {
      if (pattern.includes('^[0-9]') && pattern.includes('{10}$')) {
        return 'Please enter a valid 10-digit number';
      }

      if (pattern.includes('^[a-zA-Z]') && pattern.includes('+$')) {
        return 'Only letters are allowed';
      }

      if (pattern.includes('^[a-zA-Z0-9]') && !pattern.includes(' ')) {
        return 'Spaces are not allowed';
      }

      if (pattern.includes('\\d') && pattern.includes('{6}')) {
        const match = pattern.match(/\{(\d+)\}/);
        const length = match ? match[1] : 'required';
        return `Must be exactly ${length} digits`;
      }

      if (pattern.includes('@') && pattern.includes('\\.')) {
        return 'Please enter a valid email address';
      }
      return `Please enter a valid ${fieldName.toLowerCase()}`;
    } catch (error) {
      return `Invalid format for ${fieldName}`;
    }
  };

  const getFieldConstraints = (fieldName: string) => {
    if (!formSchema?.properties?.[fieldName]) return null;

    const field = formSchema.properties[fieldName];
    return {
      isRequired: formSchema.required?.includes(fieldName) || false,
      minLength: field.minLength,
      maxLength: field.maxLength,
      pattern: field.pattern,
      policyMsg: field.policyMsg, // Add this line
      isMultiSelect: field.isMultiSelect,
      maxSelections: field.maxSelections,
      type: field.type,
      fieldInputType: field.fieldInputType,
    };
  };

  const validateFieldDynamically = (
    fieldName: string,
    value: any
  ): string[] => {
    const constraints = getFieldConstraints(fieldName);
    const errors: string[] = [];

    if (!constraints) return errors;
    if (constraints.isRequired) {
      if (value === undefined || value === null || value === '') {
        errors.push(`${fieldName} is required`);
        return errors;
      }

      if (Array.isArray(value) && value.length === 0) {
        errors.push(`${fieldName} is required`);
        return errors;
      }

      if (typeof value === 'object' && value !== null) {
        const hasValues = Object.values(value).some(
          (val) => val !== undefined && val !== null && val !== ''
        );
        if (!hasValues) {
          errors.push(`${fieldName} is required`);
          return errors;
        }
      }
    }
    if (!value || value === '') return errors;
    // Dropdown values are entity references, not text entered by the user.
    // Text patterns and length limits cannot validate their IDs or objects.
    if (isUpdate && constraints.fieldInputType === 'drop_down') return errors;
    if (constraints.minLength && String(value).length < constraints.minLength) {
      errors.push(
        `${fieldName} must be at least ${constraints.minLength} characters`
      );
    }

    if (constraints.maxLength && String(value).length > constraints.maxLength) {
      errors.push(
        `${fieldName} must be at most ${constraints.maxLength} characters`
      );
    }

    if (constraints.pattern && value) {
      const regex = new RegExp(constraints.pattern);
      if (!regex.test(String(value))) {
        const errorMessage = getPatternErrorMessage(
          constraints.pattern,
          fieldName,
          constraints.policyMsg
        );
        errors.push(errorMessage);
      }
    }
    if (constraints.isMultiSelect && Array.isArray(value)) {
      if (
        constraints.maxSelections &&
        value.length > constraints.maxSelections
      ) {
        errors.push(
          `You can select at most ${constraints.maxSelections} options`
        );
      }
    }

    return errors;
  };
  const hasValidationErrors = () => {
    if (!formSchema?.properties) return true;

    const isDisabled = (fieldName) => {
      const fieldUiSchema = formUiSchema?.[fieldName];
      return (
        fieldUiSchema?.['ui:disabled'] === true ||
        fieldUiSchema?.['ui:widget'] === 'hidden'
      );
    };
    const hasValue = (value) => {
      if (Array.isArray(value)) return value.length > 0;
      if (typeof value === 'object' && value !== null) {
        return Object.values(value).some(
          (item) => item !== undefined && item !== null && item !== ''
        );
      }
      return value !== undefined && value !== null && String(value).trim() !== '';
    };

    const enabledFieldNames = Object.keys(formSchema.properties).filter(
      (fieldName) => !isDisabled(fieldName)
    );
    const hasChangedFromInitialValue = (fieldName) => {
      if (!isUpdate || !initialProfileFormData.current) return true;
      return (
        JSON.stringify(formData?.[fieldName] ?? null) !==
        JSON.stringify(initialProfileFormData.current?.[fieldName] ?? null)
      );
    };
    // Existing invalid values do not block unrelated edits, but required
    // editable fields must have values before the profile can be saved.
    const hasFieldErrors = enabledFieldNames.some(
      (fieldName) =>
        Boolean(fieldErrors[fieldName]) &&
        (!isUpdate || hasChangedFromInitialValue(fieldName))
    );
    const hasFormErrors = enabledFieldNames.some(
      (fieldName) =>
        validateFieldDynamically(fieldName, formData?.[fieldName]).length > 0 &&
        (!isUpdate || hasChangedFromInitialValue(fieldName))
    );
    const requiredFieldNames = isUpdate
      ? Object.keys(formSchema.properties).filter((fieldName) => {
          const field = profileFields.find((item) => item.name === fieldName);
          return field?.isEditable !== false && formUiSchema?.[fieldName]?.['ui:widget'] !== 'hidden';
        })
      : enabledFieldNames;
    const hasMissingRequiredField = requiredFieldNames.some((fieldName) => {
      const fieldSchema = formSchema.properties[fieldName];
      const isRequired =
        fieldSchema?.isRequired === true ||
        formSchema.required?.includes(fieldName) === true;
      return isRequired && !hasValue(formData?.[fieldName]);
    });

    return (
      hasFieldErrors ||
      hasFormErrors ||
      hasMissingRequiredField
    );
  };
  const getRegistrationCode = (formData) => {
    const regConfig = schema.meta?.registrationCodeConfig;
    if (regConfig && regConfig.name) {
      const fieldValue = formData[regConfig.name];
      const valueRef = regConfig.value_ref || 'external_id';
      if (!fieldValue) return '';
      if (typeof fieldValue === 'object') {
        return String(fieldValue[valueRef] ?? '');
      }
      return String(fieldValue ?? '');
    }
    const manual =
      formData.registrationcode ??
      formData['Registration Code'] ??
      formData.registration_code;
    if (manual && typeof manual === 'object') {
      return String(manual.externalId ?? manual.external_id ?? '');
    }
    return manual != null ? String(manual) : '';
  };

  const checkOtpAttempts = () => {
    const now = Date.now();
    const cooldownPeriod = 2 * 60 * 1000; // 2 minutes in milliseconds

    if (rateLimitExpiry && now > rateLimitExpiry) {
      setOtpAttempts(0);
      setRateLimitExpiry(null);
      setTooManyRequests(false);
      setIsRateLimited(false);
      setOtpDisabled(false);
      setOtpDisabledMessage('');
      if (isErrorButtonFromRateLimit) {
        setErrorButton(false);
        setIsErrorButtonFromRateLimit(false);
      }
      return true;
    }

    if (otpAttempts >= 3) {
      setTooManyRequests(true);
      setIsRateLimited(true);
      setRateLimitExpiry(now + cooldownPeriod);
      return false;
    }

    return true;
  };

  useEffect(() => {
    const timer = setInterval(() => {
      if (rateLimitExpiry && Date.now() > rateLimitExpiry) {
        setOtpAttempts(0);
        setRateLimitExpiry(null);
        setTooManyRequests(false);
        setIsRateLimited(false);
        setOtpDisabled(false);
        setOtpDisabledMessage('');
        if (isErrorButtonFromRateLimit) {
          setErrorButton(false);
          setIsErrorButtonFromRateLimit(false);
        }
      }
    }, 1000); // Check every second

    return () => clearInterval(timer);
  }, [rateLimitExpiry, isErrorButtonFromRateLimit]);

  useEffect(() => {
    let timer: NodeJS.Timeout;

    if (isRateLimited && rateLimitExpiry) {
      setCurrentTime(Date.now());

      timer = setInterval(() => {
        const now = Date.now();
        if (now >= rateLimitExpiry) {
          clearInterval(timer);
          setIsRateLimited(false);
          setRateLimitExpiry(null);
          setTooManyRequests(false);
          setOtpDisabled(false);
          setOtpDisabledMessage('');
          if (isErrorButtonFromRateLimit) {
            setErrorButton(false);
            setIsErrorButtonFromRateLimit(false);
          }
        } else {
          setCurrentTime(now);
        }
      }, 1000);
    }

    return () => {
      if (timer) {
        clearInterval(timer);
      }
    };
  }, [isRateLimited, rateLimitExpiry, isErrorButtonFromRateLimit]);
  useEffect(() => {
    if (formData?.dob) {
      let age = calculateAgeFromDate(formData?.dob);
      let oldFormSchema = formSchema;
      let oldFormUiSchema = formUiSchema;
      let requiredArray = oldFormSchema?.required;
      let requiredKeys = ['parent_phone', 'guardian_relation', 'guardian_name'];
      if (oldFormSchema?.properties?.guardian_relation) {
        if (age < 18) {
          requiredKeys.forEach((item) => {
            if (!requiredArray.includes(item)) {
              requiredArray.push(item);
            }
          });
          const updatedUiSchema = { ...oldFormUiSchema };
          requiredKeys.forEach((key) => {
            if (updatedUiSchema.hasOwnProperty(key)) {
              updatedUiSchema[key] = {
                ...updatedUiSchema[key],
                'ui:widget': 'CustomTextFieldWidget',
              };
            }
          });
          oldFormUiSchema = updatedUiSchema;
        } else {
          requiredArray = requiredArray.filter(
            (key) => !requiredKeys.includes(key)
          );
          const updatedUiSchema = { ...oldFormUiSchema };
          requiredKeys.forEach((key) => {
            if (updatedUiSchema.hasOwnProperty(key)) {
              updatedUiSchema[key] = {
                ...updatedUiSchema[key],
                'ui:widget': 'hidden',
              };
            }
          });
          oldFormUiSchema = updatedUiSchema;
        }
        oldFormSchema.required = requiredArray;
        setFormSchema(oldFormSchema);
        setFormUiSchema(oldFormUiSchema);
      }
    }
    if (formData?.Role !== '') {
      const updatedFormSchema = {
        ...formSchema,
        required: formSchema.required?.filter((key) => key !== 'Role'),
      };

      const updatedFormUiSchema = {
        ...formUiSchema,
        subRoles: {
          ...formUiSchema.subRoles,
          'ui:widget': 'CustomSingleSelectWidget',
        },
      };

      setFormSchema(updatedFormSchema);
      setFormUiSchema(updatedFormUiSchema);
    } else {
      const updatedFormSchema = {
        ...formSchema,
        required: formSchema.required?.filter((key) => key !== 'role'),
      };

      const updatedFormUiSchema = {
        ...formUiSchema,
        subRoles: {
          ...formUiSchema.subRoles,
          'ui:widget': 'hidden',
        },
      };

      setFormSchema(updatedFormSchema);
      setFormUiSchema(updatedFormUiSchema);
    }

    if (formData?.udise === '' || formData?.Udise === '') {
      setFieldErrors((prev) => ({
        ...prev,
        udise: true,
        Udise: true,
      }));
      setFormErrors((prev) => ({
        ...prev,
        udise: ['UDISE code is required'],
        Udise: ['UDISE code is required'],
      }));
    } else if (formData?.udise || formData?.Udise) {
      setFieldErrors((prev) => ({
        ...prev,
        udise: false,
        Udise: false,
      }));
      setFormErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors.udise;
        delete newErrors.Udise;
        return newErrors;
      });
    }
  }, [formData]);

  const handleFieldError = (fieldName: string, hasError: boolean) => {
    setFieldErrors((prev) => ({
      ...prev,
      [fieldName]: hasError,
    }));
  };

  const hasFormErrors = Object.values(fieldErrors).some(Boolean);

  useEffect(() => {
    if (isInitialCompleted === true) {
      renderPrefilledForm();
    }
  }, [isInitialCompleted]);

  useEffect(() => {
    if (prefilledFormData && Object.keys(prefilledFormData).length > 0) {
      if (isUpdate && !initialProfileFormData.current) {
        initialProfileFormData.current = { ...prefilledFormData };
      }
      setFormData((prev: any) => ({
        ...prev,
        ...prefilledFormData,
      }));
      if (isUpdate) profileDataRef.current = { ...profileDataRef.current, ...prefilledFormData };

      if (isUpdate) {
        const userEmail = (
          prefilledFormData.email ||
          prefilledFormData.Email ||
          ''
        ).trim();
        const userPhone = (
          prefilledFormData.mobile ||
          prefilledFormData.Mobile ||
          prefilledFormData.phone ||
          prefilledFormData.Phone ||
          ''
        ).trim();

        setFormUiSchema((prev: any) => {
          if (!prev) return prev;
          const updated = { ...prev };
          Object.keys(updated).forEach((key) => {
            const lower = key.toLowerCase();
            if (lower === 'username') {
              updated[key] = {
                ...updated[key],
                'ui:readonly': true,
                'ui:disabled': true,
              };
            }
            if (userEmail && lower.includes('email')) {
              updated[key] = {
                ...updated[key],
                'ui:readonly': true,
                'ui:disabled': true,
              };
            }
            if (
              userPhone &&
              (lower.includes('mobile') ||
                lower.includes('phone') ||
                lower.includes('contact'))
            ) {
              updated[key] = {
                ...updated[key],
                'ui:readonly': true,
                'ui:disabled': true,
              };
            }
          });
          return updated;
        });
      }
    }
  }, [prefilledFormData, isUpdate]);

  useEffect(() => {
    if (isCallSubmitInHandle) {
      SubmitaFunction(formData);
    }
  }, [formData]);

  useEffect(() => {
    if (isRenderCompleted === true) {
      // handleChange({ formData: prefilledFormData });
    }
  }, [isRenderCompleted]);

  useEffect(() => {
    function extractSkipAndHide(schema: any): Record<string, any> {
      const skipAndHideMap: Record<string, any> = {};

      Object.entries(schema.properties).forEach(
        ([key, value]: [string, any]) => {
          if (value.extra?.skipAndHide) {
            skipAndHideMap[key] = value.extra.skipAndHide;
          }
        }
      );

      return skipAndHideMap;
    }
    const extractedSkipAndHide = extractSkipAndHide(schema);
    setHideAndSkipFields(extractedSkipAndHide);
  }, [schema]);

  const prevFormData = useRef({});

  useEffect(() => {
    const fetchApiData = async (schema) => {
      const initialApis = extractApiProperties(schema, 'initial');
      const dependentApis = extractApiProperties(schema, 'dependent');
      setDependentSchema(dependentApis);

      try {
        const apiRequests = initialApis.map((field) => {
          const { api } = field;
          let customHeader = api?.header
            ? {
                tenantId:
                  api.header.tenantId === '**'
                    ? localStorage.getItem('tenantId') ||
                      localStorage.getItem('tenantCode') ||
                      ''
                    : api.header.tenantId,
                Authorization:
                  api.header.Authorization === '**'
                    ? `Bearer ${localStorage.getItem('token') || ''}`
                    : api.header.Authorization,
                academicyearid:
                  api.header.academicyearid === '**'
                    ? localStorage.getItem('academicYearId') || ''
                    : api.header.academicyearid,
              }
            : {};
          const config = {
            method: api.method,
            url: api.url,
            headers: { 'Content-Type': 'application/json', ...customHeader },
            ...(api.method === 'POST' && { data: api.payload }),
          };
          return axios(config)
            .then((response) => ({
              fieldKey: field.key,
              data: getNestedValue(response.data, api.options.optionObj),
            }))
            .catch((error) => ({
              error: error,
              fieldKey: field.key,
            }));
        });

        const responses = await Promise.all(apiRequests);
        if (!responses[0]?.error) {
          setFormSchema((prevSchema) => {
            const updatedProperties = { ...prevSchema.properties };
            responses.forEach(({ fieldKey, data }) => {
              let label = prevSchema.properties[fieldKey].api.options.label;
              let value = prevSchema.properties[fieldKey].api.options.value;
              if (updatedProperties[fieldKey]?.isMultiSelect === true) {
                updatedProperties[fieldKey] = {
                  ...updatedProperties[fieldKey],
                  items: {
                    type: 'string',
                    enum: data
                      ? data?.map((item) => item?.[value].toString())
                      : ['Select'],
                    enumNames: data
                      ? data?.map((item) =>
                          transformLabel(item?.[label].toString())
                        )
                      : ['Select'],
                  },
                };
              } else {
                updatedProperties[fieldKey] = {
                  ...updatedProperties[fieldKey],
                  enum: data
                    ? data?.map((item) => item?.[value].toString())
                    : ['Select'],
                  enumNames: data
                    ? data?.map((item) =>
                        transformLabel(item?.[label].toString())
                      )
                    : ['Select'],
                };
              }
            });
            return { ...prevSchema, properties: updatedProperties };
          });
        } else {
          setFormSchema((prevSchema) => {
            const updatedProperties = { ...prevSchema.properties };
            let fieldKey = responses[0]?.fieldKey;
            if (updatedProperties[fieldKey]?.isMultiSelect === true) {
              updatedProperties[fieldKey] = {
                ...updatedProperties[fieldKey],
                items: {
                  type: 'string',
                  enum: ['Select'],
                  enumNames: ['Select'],
                },
              };
            } else {
              updatedProperties[fieldKey] = {
                ...updatedProperties[fieldKey],
                enum: ['Select'],
                enumNames: ['Select'],
              };
            }
            return { ...prevSchema, properties: updatedProperties };
          });
        }

        setIsInitialCompleted(true);
      } catch (error) {
        console.error('Error fetching API data:', error);
      }
    };

    const getNestedValue = (obj, path) => {
      if (path === '') {
        return obj;
      } else {
        return path.split('.').reduce((acc, key) => acc && acc[key], obj);
      }
    };
    fetchApiData(schema);
    const updateSchemaTitles = (schema, t) => {
      if (!schema || typeof schema !== 'object') return schema;

      const updatedSchema = { ...schema };

      if (updatedSchema.title) {
        updatedSchema.title = t(updatedSchema.title);
      }

      if (updatedSchema.properties) {
        updatedSchema.properties = Object.keys(updatedSchema.properties).reduce(
          (acc, key) => {
            acc[key] = updateSchemaTitles(updatedSchema.properties[key], t);
            return acc;
          },
          {}
        );
      }

      return updatedSchema;
    };
  }, []);

  const extractApiProperties = (schema, callType) => {
    return Object.entries(schema.properties)
      .filter(([_, value]) => value.api && value.api.callType === callType)
      .map(([key, value]) => ({ key, ...value }));
  };

  const renderPrefilledForm = () => {
    const temp_prefilled_form = { ...prefilledFormData };
    const dependentApis = extractApiProperties(schema, 'dependent');
    const initialApis = extractApiProperties(schema, 'initial');

    if (dependentApis.length > 0 && initialApis.length > 0) {
      let initialKeys = initialApis.map((item) => item.key);
      let dependentKeys = dependentApis.map((item) => item.key);
      dependentKeys = [...initialKeys, ...dependentKeys];

      const removeDependentKeys = (formData, keysToRemove) => {
        const updatedData = { ...formData };
        keysToRemove.forEach((key) => delete updatedData[key]);
        return updatedData;
      };
      let updatedFormData = removeDependentKeys(
        temp_prefilled_form,
        dependentKeys
      );
      setFormData(updatedFormData);
      const filterDependentKeys = (
        formData: Record<string, any>,
        keysToKeep: string[]
      ) => {
        return Object.fromEntries(
          Object.entries(formData).filter(([key]) => keysToKeep.includes(key))
        );
      };
      let filteredFormData = filterDependentKeys(
        temp_prefilled_form,
        dependentKeys
      );
      const filteredFormDataKey = Object.keys(filteredFormData);
      let filterDependentApis = [];
      for (let i = 0; i < filteredFormDataKey.length; i++) {
        filterDependentApis.push({
          key: filteredFormDataKey[i],
          data: schema.properties[filteredFormDataKey[i]],
        });
      }
      const workingSchema = filterDependentApis;

      const getNestedValue = (obj, path) => {
        if (path === '') {
          return obj;
        } else {
          return path.split('.').reduce((acc, key) => acc && acc[key], obj);
        }
      };

      const fetchDependentApis = async () => {
        const dependentApis = workingSchema;
        try {
          const apiRequests = dependentApis.map((realField) => {
            const field = realField?.data;
            const { api } = realField?.data;
            const key = realField?.key;

            const changedField = field?.api?.dependent;
            const changedFieldValue = temp_prefilled_form[changedField];
            let isMultiSelect = field?.isMultiSelect;
            let updatedPayload = replaceControllingField(
              api.payload,
              changedFieldValue,
              isMultiSelect
            );

            let customHeader = api?.header
              ? {
                  tenantId:
                    api.header.tenantId === '**'
                      ? localStorage.getItem('tenantId') ||
                        localStorage.getItem('tenantCode') ||
                        ''
                      : api.header.tenantId,
                  Authorization:
                    api.header.Authorization === '**'
                      ? `Bearer ${localStorage.getItem('token') || ''}`
                      : api.header.Authorization,
                  academicyearid:
                    api.header.academicyearid === '**'
                      ? localStorage.getItem('academicYearId') || ''
                      : api.header.academicyearid,
                }
              : {};
            const config = {
              method: api.method,
              url: api.url,
              headers: { 'Content-Type': 'application/json', ...customHeader },
              ...(api.method === 'POST' && { data: updatedPayload }),
            };
            if (key) {
              const changedField = key;

              const workingSchema1 = dependentSchema?.filter(
                (item) => item.api && item.api.dependent === changedField
              );
              if (workingSchema1.length > 0) {
                const changedFieldValue = temp_prefilled_form[changedField];

                const getNestedValue = (obj, path) => {
                  if (path === '') {
                    return obj;
                  } else {
                    return path
                      .split('.')
                      .reduce((acc, key) => acc && acc[key], obj);
                  }
                };

                const fetchDependentApis = async () => {
                  const dependentApis = workingSchema1;
                  try {
                    const apiRequests = dependentApis.map((field) => {
                      const { api, key } = field;

                      let isMultiSelect = field?.isMultiSelect;
                      let updatedPayload = replaceControllingField(
                        api.payload,
                        changedFieldValue,
                        isMultiSelect
                      );
                      let customHeader = api?.header
                        ? {
                            tenantId:
                              api.header.tenantId === '**'
                                ? localStorage.getItem('tenantId') ||
                                  localStorage.getItem('tenantCode') ||
                                  ''
                                : api.header.tenantId,
                            Authorization:
                              api.header.Authorization === '**'
                                ? `Bearer ${
                                    localStorage.getItem('token') || ''
                                  }`
                                : api.header.Authorization,
                            academicyearid:
                              api.header.academicyearid === '**'
                                ? localStorage.getItem('academicYearId') || ''
                                : api.header.academicyearid,
                          }
                        : {};
                      const config = {
                        method: api.method,
                        url: api.url,
                        headers: {
                          'Content-Type': 'application/json',
                          ...customHeader,
                        },
                        ...(api.method === 'POST' && { data: updatedPayload }),
                      };
                      return axios(config)
                        .then((response) => ({
                          fieldKey: field.key,
                          data: getNestedValue(
                            response.data,
                            api.options.optionObj
                          ),
                        }))
                        .catch((error) => ({
                          error: error,
                          fieldKey: field.key,
                        }));
                    });

                    const responses = await Promise.all(apiRequests);
                    if (!responses[0]?.error) {
                      setFormSchema((prevSchema) => {
                        const updatedProperties = { ...prevSchema.properties };
                        responses.forEach(({ fieldKey, data }) => {
                          let label =
                            prevSchema.properties[fieldKey].api.options.label;
                          let value =
                            prevSchema.properties[fieldKey].api.options.value;
                          if (
                            updatedProperties[fieldKey]?.isMultiSelect === true
                          ) {
                            updatedProperties[fieldKey] = {
                              ...updatedProperties[fieldKey],
                              items: {
                                type: 'string',
                                enum: data?.map((item) =>
                                  item?.[value].toString()
                                ),
                                enumNames: data?.map((item) =>
                                  transformLabel(item?.[label].toString())
                                ),
                              },
                            };
                          } else {
                            updatedProperties[fieldKey] = {
                              ...updatedProperties[fieldKey],
                              enum: data?.map((item) =>
                                item?.[value].toString()
                              ),
                              enumNames: data?.map((item) =>
                                transformLabel(item?.[label].toString())
                              ),
                            };
                          }
                        });

                        return { ...prevSchema, properties: updatedProperties };
                      });
                    } else {
                      setFormSchema((prevSchema) => {
                        const updatedProperties = { ...prevSchema.properties };
                        let fieldKey = responses[0]?.fieldKey;
                        if (
                          updatedProperties[fieldKey]?.isMultiSelect === true
                        ) {
                          updatedProperties[fieldKey] = {
                            ...updatedProperties[fieldKey],
                            items: {
                              type: 'string',
                              enum: ['Select'],
                              enumNames: ['Select'],
                            },
                          };
                        } else {
                          updatedProperties[fieldKey] = {
                            ...updatedProperties[fieldKey],
                            enum: ['Select'],
                            enumNames: ['Select'],
                          };
                        }
                        return { ...prevSchema, properties: updatedProperties };
                      });
                    }
                  } catch (error) {
                    console.error('Error fetching dependent APIs:', error);
                  }
                };
                fetchDependentApis();
              }
            }

            return axios(config).then((response) => ({
              fieldKey: key,
              data: getNestedValue(response.data, api.options.optionObj),
            }));
          });

          const responses = await Promise.all(apiRequests);
          setFormSchema((prevSchema) => {
            const updatedProperties = { ...prevSchema.properties };
            responses.forEach(({ fieldKey, data }) => {
              let label = prevSchema.properties[fieldKey].api.options.label;
              let value = prevSchema.properties[fieldKey].api.options.value;
              if (updatedProperties[fieldKey]?.isMultiSelect === true) {
                updatedProperties[fieldKey] = {
                  ...updatedProperties[fieldKey],
                  items: {
                    type: 'string',
                    enum: data?.map((item) => item?.[value].toString()),
                    enumNames: data?.map((item) =>
                      transformLabel(item?.[label].toString())
                    ),
                  },
                };
              } else {
                updatedProperties[fieldKey] = {
                  ...updatedProperties[fieldKey],
                  enum: data?.map((item) => item?.[value].toString()),
                  enumNames: data?.map((item) =>
                    transformLabel(item?.[label].toString())
                  ),
                };
              }
            });

            return { ...prevSchema, properties: updatedProperties };
          });
        } catch (error) {
          console.error('Error fetching dependent APIs:', error);
        }
      };
      fetchDependentApis();
      setFormData(temp_prefilled_form);

      function getSkipKeys(skipHideObject, formData) {
        let skipKeys = [];

        Object.keys(skipHideObject).forEach((key) => {
          if (formData[key] && skipHideObject[key][formData[key]]) {
            skipKeys = skipKeys.concat(skipHideObject[key][formData[key]]);
          }
        });

        return skipKeys;
      }

      const skipKeys = getSkipKeys(hideAndSkipFields, temp_prefilled_form);
      let updatedUISchema = formUiSchemaOriginal;
      function hideFieldsInUISchema(uiSchema, fieldsToHide) {
        const updatedUISchema = { ...uiSchema };

        fieldsToHide.forEach((field) => {
          if (updatedUISchema[field]) {
            updatedUISchema[field] = {
              ...updatedUISchema[field],
              originalWidget: updatedUISchema[field]['ui:widget'], // Store original widget type
              'ui:widget': 'hidden',
            };
          }
        });

        return updatedUISchema;
      }
      const hiddenUISchema = hideFieldsInUISchema(updatedUISchema, skipKeys);
      setFormUiSchema(hiddenUISchema);
    }
    setIsRenderCompleted(true);
  };

  const getDependentKeys = (schema, startKey) => {
    const properties = schema.properties;
    const dependentKeys = [];

    const findDependencies = (key) => {
      Object.keys(properties).forEach((propKey) => {
        const field = properties[propKey];
        if (field.api && field.api.dependent === key) {
          dependentKeys.push(propKey);
          findDependencies(propKey); // Recursively check deeper dependencies
        }
      });
    };

    findDependencies(startKey);
    return dependentKeys;
  };

  const hasObjectChanged = (oldObj, newObj) => {
    const keys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);

    for (let key of keys) {
      const oldValue = oldObj[key] || [];
      const newValue = newObj[key] || [];
      if (Array.isArray(oldValue) && Array.isArray(newValue)) {
        if (oldValue.length !== newValue.length) return true;
        const isDifferent = oldValue.some(
          (val, index) => val !== newValue[index]
        );
        if (isDifferent) return true;
      } else if (oldValue !== newValue) {
        return true;
      }
    }

    return false;
  };

  const replaceControllingField = (
    payload,
    changedFieldValue,
    isMultiSelect
  ) => {
    const updatedPayload = JSON.parse(JSON.stringify(payload));
    const newValue = isMultiSelect
      ? Array.isArray(changedFieldValue)
        ? [...changedFieldValue]
        : [changedFieldValue]
      : changedFieldValue;
    const replaceNested = (obj) => {
      if (Array.isArray(obj)) {
        obj.forEach((item, index) => {
          if (typeof item === 'object' && item !== null) {
            replaceNested(item); // Recursive call for nested objects/arrays
          } else if (item === '**') {
            obj[index] = newValue;
          }
        });
      } else if (typeof obj === 'object' && obj !== null) {
        Object.keys(obj).forEach((key) => {
          if (obj[key] === '**') {
            obj[key] = newValue;
          } else if (typeof obj[key] === 'object' && obj[key] !== null) {
            replaceNested(obj[key]); // Recursive call for nested objects/arrays
          }
        });
      }
    };
    replaceNested(updatedPayload);

    return updatedPayload;
  };

  const getChangedField = (
    formData: Record<string, any>,
    prevFormData: Record<string, any>
  ) => {
    return Object.keys(formData).find((key) => {
      const newValue = formData[key];
      const oldValue = prevFormData[key];

      if (Array.isArray(newValue) && Array.isArray(oldValue)) {
        return (
          newValue.length !== oldValue.length ||
          !newValue.every((val) => oldValue.includes(val))
        );
      } else {
        return newValue !== oldValue;
      }
    });
  };

  useEffect(() => {
    if (formData.email || formData.mobile) {
      setShowEmailMobileError('');
    }
  }, [formData.email, formData.mobile]);

  const checkUsernameAvailability = useCallback(
    _.debounce(async (username) => {
      if (isUpdate) return;
      if (!username) {
        setUsernameError('');
        setIsUsernameValid(false);
        return;
      }
      setIsUsernameValid(false);
      try {
        const response = await axios.get(
          `${API_ENDPOINTS.checkUser(username)}`,
          {
            headers: {},
          }
        );

        const respData = response?.data;
        const msg = respData?.message || '';
        const isTaken = respData?.result?.available === false || isUserExistsError(msg);

        if (isTaken) {
          setDialogConfig((prev) => ({
            ...prev,
            open: true,
            type: 'userExists',
            title: msg?.replace(/[._]+$/, '').replace(/_/g, ' ') || 'User already exists',
            message:
              'This email/mobile number is already registered with an existing account. Please log in to continue.',
            buttonText: 'OK',
            route: null,
            showCloseIcon: true,
          }));
          setErrorButton(true);
          setIsUsernameValid(false);
        } else {
          setErrorMessage('');
          setErrorButton(false);
          setShowError(false);

          setIsUsernameValid(true);
        }
      } catch (error) {
        setUsernameError('Error checking username availability');
        setIsUsernameValid(false);
      }
    }, 500),
    []
  );

  const handleChange = useCallback(
    async ({ formData, errors }: { formData: any; errors: any }) => {
      setIsTouched(true);
      const newErrors: Record<string, string[]> = {};
      Object.keys(formSchema?.properties || {}).forEach((fieldName) => {
        const fieldErrors = validateFieldDynamically(
          fieldName,
          formData[fieldName]
        );
        if (fieldErrors.length > 0) {
          newErrors[fieldName] = fieldErrors;
        }
      });

      setFormErrors(newErrors);

      const prevRole = prevFormData.current?.Role;
      const currentRole = formData?.Role;
      const prevUdise =
        prevFormData.current?.udise || prevFormData.current?.Udise;
      const currentUdise = formData?.Udise;
      const hasUdiseField = Boolean(
        formSchema?.properties?.Udise || formSchema?.properties?.udise
      );
      let newFormData = { ...formData };
      if (isUpdate) {
        const changed = new Set([...new Set([...Object.keys(newFormData), ...Object.keys(profileDataRef.current)])].filter((key) =>
          JSON.stringify(newFormData[key] ?? null) !== JSON.stringify(profileDataRef.current[key] ?? null)
        ));
        let added = true;
        while (added) {
          added = false;
          dropdownFields.forEach((field) => {
            if (field.dependsOn && changed.has(field.dependsOn) && !changed.has(field.name)) {
              newFormData[field.name] = undefined;
              changed.add(field.name);
              added = true;
            }
          });
        }
        profileDataRef.current = newFormData;
      }
      if (hasUdiseField && currentUdise === undefined) {
        formData.Udise = '';
        formData.udise = '';
        formData.State = { _id: '', name: '', externalId: '' };
        formData.District = { _id: '', name: '', externalId: '' };
        formData.Block = { _id: '', name: '', externalId: '' };
        formData.Cluster = { _id: '', name: '', externalId: '' };
        formData.School = { _id: '', name: '', externalId: '' };
        newFormData = {
          ...newFormData,
          Udise: '',
          udise: '',
          State: '',
          District: '',
          Block: '',
          Cluster: '',
          School: '',
        };
      }
      if (!isUpdate && currentRole && currentRole !== prevRole) {
        newFormData = {
          ...newFormData,
          'Sub-Role': undefined,
        };
        setSubroles([]);
        setFormUiSchema((prev) => ({
          ...prev,
          'Sub-Role': {
            ...prev['Sub-Role'],
            'ui:widget': 'hidden',
          },
        }));
      }
      // Cross-field validation: first name and username must not be the same
      const currentFirstName = (formData.firstName || '').trim().toLowerCase();
      const currentUsername = (formData.Username || '').trim().toLowerCase();
      if (
        !isUpdate &&
        currentFirstName &&
        currentUsername &&
        currentFirstName === currentUsername
      ) {
        setFirstNameUsernameError(
          'First name and username cannot be the same'
        );
        setDialogConfig((prev) => ({
          ...prev,
          open: true,
          type: 'error',
          title: 'Validation Error',
          message: 'First name and username cannot be the same.',
          buttonText: 'OK',
          route: null,
          showCloseIcon: false,
        }));
      } else {
        setFirstNameUsernameError('');
      }

      const usernameChanged =
        formData.Username !== prevFormData.current?.Username;

      if (usernameChanged) {
        if (isValidMobile(formData.Username)) {
          newFormData = {
            ...newFormData,
            mobile: formData.Username,
          };
          setShowEmailMobileError(
            "Email is optional since you've provided a mobile number"
          );
        } else if (isValidEmail(formData.Username)) {
          newFormData = {
            ...newFormData,
            email: formData.Username,
          };
          setShowEmailMobileError(
            "Mobile is optional since you've provided an email"
          );
        } else if (isValidUsername(formData.Username)) {
          // Username is valid format, no need to auto-fill email/mobile
          setShowEmailMobileError('');
        } else {
          setShowEmailMobileError(
            'Username must be either a valid email or 10-digit mobile number'
          );
        }
      }
      setIsUsernameValid(false);
      if (!isUpdate && formData.Username) {
        checkUsernameAvailability(formData.Username);
      }
      if (newFormData.email && newFormData.mobile) {
        setShowEmailMobileError('');
      } else if (newFormData.email) {
        setShowEmailMobileError(
          "Contact number is optional since you've provided an email"
        );
      } else if (newFormData.mobile) {
        setShowEmailMobileError(
          "Email is optional since you've provided a Contact number"
        );
      } else {
        setShowEmailMobileError('');
      }
      setFormData(newFormData);
      prevFormData.current = newFormData;
      if (onChange) {
        onChange({ formData: newFormData, errors: newErrors });
      }
    },
    [onChange, checkUsernameAvailability, formSchema, isUpdate, dropdownFields]
  );

  const handleSubmit = ({ formData }: { formData: any }) => {
    function filterFormData(skipHideObject, formData) {
      const updatedFormData = { ...formData };

      Object.keys(skipHideObject).forEach((key) => {
        if (formData[key] && skipHideObject[key][formData[key]]) {
          skipHideObject[key][formData[key]].forEach((fieldToRemove) => {
            delete updatedFormData[fieldToRemove];
          });
        }
      });

      return updatedFormData;
    }
    const filteredData = filterFormData(hideAndSkipFields, formData);
    const cleanedData = Object.fromEntries(
      Object.entries(filteredData).filter(
        ([_, value]) => !Array.isArray(value) || value.length > 0
      )
    );
    function transformFormData(
      formData: Record<string, any>,
      schema: any,
      extraFields: Record<string, any> = {} // Optional root-level custom fields
    ) {
      const transformedData: Record<string, any> = {
        ...extraFields, // Add optional root-level custom fields dynamically
        customFields: [],
      };

      for (const key in formData) {
        if (schema.properties[key]) {
          const fieldSchema = schema.properties[key];

          if (fieldSchema.coreField === 0 && fieldSchema.fieldId) {
            // Use fieldId for custom fields
            transformedData.customFields.push({
              fieldId: fieldSchema.fieldId,
              value: formData[key] || '',
            });
          } else {
            // Use the field name for core fields
            transformedData[key] = formData[key] || '';
          }
        }
      }

      return transformedData;
    }
    const transformedFormData = transformFormData(
      cleanedData,
      schema,
      extraFields
    );
    if (transformedFormData?.name) {
      transformedFormData.name = transformedFormData.name.toLowerCase();
    }

    if (!isCallSubmitInHandle) {
      const finalCleanedData = extractReferenceValues(cleanedData);
      const finalTransformedFormData = extractReferenceValues(transformedFormData);
      FormSubmitFunction(finalCleanedData, finalTransformedFormData);
    }
    setSubmitted(true);
    setTimeout(() => {
      const errorField = document.querySelector('.field-error');
      if (errorField) {
        errorField.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
  };
  const customValidate = (formData, errors) => {
    Object.keys(formSchema.properties).forEach((key) => {
      const field = formSchema.properties[key];
      const value = formData[key];
      if (!errors[key]) {
        errors[key] = {};
      }
      if (!value || value === '' || value === null || value === undefined) {
        if (errors[key]?.__errors) {
          errors[key].__errors = [];
        }
        delete errors[key];
      } else if (field.pattern) {
        const testVal = isReferenceObject(value)
          ? extractReferenceId(value)
          : value;
        if (typeof testVal === 'string') {
          const patternRegex = new RegExp(field.pattern);
          if (!patternRegex.test(testVal)) {
            const errorMessage =
              field.policyMsg ||
              patternErrorMessages?.[field.pattern] ||
              t('patternInvalidFormat', { field: field.title || key });
            if (!errors[key].__errors) {
              errors[key].__errors = [];
            }
            errors[key].__errors = [errorMessage];
          } else {
            if (errors[key]?.__errors) {
              errors[key].__errors = [];
            }
            delete errors[key];
          }
        }
      }
    });

    return errors;
  };

  const transformErrors = (errors) => {
    if (!submitted && !isTouched) {
      return [];
    }

    return (errors || []).map((error) => {
      if (error.name !== 'pattern') return error;

      const propertyName = error.property?.replace(/^\./, '') || '';
      const field = formSchema?.properties?.[propertyName];
      const message = getPatternErrorMessage(
        field?.pattern || error.params?.pattern || '',
        field?.title || propertyName,
        field?.policyMsg
      );

      // Keep the validation error so invalid values still block submission;
      // replace only the technical regex text shown to the user.
      return { ...error, message, stack: message };
    }).filter((error) => {
      // Do not show every missing required-field error while the user is
      // editing. Pattern and other field errors remain visible immediately.
      if (!submitted && error.name === 'required') {
        return false;
      }
      const propertyName = error.property
        ? error.property.replace(/^\./, '')
        : '';
      const val = formData?.[propertyName];
      if (
        val !== undefined &&
        (isReferenceObject(val) ||
          (Array.isArray(val) && val.some(isReferenceObject)))
      ) {
        if (error.name === 'type' || error.name === 'enum') {
          return false;
        }
      }
      return true;
    });
  };

  useEffect(() => {
    if (!formData.Role) {
      setSubroles([]);
      setFormData((prev) => ({ ...prev, 'Sub-Role': [] }));
    }
  }, [formData.Role]);

  const handleFetchData = React.useCallback((response: any) => {
    setFormData((prev) => ({
      ...prev,
      State: response.state ?? { _id: '', name: '', externalId: '' },
      District: response.district ?? { _id: '', name: '', externalId: '' },
      Block: response.block ?? { _id: '', name: '', externalId: '' },
      Cluster: response.cluster ?? { _id: '', name: '', externalId: '' },
      School: response.school ?? { _id: '', name: '', externalId: '' }, // Note the capitalization here
      udise: response.udise ?? '',
    }));
  }, []);

  const MemoizedUdiaseWithButton = React.memo(({ onFetchData, ...props }) => (
    <UdiaseWithButton {...props} onFetchData={onFetchData} />
  ));
  const subrolesRef = useRef<any[]>([]);
  useEffect(() => {
    subrolesRef.current = subroles;
  }, [subroles]);

  const widgets = React.useMemo(
    () => ({
      CustomMultiSelectWidget: (props) => (
        <CustomMultiSelectWidget
          {...props}
          options={{
            ...props.options,
            enumOptions: subrolesRef.current,
          }}
        />
      ),
      CustomSingleSelectWidget: (props) => (
        <CustomSingleSelectWidget
          {...props}
          disableRoleBehavior={isUpdate}
          onSubrolesChange={(newSubroles) => {
            setSubroles(newSubroles);
            // Force update the form schema
            setFormUiSchema((prev) => ({
              ...prev,
              'Sub-Role': {
                ...prev['Sub-Role'],
                'ui:options': {
                  ...prev['Sub-Role']?.['ui:options'],
                  enumOptions: newSubroles,
                },
                'ui:widget': newSubroles?.length //
                  ? 'CustomMultiSelectWidget'
                  : 'hidden',
              },
            }));
          }}
        />
      ),
      CustomTextFieldWidget: (props) => (
        <CustomTextFieldWidget
          {...props}
          onErrorChange={(hasError) => {
            handleFieldError(props.id, hasError);
          }}
          onClearError={(fieldName) => {
            setFieldErrors((prev) => ({ ...prev, [fieldName]: false }));
            setFormErrors((prev) => {
              const newErrors = { ...prev };
              delete newErrors[fieldName];
              return newErrors;
            });
          }}
        />
      ),
      CustomCheckboxWidget,
      CustomDateWidget,
      SearchTextFieldWidget,
      CustomRadioWidget,
      UdiaseWithButton: (props) => (
        <MemoizedUdiaseWithButton {...props} onFetchData={handleFetchData} />
      ),
      CustomEmailWidget,
    }),
    [handleFetchData, isRateLimited, rateLimitExpiry, countdownUpdate, isUpdate]
  );

  const validateForm = () => {
    const isValid = !!(formData.email || formData.mobile);
    setShowEmailMobileError(!isValid);
    return isValid;
  };

  const handleUpdateProfile = async () => {
    const token = localStorage.getItem('accToken') || '';
    if (!token) {
      setShowError(true);
      setAlertSeverity('error');
      setErrorMessage('Authentication token missing. Please log in again.');
      return;
    }

    try {
      const getSubRoleExternalIds = () => {
        if (!formData['Sub-Role'] || formData['Sub-Role'].length === 0) return [];
        const subRoleOptions =
          uiSchema?.['Sub-Role']?.['ui:options']?.enumOptions ?? [];
        return formData['Sub-Role'].map((selectedItem: any) => {
          const selectedId = isReferenceObject(selectedItem)
            ? extractReferenceId(selectedItem)
            : selectedItem;
          const foundOption = subRoleOptions.find(
            (option: any) => option.value === selectedId
          );
          return foundOption?._originalData?._id ?? selectedId;
        });
      };

      const fullName = `${formData.firstName || ''}${
        formData.lastName ? ` ${formData.lastName}` : ''
      }`.trim() || formData.name;

      const updatePayload: any = {};
      if (fullName) updatePayload.name = fullName;
      const hasExistingEmail = Boolean(
        (prefilledFormData?.email || prefilledFormData?.Email || '').trim()
      );
      const hasExistingPhone = Boolean(
        (
          prefilledFormData?.mobile ||
          prefilledFormData?.Mobile ||
          prefilledFormData?.phone ||
          prefilledFormData?.Phone ||
          ''
        ).trim()
      );

      // If user has email, do NOT send it for update API
      if (!hasExistingEmail && formData.email) {
        updatePayload.email = formData.email;
      }

      // If user has phone number, do NOT send it for update API
      if (!hasExistingPhone) {
        if (formData.mobile) {
          updatePayload.phone = formData.mobile;
          updatePayload.phone_code = '+91';
        } else if (formData.phone) {
          updatePayload.phone = formData.phone;
          updatePayload.phone_code = '+91';
        }
      }
      // Copy nonempty form values using their form schema names.
      Object.keys(formData).forEach((key) => {
        const val = formData[key];
        if (val !== undefined && val !== null && val !== '') {
          updatePayload[key] = val;
        }
      });

      if (!dropdownFields.length) {
        const role = localStorage.getItem('role') || formData.Role;
        if (role) updatePayload.professional_role = role;
        const subRoles = getSubRoleExternalIds();
        if (subRoles && subRoles.length > 0) updatePayload.professional_subroles = subRoles;
      }

      const cleanedUpdatePayload = extractReferenceValues(updatePayload);

      const response = await fetch(API_ENDPOINTS.userProfileUpdate, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-auth-token': token,
        },
        body: JSON.stringify(cleanedUpdatePayload),
      });

      if (handleUnauthorizedError(undefined, response)) return;

      const data = await response.json();
      if (handleUnauthorizedError(data)) return;
      if (response.ok && (data.responseCode === 'OK' || data.result)) {
        setShowProfileUpdateSuccess(true);
        const redirectUrl = localStorage.getItem('redirectUrl');
        setTimeout(async () => {
          if (redirectUrl) {
            await performRedirect(token, router);
          } else {
            window.history.back();
          }
        }, 1500);
      } else {
        setShowError(true);
        setAlertSeverity('error');
        setErrorMessage(
          data?.message || t('profileUpdateFailed')
        );
      }
    } catch (err: any) {
      setShowError(true);
      setAlertSeverity('error');
      setErrorMessage(
        err?.message || t('profileUpdateUnexpectedError')
      );
    }
  };

  const handleSendOtp = async (isResend = false) => {
    if (!checkOtpAttempts()) {
      return;
    }
    setErrorButton(false);
    const customFields = Object.entries(fieldIdMapping).flatMap(
      ([name, fieldId]) => {
        let fieldValue = formData[name] ?? '';
        if (name === 'subRoles') {
          if (
            !fieldValue ||
            (Array.isArray(fieldValue) && fieldValue.length === 0)
          ) {
            return [];
          }
          fieldValue = Array.isArray(fieldValue) ? fieldValue : [fieldValue];
          return [{ fieldId, value: fieldValue }];
        }

        if (name === 'roles') {
          fieldValue = Array.isArray(fieldValue) ? fieldValue : [fieldValue];
          return [{ fieldId, value: fieldValue }];
        }
        if (typeof fieldValue === 'object' && fieldValue !== null) {
          return [
            {
              fieldId,
              value: JSON.stringify({
                id: fieldValue._id ?? fieldValue.id ?? '',
                name: fieldValue.name ?? '',
              }),
            },
          ];
        }
        return [{ fieldId, value: fieldValue }];
      }
    );

    const registrationCode = getRegistrationCode(formData);

    let otpPayload;
    const hasMobile = !!formData.mobile?.trim();
    const isValidMobile = /^[6-9]\d{9}$/.test(formData.mobile?.trim() ?? '');

    otpPayload = {
      name: `${formData.firstName}${
        formData.lastName ? ` ${formData.lastName}` : ''
      }`,
      email: formData.email,
      ...(hasMobile && { phone: formData.mobile.trim() }),
      ...(hasMobile && { phone_code: '+91' }),
      password: formData.password,
      registration_code: registrationCode,
    };

    try {
      const registrationResponse = await sendOtp(otpPayload);
      setOtpAttempts((prev) => prev + 1);
      setLastOtpAttemptTime(Date.now());

      if (registrationResponse?.responseCode === 'OK') {
        setRequestData({
          usercreate: {
            request: {
              userName: formData.Username,
            },
          },
        });
        if (!isResend) setIsOpenOTP(true);
      } else {
        if (registrationResponse?.message === 'INVALID_ORG_registration_code') {
          setShowError(true);
          setErrorButton(true);
          setIsErrorButtonFromRateLimit(false);
          setAlertSeverity('error');
          setErrorMessage('Invalid Organisation');
          setTimeout(() => {
            setShowError(false);
          }, 8000);
        } else if (
          registrationResponse?.message ===
          'Too many requests. Please try again later.'
        ) {
          const now = Date.now();
          setTooManyRequests(true);
          setIsRateLimited(true);
          setRateLimitExpiry(now + 2 * 60 * 1000);
          setCurrentTime(now);
          setShowError(true);
          setErrorButton(true);
          setIsErrorButtonFromRateLimit(true);
          setAlertSeverity('error');
          setErrorMessage(registrationResponse.message);
          setTimeout(() => {
            setShowError(false);
          }, 8000);
          return;
        } else if (isUserExistsError(registrationResponse?.message) || registrationResponse?.result?.available === false) {
          setDialogConfig((prev) => ({
            ...prev,
            open: true,
            type: 'userExists',
            title: registrationResponse?.message?.replace(/[._]+$/, '').replace(/_/g, ' ') || 'User already exists',
            message:
              'This email/mobile number is already registered with an existing account. Please log in to continue.',
            buttonText: 'Go to Login',
            route: '/',
            showCloseIcon: true,
          }));
        } else {
          setShowError(true);
          setErrorButton(true);
          setIsErrorButtonFromRateLimit(false);
          setAlertSeverity('error');
          setErrorMessage(registrationResponse?.message || 'Verification failed');
          setTimeout(() => {
            setShowError(false);
          }, 8000);
        }
      }
    } catch (error) {
      setOtpAttempts((prev) => prev + 1);
      setLastOtpAttemptTime(Date.now());
      // ... existing error handling ...
    }
  };

  const handleRegister = async (otp) => {
    if (!formData.email && !formData.mobile) {
      setShowEmailMobileError(
        'Please provide either an email or a mobile number.'
      );
      return;
    }
    setIsOpenOTP(false);

    const getSubRoleExternalIds = () => {
      if (!formData['Sub-Role'] || formData['Sub-Role'].length === 0) return [];

      // Find matching subroles in your uiSchema options
      const subRoleOptions =
        uiSchema['Sub-Role']?.['ui:options']?.enumOptions ?? [];

      return formData['Sub-Role'].map((selectedItem) => {
        const selectedId = isReferenceObject(selectedItem)
          ? extractReferenceId(selectedItem)
          : selectedItem;
        const foundOption = subRoleOptions.find(
          (option) => option.value === selectedId
        );
        return foundOption?._originalData?._id ?? selectedId;
      });
    };

    const isMobile = /^[6-9]\d{9}$/.test(formData.mobile);
    const registrationCode = getRegistrationCode(formData);

    // Include nonempty dynamic fields; explicitly mapped API fields take precedence.
    const populatedFormData = Object.fromEntries(
      Object.entries(formData).filter(
        ([, value]) => value !== undefined && value !== null && value !== ''
      )
    );
    const payload = {
      ...populatedFormData,
      name:
        formData.firstName + (formData.lastName ? ` ${formData.lastName}` : ''),
      username: formData.Username,
      password: formData.password,
      email: formData.email,
      ...(isMobile && { phone: formData.mobile }),
      ...(isMobile && { phone_code: '+91' }),
      state:
        extractReferenceSubmissionValue(formData.State ?? formData.state) ?? '',
      district:
        extractReferenceSubmissionValue(
          formData.District ?? formData.district
        ) ?? '',
      block:
        extractReferenceSubmissionValue(formData.Block ?? formData.block) ?? '',
      cluster:
        extractReferenceSubmissionValue(
          formData.Cluster ?? formData.cluster
        ) ?? '',
      school:
        extractReferenceSubmissionValue(formData.School ?? formData.school) ??
        '',
      registration_code: registrationCode ?? '',
      professional_role: localStorage.getItem('role'),
      professional_subroles: getSubRoleExternalIds(),
      otp: Number(otp),
    };

    const cleanedPayload = extractReferenceValues(payload);

    setRegisterData(cleanedPayload);

    const registrationResponse = await registerUserService(cleanedPayload);
    if (registrationResponse?.responseCode === 'OK') {
      setIsOpenOTP(false);
      setRequestData({
        usercreate: {
          request: {
            userName: registrationResponse?.result?.user?.username,
          },
        },
      });
      setErrorMessage(registrationResponse.message);
      setAlertSeverity('success');
      const accessToken = registrationResponse?.result?.access_token;
      setAccessTokenCookie(accessToken);
      document.cookie = `accToken=${accessToken}; path=/; max-age=86400; secure; SameSite=Lax`;
      const refreshToken = registrationResponse?.result?.refresh_token;
      const isRedirectActive = !!localStorage.getItem('redirectUrl');
      if (!isRedirectActive) {
      localStorage.setItem('accToken', accessToken);
      localStorage.setItem('refToken', refreshToken);
      localStorage.setItem(
        'firstName',
        registrationResponse?.result?.user?.name
      );
      localStorage.setItem('userId', registrationResponse?.result?.user?.id);
      localStorage.setItem(
        'name',
        registrationResponse?.result?.user?.username
      );
      localStorage.setItem('userStatus', registrationResponse?.result?.status);
      }
      document.cookie = `userId=${registrationResponse?.result?.user?.id}; path=/; max-age=86400; secure; SameSite=Lax`;
      document.cookie = `userStatus=${registrationResponse?.result?.status}; path=/; max-age=86400; secure; SameSite=Lax`;
      const organizations =
        registrationResponse?.result?.user?.organizations ?? [];
      const orgId = organizations[0]?.id;
      if (orgId && !isRedirectActive) {
        localStorage.setItem(
          'headers',
          JSON.stringify({ 'org-id': orgId.toString() })
        );
      }
      setDialogConfig((prev) => ({
        ...prev,
        open: true,
        type: 'success',
        title: 'Registration Successful',
        buttonText: 'Go to Home',
        route: '/home',
        showCloseIcon: false,
        accessToken,
      }));
    } else {
      setShowError(true);
      setAlertSeverity('error');
      setErrorButton(true);
      setErrorMessage(registrationResponse.data.message);
      setTimeout(() => {
        setShowError(false);
      }, 8000);
    }
  };

  const handleDialogClose = () => {
    setDialogConfig((prev) => ({ ...prev, open: false }));
  };

  const handleDialogAction = async () => {
    setDialogConfig((prev) => ({ ...prev, open: false }));

    if (dialogConfig.route) {
      const accessToken = dialogConfig.accessToken || localStorage.getItem('accToken');
      if (accessToken) {
        performRedirect(accessToken, router, dialogConfig.route);
      } else {
        router.replace(dialogConfig.route);
      }
      return;
    }

    if (dialogConfig.type !== 'success') {
      return;
    }
    try {
      const response = await signin({
        username: formData.Username,
        password: formData.password,
      });

      if (response?.result?.access_token) {
        const isRedirectActive = !!localStorage.getItem('redirectUrl');
        if (!isRedirectActive) {
        localStorage.setItem('accToken', response?.result?.access_token);
        localStorage.setItem('refToken', response?.result?.refresh_token);
        }
        const tenantResponse = await authenticateLoginUser({
          token: response?.result?.access_token,
        });
        if (!isRedirectActive) {
          localStorage.setItem('firstName', tenantResponse?.result?.firstName);
        }

        if (tenantResponse?.result?.status === 'archived') {
          setShowError(true);
          setErrorButton(true);
          setErrorMessage('The user is decativated please contact admin');
          setTimeout(() => {
            setShowError(false);
          }, 8000);
          return;
        } else {
          if (tenantResponse?.result?.tenantData?.[0]?.tenantId) {
            if (!isRedirectActive) {
            localStorage.setItem('userId', tenantResponse?.result?.userId);
            localStorage.setItem(
              'firstName',
              tenantResponse?.result?.firstName
            );
            localStorage.setItem('name', tenantResponse?.result?.username);
            }
            const tenantIdToCompare =
              tenantResponse?.result?.tenantData?.[0]?.tenantId;
            if (tenantIdToCompare && !isRedirectActive) {
              localStorage.setItem(
                'headers',
                JSON.stringify({
                  'org-id': tenantIdToCompare,
                })
              );
            }

            const tenantData = await fetchTenantData({
              token: response?.result?.access_token,
            });
            if (tenantIdToCompare) {
              const matchedTenant = tenantData?.result?.find(
                (tenant) => tenant.tenantId === tenantIdToCompare
              );
              if (!isRedirectActive) {
              localStorage.setItem('channelId', matchedTenant?.channelId);
              localStorage.setItem(
                'frameworkname',
                matchedTenant?.contentFramework
              );
              }
              if (tenantIdToCompare === getOrgId()) {
                performRedirect(response?.result?.access_token || '', router, '/home');
              } else {
                setShowError(true);
                setErrorButton(true);
                setErrorMessage(
                  'The user does not belong to the same organization.'
                );
                setTimeout(() => {
                  setShowError(false);
                }, 8000);
              }
            }
          }
        }
      } else {
        setShowError(true);
        setErrorButton(true);
        setErrorMessage('Login failed. Invalid Username or Password.');
        setTimeout(() => {
          setShowError(false);
        }, 8000);
      }
    } catch (error) {
      setShowError(true);
      setErrorButton(true);
      setErrorMessage(error?.message ?? 'Login failed. Please try again.');
      setTimeout(() => {
        setShowError(false);
      }, 8000);
    }
  };

  return (
    <>
      {errorMessage && showError && (
        <Box sx={{ my: 2 }}>
          <Alert severity={alertSeverity} onClose={() => setShowError(false)}>
            {errorMessage}
          </Alert>
        </Box>
      )}
      <Snackbar
        open={showProfileUpdateSuccess}
        autoHideDuration={1500}
        onClose={() => setShowProfileUpdateSuccess(false)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          severity="success"
          variant="filled"
          onClose={() => setShowProfileUpdateSuccess(false)}
        >
          {t('profileUpdatedSuccessfully')}
        </Alert>
      </Snackbar>
      {!isCallSubmitInHandle ? (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: '100%',
            ...(fixedSubmit && {
              '@media (max-width: 899.95px), (max-height: 700px)': {
              flex: 1,
                minHeight: 0,
                overflow: 'hidden',
              },
            }),
          }}
        >
          <Box sx={{
            width: '100%',
            maxWidth: '560px',
            mx: 'auto',
            ...(fixedSubmit && {
              '@media (max-width: 899.95px), (max-height: 700px)': {
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                overflowX: 'hidden',
                pt: 1,
                pb: 2,
              },
            }),
          }}>
            <Form
              ref={formRef}
              schema={formSchema}
              uiSchema={formUiSchema}
              formData={formData}
              formContext={{ formData }}
              onChange={handleChange}
              onSubmit={({ formData }) => {
                handleSubmit({ formData });
              }}
              validator={validator}
              showErrorList={false}
              liveValidate
              transformErrors={transformErrors}
              widgets={widgets}
              id="dynamic-form-id"
            />
          </Box>
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              width: '100%',
              maxWidth: '560px',
              mx: 'auto',
              marginTop: '26px !important',
              pb: { xs: 1, md: 0 },
              ...(fixedSubmit && {
                '@media (max-width: 899.95px), (max-height: 700px)': {
                  marginTop: '0 !important',
                  flexShrink: 0,
                  pt: 2,
                  pb: 'max(8px, env(safe-area-inset-bottom))',
                },
              }),
            }}
          >
            <Button
              onClick={isUpdate ? handleUpdateProfile : () => handleSendOtp()}
              disabled={
                isRateLimited ||
                errorButton ||
                hasValidationErrors()
              }
              sx={{
                whiteSpace: 'nowrap',
                bgcolor: activePrimary,
                color: '#FFFFFF',
                borderRadius: '10px',
                textTransform: 'none',
                fontWeight: 'bold',
                fontSize: '15px',
                py: 1.3,
                '&:hover': {
                  bgcolor: activePrimary,
                  filter: 'brightness(0.92)',
                },
                '&.Mui-disabled': {
                  bgcolor: `${activePrimary}66`,
                  color: '#FFFFFF',
                },
                width: '100%',
              }}
            >
              {submitButtonText ||
                (isUpdate
                  ? t('update') || 'Update'
                  : t('saveAndContinue') || 'Save & Continue')}
            </Button>
            {isRateLimited && rateLimitExpiry && (
              <Typography
                variant="body2"
                color="error"
                sx={{ mt: 1, textAlign: 'center' }}
              >
                Too many requests. Please wait{' '}
                {(() => {
                  const timeLeft = Math.max(0, rateLimitExpiry - currentTime);
                  const minutes = Math.floor(timeLeft / 60000);
                  const seconds = Math.floor((timeLeft % 60000) / 1000);
                  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
                })()}{' '}
                before trying again.
              </Typography>
            )}
          </Box>
        </Box>
      ) : (
        <Grid container spacing={2}>
          {Object.keys(formSchema.properties).map((key) => (
            <Grid item xs={12} md={4} lg={3} key={key} sx={{ mb: '-40px' }}>
              <Form
                ref={formRef}
                schema={{
                  type: 'object',
                  properties: { [key]: formSchema.properties[key] },
                }}
                uiSchema={{ [key]: formUiSchema[key] }}
                formData={formData}
                fields={fields}
                onChange={(data) => setFormData(data)}
                onSubmit={handleSubmit}
                validator={validator}
                liveValidate //all validate live
                customValidate={customValidate} // Dynamic Validation
                widgets={widgets}
              >
                {!isCallSubmitInHandle ? null : (
                  <button type="submit" style={{ display: 'none' }}>
                    Submit
                  </button>
                )}
              </Form>
            </Grid>
          ))}
        </Grid>
      )}
      <OTPDialog
        open={isOpenOTP}
        data={registerData}
        onClose={() => setIsOpenOTP(false)}
        onSubmit={handleRegister}
        onResendOtp={() => handleSendOtp(true)}
      />
      <DynamicNotificationDialog
        open={dialogConfig.open}
        onClose={handleDialogClose}
        onAction={handleDialogAction}
        title={dialogConfig.title}
        type={dialogConfig.type}
        message={dialogConfig.message}
        userName={requestData?.usercreate?.request?.userName}
        buttonText={dialogConfig.buttonText}
        showCloseIcon={dialogConfig.showCloseIcon}
      />
    </>
  );
};

export default DynamicForm;
