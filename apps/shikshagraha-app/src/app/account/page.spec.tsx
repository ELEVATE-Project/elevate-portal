import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import AccountPage from './page';
import { fetchBranding } from '../../services/LoginService';
import { readAccountForm } from '../../services/accountService';
import { generateRJSFSchema } from '../../utils/generateSchemaFromAPI';

const mockSearchParams = new URLSearchParams();
const mockI18n = { language: 'en', changeLanguage: jest.fn() };
jest.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: mockI18n }),
}));
jest.mock('@shared-lib', () => ({ getEnvValue: () => undefined }));
jest.mock('../../Components/DynamicForm', () => ({
  __esModule: true,
  default: () => <div>Account form</div>,
}));
jest.mock('../../utils/Helper', () => ({ handleUnauthorizedError: jest.fn() }));
jest.mock('../../services/LoginService', () => ({ fetchBranding: jest.fn() }));
jest.mock('../../utils/generateSchemaFromAPI', () => ({
  generateRJSFSchema: jest.fn(),
}));
jest.mock('../../services/accountService', () => ({
  ...jest.requireActual('../../services/accountService'),
  readAccountForm: jest.fn(),
}));

const formResponse = (fields: unknown[]) => ({
  result: { data: { fields: { result: fields } } },
});
const missingMessage =
  'The form is not configured for the requested flow. Please contact the administrator.';
const requestMessage = 'An error occurred. Please try again.';

describe('Account schema errors', () => {
  let log: jest.SpyInstance;
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('flow', 'teacher');
    jest
      .mocked(fetchBranding)
      .mockResolvedValue({ result: { code: 'tenant', id: 'tenant-id' } });
    jest.mocked(readAccountForm).mockReset();
    jest
      .mocked(generateRJSFSchema)
      .mockReturnValue({
        schema: { properties: {} },
        uiSchema: {},
        fieldNameToFieldIdMapping: {},
      });
    log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    log.mockRestore();
  });

  it('shows configuration missing for a successful empty fields response', async () => {
    jest.mocked(readAccountForm).mockResolvedValue(formResponse([]));
    render(<AccountPage />);
    expect((await screen.findByRole('alert')).textContent).toBe(missingMessage);
    expect(readAccountForm).toHaveBeenCalledWith({ throwOnError: true });
    expect(screen.queryByText('Account form')).toBeNull();
  });

  it('shows configuration missing for a form request returning 404', async () => {
    jest
      .mocked(readAccountForm)
      .mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
    render(<AccountPage />);
    expect((await screen.findByRole('alert')).textContent).toBe(missingMessage);
  });

  it.each([
    new Error('Network error'),
    { isAxiosError: true, response: { status: 500 } },
    { isAxiosError: true, response: { status: 403 } },
  ])('shows a generic message for a request failure', async (error) => {
    jest.mocked(readAccountForm).mockRejectedValue(error);
    render(<AccountPage />);
    expect((await screen.findByRole('alert')).textContent).toBe(requestMessage);
  });

  it.each([
    undefined,
    {},
    { result: {} },
    { ...formResponse([]), responseCode: 'SERVER_ERROR' },
  ])(
    'does not treat a malformed or failed response as missing configuration',
    async (response) => {
      jest.mocked(readAccountForm).mockResolvedValue(response);
      render(<AccountPage />);
      expect((await screen.findByRole('alert')).textContent).toBe(
        requestMessage
      );
    }
  );

  it('keeps rendering a valid schema without an error alert', async () => {
    jest
      .mocked(readAccountForm)
      .mockResolvedValue(formResponse([{ name: 'age', isRequired: true }]));
    render(<AccountPage />);
    expect(await screen.findByText('Account form')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
