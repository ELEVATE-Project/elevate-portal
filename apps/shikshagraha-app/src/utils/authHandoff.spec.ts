import {
  extractAndStoreUrlParams,
  handleUnauthorizedError,
  resetAuthRedirectFlag,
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
});
