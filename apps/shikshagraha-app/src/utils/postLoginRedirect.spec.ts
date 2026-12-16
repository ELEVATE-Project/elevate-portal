import { waitFor } from '@testing-library/react';
import { performRedirect, resetAuthRedirectFlag } from './Helper';
import { isMandatoryProfileComplete } from '../services/profileCompletionService';
import { getNetworkState, refreshNetworkState } from '../services/networkService';
import {
  getPostLoginStatus,
  setPostLoginStatus,
} from '../services/postLoginStatus';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';

jest.mock('@shared-lib', () => ({ getEnvValue: () => undefined }));
jest.mock('../services/profileCompletionService', () => ({
  isMandatoryProfileComplete: jest.fn(),
}));

describe('post-login redirect', () => {
  const originalFetch = global.fetch;
  let router: AppRouterInstance;
  beforeEach(() => {
    resetAuthRedirectFlag();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
    router = { replace: jest.fn() } as unknown as AppRouterInstance;
    setPostLoginStatus({ loading: false, error: '' });
    jest.mocked(isMandatoryProfileComplete).mockReset().mockResolvedValue(true);
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });
  const enableFlow = () => {
    localStorage.setItem('flow', 'teacher');
    localStorage.setItem('accToken', 'token');
  };

  it('keeps the terms gate before the profile check', async () => {
    enableFlow();
    localStorage.setItem('has_terms_and_conditions', 'true');
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        result: { has_accepted_terms_and_conditions: false },
      }),
    });
    await performRedirect('token', router);
    expect(router.replace).toHaveBeenCalledWith('/terms');
    expect(isMandatoryProfileComplete).not.toHaveBeenCalled();
    expect(getPostLoginStatus().loading).toBe(false);
  });

  it('stops the shared redirect when the Terms profile lookup returns 401', async () => {
    enableFlow();
    localStorage.setItem('has_terms_and_conditions', 'true');
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401 });
    const originalLocation = window.location;
    const replace = jest.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        origin: originalLocation.origin,
        hostname: originalLocation.hostname,
        pathname: '/',
        replace,
      },
    });
    try {
      await expect(performRedirect('token', router)).resolves.toBeUndefined();
      expect(replace).toHaveBeenCalledWith(
        `${originalLocation.origin}?unAuth=true`
      );
      expect(router.replace).not.toHaveBeenCalled();
      expect(isMandatoryProfileComplete).not.toHaveBeenCalled();
      expect(localStorage.length).toBe(1);
      expect(localStorage.getItem('flow')).toBe('teacher');
      expect(localStorage.getItem('accToken')).toBeNull();
      expect(getPostLoginStatus().loading).toBe(false);
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it('does not check profiles without a flow', async () => {
    await performRedirect('token', router);
    expect(router.replace).toHaveBeenCalledWith('/home');
    expect(isMandatoryProfileComplete).not.toHaveBeenCalled();
  });

  it('checks the profile after the existing terms lookup confirms acceptance', async () => {
    enableFlow();
    localStorage.setItem('has_terms_and_conditions', 'true');
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        result: { has_accepted_terms_and_conditions: true },
      }),
    });
    await performRedirect('token', router);
    expect(localStorage.getItem('has_accepted_terms_and_conditions')).toBe(
      'true'
    );
    expect(isMandatoryProfileComplete).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/home');
  });

  it('uses home for a complete profile with no redirectUrl', async () => {
    enableFlow();
    await performRedirect('token', router);
    expect(router.replace).toHaveBeenCalledWith('/home');
    expect(isMandatoryProfileComplete).toHaveBeenCalledTimes(1);
    expect(getPostLoginStatus().loading).toBe(false);
  });

  it.each([true, false])(
    'preserves the existing redirect handoff (flow=%s)',
    async (flow) => {
      if (flow) enableFlow();
      localStorage.setItem(
        'redirectUrl',
        'https://mfe.example/welcome?tab=overview'
      );
      localStorage.setItem('preferred_language', 'hi');
      const originalLocation = window.location;
      const replace = jest.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: {
          pathname: '/',
          protocol: 'http:',
          hostname: 'localhost',
          replace,
        },
      });
      try {
        await performRedirect('token', router, '/home', 'refresh');
        const destination = new URL(replace.mock.calls[0][0]);
        expect(destination.origin + destination.pathname).toBe(
          'https://mfe.example/welcome'
        );
        expect(destination.searchParams.get('tab')).toBe('overview');
        expect(destination.searchParams.get('accToken')).toBe('token');
        expect(destination.searchParams.get('refToken')).toBe('refresh');
        expect(destination.searchParams.get('preferred_language')).toBe('hi');
        expect(destination.searchParams.get('flow')).toBe(
          flow ? 'teacher' : null
        );
        expect(isMandatoryProfileComplete).toHaveBeenCalledTimes(flow ? 1 : 0);
      } finally {
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: originalLocation,
        });
      }
    }
  );

  it('routes incomplete profiles to Account and preserves the destination and session', async () => {
    enableFlow();
    localStorage.setItem('redirectUrl', 'https://mfe.example/welcome');
    localStorage.setItem('has_terms_and_conditions', 'true');
    localStorage.setItem('has_accepted_terms_and_conditions', 'true');
    jest.mocked(isMandatoryProfileComplete).mockResolvedValue(false);
    await performRedirect('token', router, '/home', 'refresh');
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/account');
    expect(localStorage.getItem('redirectUrl')).toBe(
      'https://mfe.example/welcome'
    );
    expect(localStorage.getItem('accToken')).toBe('token');
    expect(localStorage.getItem('refToken')).toBe('refresh');
    expect(getPostLoginStatus().loading).toBe(false);
  });

  it('shows an error and sends failed checks to Account', async () => {
    enableFlow();
    jest
      .mocked(isMandatoryProfileComplete)
      .mockRejectedValue(new Error('Offline'));
    const log = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    try {
      await performRedirect('token', router);
      expect(getPostLoginStatus().error).toContain('profileCheckFailed');
      expect(getPostLoginStatus().loading).toBe(false);
      expect(router.replace).toHaveBeenCalledWith('/account');
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it('recovers a failed profile check even when connectivity drops before it finishes', async () => {
    enableFlow();
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    let online = true;
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
    let fail!: (error: Error) => void;
    jest.mocked(isMandatoryProfileComplete).mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }));
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const pending = performRedirect('token', router);
      await waitFor(() => expect(isMandatoryProfileComplete).toHaveBeenCalled());
      online = false;
      fail(new Error('Could not read the profile form'));
      await pending;
      expect(getPostLoginStatus()).toMatchObject({ loading: false, error: 'profileCheckFailed' });
      expect(router.replace).toHaveBeenCalledWith('/account');
      expect(getNetworkState().notice).toBe('offline');
    } finally {
      log.mockRestore();
      online = true;
      refreshNetworkState();
      if (descriptor) Object.defineProperty(navigator, 'onLine', descriptor);
      else delete (navigator as unknown as Record<string, unknown>).onLine;
    }
  });

  it('shares in-flight checks and keeps the loader visible until they finish', async () => {
    enableFlow();
    let finish!: (value: boolean) => void;
    jest.mocked(isMandatoryProfileComplete).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const first = performRedirect('token', router);
    const second = performRedirect('token', router);
    expect(first).toBe(second);
    expect(getPostLoginStatus().loading).toBe(true);
    await waitFor(() =>
      expect(isMandatoryProfileComplete).toHaveBeenCalledTimes(1)
    );
    expect(router.replace).not.toHaveBeenCalled();
    finish(false);
    await Promise.all([first, second]);
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(getPostLoginStatus().loading).toBe(false);
  });

  it.each(['back', 'logout'])(
    'does not navigate with stale results after %s',
    async (action) => {
      enableFlow();
      let finish!: (value: boolean) => void;
      jest.mocked(isMandatoryProfileComplete).mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      const pending = performRedirect('token', router);
      await waitFor(() =>
        expect(isMandatoryProfileComplete).toHaveBeenCalledTimes(1)
      );
      if (action === 'back')
        window.history.replaceState(null, '', '/previous-page');
      else localStorage.removeItem('accToken');
      finish(false);
      await pending;
      expect(router.replace).not.toHaveBeenCalled();
      expect(getPostLoginStatus().loading).toBe(false);
    }
  );
});
