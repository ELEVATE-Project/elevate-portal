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
  const externalReplace = jest.fn();
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('accToken', 'token');
    localStorage.setItem('has_terms_and_conditions', 'true');
    window.history.replaceState(null, '', '/terms');
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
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
      expect(getPostLoginStatus().error).toContain(
        'could not check your profile'
      );
      expect(getPostLoginStatus().loading).toBe(false);
    } finally {
      log.mockRestore();
    }
  });
});
