import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Login from './page';
import { fetchBranding, loginSchemaRead } from '../services/LoginService';

const mockRouter = { push: jest.fn(), replace: jest.fn() };
const mockParams = new URLSearchParams();
const mockI18n = { language: 'hi', changeLanguage: jest.fn() };
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => mockParams,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: mockI18n }),
}));
jest.mock('@shared-lib', () => ({ getEnvValue: () => undefined }));
jest.mock('../services/LoginService', () => ({
  fetchBranding: jest.fn(),
  loginSchemaRead: jest.fn(),
}));
jest.mock('../utils/Helper', () => ({
  getAutoRegister: () => false,
  getAllowedAuthMode: () => ['password'],
  extractAndStoreUrlParams: jest.fn(),
  performRedirect: jest.fn(),
}));
jest.mock('../Components/PostLoginStatus', () => ({
  usePostLoginStatus: () => ({ loading: false }),
}));
jest.mock('../Components/OTPDialog', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../utils/app.constant', () => ({
  ALLOWED_AUTH_MODES: { OTP: 'otp', PASSWORD: 'password' },
  IDENTIFIER_TYPE: {
    USERNAME: 'username',
    IDENTIFIER: 'identifier',
    NAME: 'name',
    EMAIL: 'email',
    PHONE: 'phone',
    CONTACT: 'contact',
  },
}));
// Inspect the schema delivered to the renderer and its validation messages.
jest.mock('@rjsf/mui', () => ({
  __esModule: true,
  default: ({
    schema,
    uiSchema,
    formData,
    onChange,
    transformErrors,
    children,
  }: any) => (
    <div>
      <input
        aria-label={schema.properties.identifier.title}
        placeholder={uiSchema.identifier['ui:placeholder']}
        value={formData.identifier || ''}
        onChange={(event) =>
          onChange({ formData: { identifier: event.target.value } })
        }
      />
      <span>
        {
          transformErrors([{ name: 'pattern', property: '.identifier' }])[0]
            .message
        }
      </span>
      {children}
    </div>
  ),
}));

const field = {
  name: 'identifier',
  type: 'text',
  coreField: 1,
  isRequired: true,
  label: {
    en: 'Email / Phone Number',
    hi: 'ईमेल / फ़ोन नंबर',
    bn: 'ইমেল / ফোন নম্বর',
  },
  placeholder: {
    en: 'Enter email or phone number',
    hi: 'ईमेल या फ़ोन नंबर दर्ज करें',
    bn: 'ইমেল বা ফোন নম্বর লিখুন',
  },
  policyMsg: {
    en: 'Please enter a valid email or phone number',
    hi: 'कृपया एक वैध ईमेल या फ़ोन नंबर दर्ज करें',
    bn: 'অনুগ্রহ করে একটি বৈধ ইমেল বা ফোন নম্বর লিখুন',
  },
  pattern: '^[a-z]+$',
};

describe('Login API field translations', () => {
  beforeEach(() => {
    localStorage.clear();
    mockI18n.language = 'hi';
    jest
      .mocked(fetchBranding)
      .mockResolvedValue({
        result: {
          code: 'tenant',
          configuration: { allowed_auth_mode: ['password'] },
        },
      });
    jest
      .mocked(loginSchemaRead)
      .mockResolvedValue({ result: { data: { fields: [field] } } });
  });
  afterEach(cleanup);

  it('uses the selected language for API labels, placeholders, and pattern errors', async () => {
    render(<Login />);
    const input = await screen.findByRole('textbox', { name: field.label.hi });
    expect(input.getAttribute('placeholder')).toBe(field.placeholder.hi);
    expect(screen.getByText(field.policyMsg.hi)).toBeTruthy();
  });

  it('updates translations when language changes while preserving the entered identifier', async () => {
    const { rerender } = render(<Login />);
    fireEvent.change(
      await screen.findByRole('textbox', { name: field.label.hi }),
      { target: { value: 'user@example.com' } }
    );
    mockI18n.language = 'bn';
    rerender(<Login />);
    const input = await screen.findByRole('textbox', { name: field.label.bn });
    expect(input.getAttribute('placeholder')).toBe(field.placeholder.bn);
    expect((input as HTMLInputElement).value).toBe('user@example.com');
    expect(screen.getByText(field.policyMsg.bn)).toBeTruthy();
  });
});
