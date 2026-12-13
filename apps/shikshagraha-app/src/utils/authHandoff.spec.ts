import {
  extractAndStoreUrlParams,
  handleUnauthorizedError,
  resetAuthRedirectFlag,
  checkUserAcceptedTerms,
  updateUserAcceptedTerms,
  UnauthorizedError,
} from './Helper';

jest.mock('@shared-lib', () => ({ getEnvValue: () => undefined }));

describe('browser authentication handoff', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/home');
    document.cookie = 'accToken=; max-age=0; path=/';
    resetAuthRedirectFlag();
  });

  it.each(['accToken', 'accessToken', 'token'])(
    'stores a direct %s token and removes credentials from the visible URL',
    (key) => {
      window.history.replaceState(
        null,
        '',
        `/home?${key}=incoming&refToken=refresh&flow=update&tab=overview`
      );
      extractAndStoreUrlParams();
      expect(localStorage.getItem('accToken')).toBe('incoming');
      expect(localStorage.getItem('refToken')).toBe('refresh');
      expect(localStorage.getItem('flow')).toBe('update');
      expect(window.location.search).toBe('?tab=overview');
    }
  );

  it('preserves encoded handoff context before cleaning the URL', () => {
    const redirect =
      'https://mfe.example/account?accToken=nested&refToken=refresh&flow=update&preferred_language=hi';
    window.history.replaceState(
      null,
      '',
      `/account?redirectUrl=${encodeURIComponent(encodeURIComponent(redirect))}`
    );
    extractAndStoreUrlParams();
    expect(localStorage.getItem('accToken')).toBe('nested');
    expect(localStorage.getItem('refToken')).toBe('refresh');
    expect(localStorage.getItem('flow')).toBe('update');
    expect(localStorage.getItem('preferred_language')).toBe('hi');
    expect(localStorage.getItem('redirectUrl')).toBeTruthy();
    expect(window.location.search).toBe('');
  });

  it('keeps an existing browser token without requiring a cookie', () => {
    localStorage.setItem('accToken', 'existing');
    extractAndStoreUrlParams();
    expect(localStorage.getItem('accToken')).toBe('existing');
    expect(document.cookie).not.toContain('accToken=');
  });

  it.each(['redirectUrl', 'redirecturl'])(
    'clears omitted context when a new %s is supplied',
    (key) => {
      for (const name of [
        'flow',
        'accToken',
        'accessToken',
        'token',
        'refToken',
        'refreshToken',
        'preferred_language',
        'preferredLanguage',
      ]) {
        localStorage.setItem(name, 'previous');
      }
      localStorage.setItem('tenantCode', 'tenant');
      localStorage.setItem(
        'redirectUrl',
        'https://old.example/?accToken=old&flow=old&refToken=old&preferred_language=hi'
      );
      document.cookie = 'accToken=previous; path=/';
      window.history.replaceState(
        null,
        '',
        `/account?${key}=${encodeURIComponent('https://new.example/home')}`
      );

      extractAndStoreUrlParams();
      extractAndStoreUrlParams();

      for (const name of [
        'flow',
        'accToken',
        'accessToken',
        'token',
        'refToken',
        'refreshToken',
        'preferred_language',
        'preferredLanguage',
      ]) {
        expect(localStorage.getItem(name)).toBeNull();
      }
      expect(document.cookie).not.toContain('accToken=');
      expect(localStorage.getItem('redirectUrl')).toBe(
        'https://new.example/home'
      );
      expect(localStorage.getItem('tenantCode')).toBe('tenant');
    }
  );

  it('stores new values and clears only omitted context on a fresh handoff', () => {
    localStorage.setItem('accToken', 'previous');
    localStorage.setItem('flow', 'previous');
    localStorage.setItem('refToken', 'previous-refresh');
    localStorage.setItem('preferred_language', 'hi');
    localStorage.setItem('preferredLanguage', 'hi');
    window.history.replaceState(
      null,
      '',
      `/account?redirectUrl=${encodeURIComponent(
        'https://new.example/home'
      )}&accToken=new-token&flow=new-flow`
    );
    extractAndStoreUrlParams();
    extractAndStoreUrlParams();
    expect(localStorage.getItem('accToken')).toBe('new-token');
    expect(localStorage.getItem('flow')).toBe('new-flow');
    expect(document.cookie).toContain('accToken=new-token');
    expect(localStorage.getItem('refToken')).toBeNull();
    expect(localStorage.getItem('preferred_language')).toBeNull();
    expect(localStorage.getItem('preferredLanguage')).toBeNull();
  });

  it('preserves the existing context without a new redirectUrl and does not reparse the stored destination', () => {
    localStorage.setItem(
      'redirectUrl',
      'https://old.example/?accToken=old&flow=old&refToken=old&preferred_language=hi'
    );
    localStorage.setItem('accToken', 'current');
    localStorage.setItem('flow', 'current');
    localStorage.setItem('refToken', 'current-refresh');
    localStorage.setItem('preferred_language', 'en');
    window.history.replaceState(null, '', '/account?flow=new-flow');
    extractAndStoreUrlParams();
    extractAndStoreUrlParams();
    expect(localStorage.getItem('accToken')).toBe('current');
    expect(localStorage.getItem('refToken')).toBe('current-refresh');
    expect(localStorage.getItem('preferred_language')).toBe('en');
    expect(localStorage.getItem('flow')).toBe('new-flow');
  });

  it('keeps directly supplied context when the new redirectUrl contains different nested values', () => {
    const redirect =
      'https://new.example/?accToken=nested&flow=nested&refToken=nested&preferred_language=hi';
    window.history.replaceState(
      null,
      '',
      `/account?redirectUrl=${encodeURIComponent(
        redirect
      )}&accToken=direct&flow=direct&refToken=direct&preferred_language=en`
    );
    extractAndStoreUrlParams();
    extractAndStoreUrlParams();
    expect(localStorage.getItem('accToken')).toBe('direct');
    expect(localStorage.getItem('flow')).toBe('direct');
    expect(localStorage.getItem('refToken')).toBe('direct');
    expect(localStorage.getItem('preferred_language')).toBe('en');
  });

  it('clears an expired session and redirects once when an API returns 401', () => {
    const originalLocation = window.location;
    const replace = jest.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        origin: originalLocation.origin,
        hostname: originalLocation.hostname,
        replace,
      },
    });
    try {
      localStorage.setItem('accToken', 'expired');
      localStorage.setItem('refToken', 'refresh');
      document.cookie = 'accToken=expired; path=/';
      expect(handleUnauthorizedError({ response: { status: 401 } })).toBe(true);
      expect(handleUnauthorizedError(undefined, { status: 401 })).toBe(true);
      expect(localStorage.getItem('accToken')).toBeNull();
      expect(localStorage.getItem('refToken')).toBeNull();
      expect(document.cookie).not.toContain('accToken=');
      expect(replace).toHaveBeenCalledTimes(1);
      expect(replace).toHaveBeenCalledWith(
        `${originalLocation.origin}?unAuth=true`
      );
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it('preserves an incoming handoff after a 401 without restoring expired credentials on login', () => {
    const destination =
      'https://mfe.example/home?accToken=nested-old&flow=nested-old&preferred_language=en';
    window.history.replaceState(
      null,
      '',
      `/account?redirectUrl=${encodeURIComponent(
        destination
      )}&flow=teacher&accToken=expired&refToken=expired-refresh&preferred_language=hi`
    );
    extractAndStoreUrlParams();
    localStorage.setItem('userId', 'old-user');
    localStorage.setItem('has_accepted_terms_and_conditions', 'true');
    localStorage.setItem('tenantCode', 'old-tenant');
    localStorage.setItem('accessToken', 'expired-legacy');
    localStorage.setItem('refreshToken', 'expired-legacy-refresh');
    const originalLocation = window.location;
    const replace = jest.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        origin: originalLocation.origin,
        hostname: originalLocation.hostname,
        replace,
      },
    });
    try {
      expect(handleUnauthorizedError(undefined, { status: 401 })).toBe(true);
      expect(handleUnauthorizedError(undefined, { status: 401 })).toBe(true);
      expect(localStorage.getItem('redirectUrl')).toBe(destination);
      expect(localStorage.getItem('flow')).toBe('teacher');
      expect(localStorage.getItem('preferred_language')).toBe('hi');
      expect(localStorage.getItem('preferredLanguage')).toBe('hi');
      expect(localStorage.length).toBe(4);
      expect(document.cookie).not.toContain('accToken=');
      expect(replace).toHaveBeenCalledTimes(1);
      expect(replace).toHaveBeenCalledWith(
        `${originalLocation.origin}?unAuth=true`
      );
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    }

    window.history.replaceState(null, '', '/?unAuth=true');
    extractAndStoreUrlParams();
    expect(localStorage.getItem('redirectUrl')).toBe(destination);
    expect(localStorage.getItem('flow')).toBe('teacher');
    expect(localStorage.getItem('preferred_language')).toBe('hi');
    for (const key of [
      'accToken',
      'accessToken',
      'refToken',
      'refreshToken',
      'userId',
      'tenantCode',
      'has_accepted_terms_and_conditions',
    ]) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    expect(document.cookie).not.toContain('accToken=');
  });

  it.each([
    ['Terms profile read', checkUserAcceptedTerms],
    ['Terms acceptance update', updateUserAcceptedTerms],
  ] as const)(
    'stops %s on a 401 and clears the session',
    async (_name, request) => {
      const originalLocation = window.location;
      const originalFetch = global.fetch;
      const replace = jest.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: {
          origin: originalLocation.origin,
          hostname: originalLocation.hostname,
          replace,
        },
      });
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401 });
      localStorage.setItem('accToken', 'expired');
      localStorage.setItem('refToken', 'refresh');
      document.cookie = 'accToken=expired; path=/';
      try {
        await expect(request('expired')).rejects.toBeInstanceOf(
          UnauthorizedError
        );
        expect(localStorage.length).toBe(0);
        expect(document.cookie).not.toContain('accToken=');
        expect(replace).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledWith(
          `${originalLocation.origin}?unAuth=true`
        );
      } finally {
        global.fetch = originalFetch;
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: originalLocation,
        });
      }
    }
  );
});
