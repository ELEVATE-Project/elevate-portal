import React from 'react';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';
import AuthGuard from './AuthGuard';
import { extractAndStoreUrlParams } from '../utils/Helper';

const mockReplace = jest.fn();
let mockPathname = '/account';
let mockSearch = '';
const mockRouter = { replace: mockReplace };

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(mockSearch),
}));
jest.mock('../utils/Helper', () => ({ extractAndStoreUrlParams: jest.fn() }));

describe('AuthGuard', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/account');
    mockPathname = '/account';
    mockSearch = '';
    mockReplace.mockClear();
    jest.mocked(extractAndStoreUrlParams).mockReset();
  });
  afterEach(cleanup);

  it.each([
    '/home',
    '/account',
    '/profile',
    '/profile/details',
    '/profile-edit',
    '/terms',
    '/qr-scanner',
  ])(
    'redirects %s without a token and does not render the protected page',
    async (path) => {
      mockPathname = path;
      render(
        <AuthGuard>
          <div>Account content</div>
        </AuthGuard>
      );
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
      expect(screen.queryByText('Account content')).toBeNull();
    }
  );

  it('protects profile and its subpaths', async () => {
    mockPathname = '/profile/details';
    render(
      <AuthGuard>
        <div>Profile content</div>
      </AuthGuard>
    );
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(screen.queryByText('Profile content')).toBeNull();
  });

  it('allows an existing token on profile', async () => {
    mockPathname = '/profile';
    localStorage.setItem('accToken', 'stored-token');
    render(
      <AuthGuard>
        <div>Profile content</div>
      </AuthGuard>
    );
    expect(await screen.findByText('Profile content')).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('renders after receiving a token through the URL handoff', async () => {
    jest.mocked(extractAndStoreUrlParams).mockImplementation(() => {
      localStorage.setItem('accToken', 'handoff-token');
      return {
        flow: null,
        accToken: 'handoff-token',
        redirectUrl: null,
        refToken: null,
      };
    });
    render(
      <AuthGuard>
        <div>Account content</div>
      </AuthGuard>
    );
    expect(await screen.findByText('Account content')).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('allows an existing token and leaves public pages accessible', async () => {
    localStorage.setItem('accToken', 'stored-token');
    const { unmount } = render(
      <AuthGuard>
        <div>Account content</div>
      </AuthGuard>
    );
    expect(await screen.findByText('Account content')).toBeTruthy();
    unmount();
    localStorage.clear();
    mockPathname = '/register';
    render(
      <AuthGuard>
        <div>Register content</div>
      </AuthGuard>
    );
    expect(screen.getByText('Register content')).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });
  it.each(['', '   ', 'null', 'undefined'])(
    'rejects unusable stored token %j',
    async (token) => {
      localStorage.setItem('accToken', token);
      render(
        <AuthGuard>
          <div>Private content</div>
        </AuthGuard>
      );
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
      expect(screen.queryByText('Private content')).toBeNull();
    }
  );

  it('does not use a leftover cookie as a browser session', async () => {
    mockPathname = '/home';
    document.cookie = 'accToken=stale-cookie; path=/';
    render(
      <AuthGuard>
        <div>Home content</div>
      </AuthGuard>
    );
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(screen.queryByText('Home content')).toBeNull();
    document.cookie = 'accToken=; max-age=0; path=/';
  });

  it('initializes browser storage before private children mount', async () => {
    mockPathname = '/home';
    const observedTokens: (string | null)[] = [];
    const PrivatePage = () => {
      observedTokens.push(localStorage.getItem('accToken'));
      return <div>Home content</div>;
    };
    jest.mocked(extractAndStoreUrlParams).mockImplementation(() => {
      localStorage.setItem('accToken', 'url-token');
      return {
        flow: null,
        accToken: 'url-token',
        redirectUrl: null,
        refToken: null,
      };
    });
    render(
      <AuthGuard>
        <PrivatePage />
      </AuthGuard>
    );
    expect(await screen.findByText('Home content')).toBeTruthy();
    expect(observedTokens.length).toBeGreaterThan(0);
    expect(observedTokens.every((token) => token === 'url-token')).toBe(true);
  });

  it('rechecks handoffs when query parameters change on the same route', async () => {
    localStorage.setItem('accToken', 'first-token');
    const { rerender } = render(
      <AuthGuard>
        <div>Account content</div>
      </AuthGuard>
    );
    expect(await screen.findByText('Account content')).toBeTruthy();
    jest.mocked(extractAndStoreUrlParams).mockClear();
    mockSearch = 'accToken=second-token';
    rerender(
      <AuthGuard>
        <div>Account content</div>
      </AuthGuard>
    );
    await waitFor(() =>
      expect(extractAndStoreUrlParams).toHaveBeenCalledTimes(1)
    );
  });

  it('keeps the private page mounted when handoff cleanup removes the token from the URL', async () => {
    mockSearch = 'accToken=handoff-token&tab=details';
    window.history.replaceState(null, '', `/account?${mockSearch}`);
    const mounted = jest.fn();
    const unmounted = jest.fn();
    const PrivatePage = () => {
      React.useEffect(() => {
        mounted();
        return unmounted;
      }, []);
      return <div>Account content</div>;
    };
    jest.mocked(extractAndStoreUrlParams).mockImplementation(() => {
      localStorage.setItem('accToken', 'handoff-token');
      window.history.replaceState(null, '', '/account?tab=details');
      return {
        flow: null,
        accToken: 'handoff-token',
        redirectUrl: null,
        refToken: null,
      };
    });
    const { rerender } = render(
      <AuthGuard><PrivatePage /></AuthGuard>
    );
    expect(await screen.findByText('Account content')).toBeTruthy();

    // Next's search-parameter hook catches up with history.replaceState.
    mockSearch = 'tab=details';
    rerender(<AuthGuard><PrivatePage /></AuthGuard>);

    expect(screen.getByText('Account content')).toBeTruthy();
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('hides private content after logout in another tab', async () => {
    localStorage.setItem('accToken', 'stored-token');
    render(
      <AuthGuard>
        <div>Account content</div>
      </AuthGuard>
    );
    expect(await screen.findByText('Account content')).toBeTruthy();
    localStorage.clear();
    const callsBeforeLogout = jest.mocked(extractAndStoreUrlParams).mock.calls
      .length;
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: null })));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(screen.queryByText('Account content')).toBeNull();
    expect(extractAndStoreUrlParams).toHaveBeenCalledTimes(callsBeforeLogout);
  });

  it.each([
    '/home',
    '/account',
    '/profile',
    '/profile-edit',
    '/terms',
    '/qr-scanner',
  ])('allows %s with a browser token and no cookie', async (path) => {
    mockPathname = path;
    localStorage.setItem('accToken', 'stored-token');
    render(
      <AuthGuard>
        <div>Private content</div>
      </AuthGuard>
    );
    expect(await screen.findByText('Private content')).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each([
    '/',
    '/register',
    '/forgetpassword',
    '/resetpassword',
    '/redirecting',
    '/homepage',
  ])('leaves public route %s accessible without a token', (path) => {
    mockPathname = path;
    render(
      <AuthGuard>
        <div>Public content</div>
      </AuthGuard>
    );
    expect(screen.getByText('Public content')).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
