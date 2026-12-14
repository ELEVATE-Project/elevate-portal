import React from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import TermsPage from './page';
import { fetchTermsAndConditions } from '../../services/LoginService';
import {
  checkUserAcceptedTerms,
  updateUserAcceptedTerms,
  resetAuthRedirectFlag,
} from '../../utils/Helper';
import { isMandatoryProfileComplete } from '../../services/profileCompletionService';
import {
  getPostLoginStatus,
  setPostLoginStatus,
} from '../../services/postLoginStatus';

const mockRouter = { replace: jest.fn() };
const mockSearchParams = new URLSearchParams();
const mockI18n = { language: 'en', changeLanguage: jest.fn() };
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => mockSearchParams,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: mockI18n }),
}));
jest.mock('@shared-lib', () => ({ getEnvValue: () => undefined }));
jest.mock('../../services/LoginService', () => ({
  fetchTermsAndConditions: jest.fn(),
}));
jest.mock('../../services/profileCompletionService', () => ({
  isMandatoryProfileComplete: jest.fn(),
}));
jest.mock('../../utils/Helper', () => ({
  ...jest.requireActual('../../utils/Helper'),
  checkUserAcceptedTerms: jest.fn(),
  updateUserAcceptedTerms: jest.fn(),
}));

describe('Terms profile completion routing', () => {
  const originalLocation = window.location;
  const originalFetch = global.fetch;
  const externalReplace = jest.fn();
  beforeEach(() => {
    resetAuthRedirectFlag();
    localStorage.clear();
    localStorage.setItem('accToken', 'token');
    localStorage.setItem('has_terms_and_conditions', 'true');
    window.history.replaceState(null, '', '/terms');
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        origin: originalLocation.origin,
        pathname: '/terms',
        protocol: 'http:',
        hostname: 'localhost',
        replace: externalReplace,
      },
    });
    mockRouter.replace.mockClear();
    externalReplace.mockClear();
    jest.mocked(checkUserAcceptedTerms).mockReset().mockResolvedValue(false);
    jest.mocked(updateUserAcceptedTerms).mockReset().mockResolvedValue(true);
    jest.mocked(isMandatoryProfileComplete).mockReset().mockResolvedValue(true);
    jest
      .mocked(fetchTermsAndConditions)
      .mockReset()
      .mockResolvedValue({
        result: {
          data: {
            fields: {
              title: 'Terms',
              content: 'Please accept these terms.',
              cta: [{ label: 'Agree', value: true, route: '/account' }],
            },
          },
        },
      });
    setPostLoginStatus({ loading: false, error: '' });
  });
  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  const agree = async () => {
    render(<TermsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Agree' }));
  };

  it('skips the configured Account CTA when the flow profile is complete', async () => {
    localStorage.setItem('flow', 'teacher');
    localStorage.setItem('redirectUrl', 'https://mfe.example/welcome');
    await agree();
    await waitFor(() => expect(externalReplace).toHaveBeenCalledTimes(1));
    expect(new URL(externalReplace.mock.calls[0][0]).pathname).toBe('/welcome');
    expect(isMandatoryProfileComplete).toHaveBeenCalledTimes(1);
    expect(updateUserAcceptedTerms).toHaveBeenCalledWith('token');
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('goes to Account for a missing mandatory value and retains redirectUrl', async () => {
    localStorage.setItem('flow', 'teacher');
    localStorage.setItem('redirectUrl', 'https://mfe.example/welcome');
    jest.mocked(isMandatoryProfileComplete).mockResolvedValue(false);
    await agree();
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith('/account')
    );
    expect(isMandatoryProfileComplete).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('redirectUrl')).toBe(
      'https://mfe.example/welcome'
    );
    expect(externalReplace).not.toHaveBeenCalled();
  });

  it('uses home for a complete flow profile without a redirectUrl', async () => {
    localStorage.setItem('flow', 'teacher');
    await agree();
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith('/home')
    );
    expect(isMandatoryProfileComplete).toHaveBeenCalledTimes(1);
  });

  it('preserves the configured CTA route without a flow', async () => {
    await agree();
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith('/account')
    );
    expect(isMandatoryProfileComplete).not.toHaveBeenCalled();
  });

  it('shows an error and goes to Account if the flow check fails', async () => {
    localStorage.setItem('flow', 'teacher');
    jest
      .mocked(isMandatoryProfileComplete)
      .mockRejectedValue(new Error('Offline'));
    const log = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    try {
      await agree();
      await waitFor(() =>
        expect(mockRouter.replace).toHaveBeenCalledWith('/account')
      );
      expect(getPostLoginStatus().error).toContain('profileCheckFailed');
      expect(getPostLoginStatus().loading).toBe(false);
    } finally {
      log.mockRestore();
    }
  });

  it('stops loading Terms and goes to login when the initial Profile Read returns 401', async () => {
    const actual = jest.requireActual('../../utils/Helper');
    jest
      .mocked(checkUserAcceptedTerms)
      .mockImplementation(actual.checkUserAcceptedTerms);
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401 });
    render(<TermsPage />);
    await waitFor(() =>
      expect(externalReplace).toHaveBeenCalledWith(
        `${originalLocation.origin}?unAuth=true`
      )
    );
    expect(fetchTermsAndConditions).not.toHaveBeenCalled();
    expect(isMandatoryProfileComplete).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('does not save acceptance or redirect to Account after a Terms update 401', async () => {
    const actual = jest.requireActual('../../utils/Helper');
    jest
      .mocked(updateUserAcceptedTerms)
      .mockImplementation(actual.updateUserAcceptedTerms);
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401 });
    localStorage.setItem('flow', 'teacher');
    await agree();
    await waitFor(() =>
      expect(externalReplace).toHaveBeenCalledWith(
        `${originalLocation.origin}?unAuth=true`
      )
    );
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem('flow')).toBe('teacher');
    expect(localStorage.getItem('accToken')).toBeNull();
    expect(isMandatoryProfileComplete).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('does not replace login with Account when the completion check expires the session', async () => {
    const actual = jest.requireActual('../../utils/Helper');
    localStorage.setItem('flow', 'teacher');
    jest.mocked(isMandatoryProfileComplete).mockImplementation(async () => {
      actual.handleUnauthorizedError(undefined, { status: 401 });
      throw new actual.UnauthorizedError();
    });
    await agree();
    await waitFor(() =>
      expect(externalReplace).toHaveBeenCalledWith(
        `${originalLocation.origin}?unAuth=true`
      )
    );
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem('flow')).toBe('teacher');
    expect(localStorage.getItem('accToken')).toBeNull();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(getPostLoginStatus()).toEqual({ loading: false, error: '' });
  });
});
