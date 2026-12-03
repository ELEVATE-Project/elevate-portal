/** @jest-environment node */
import { NextRequest } from 'next/server';
import { middleware } from './middleware';

let mockDisabledRoutes: string[] = [];
let mockMfeRedirect = '';

jest.mock('@shared-lib', () => ({
  getDisabledRouteKeys: () => mockDisabledRoutes,
  getEnvValue: () => mockMfeRedirect,
}));

describe('middleware route availability', () => {
  beforeEach(() => {
    mockDisabledRoutes = [];
    mockMfeRedirect = '';
  });

  it.each([
    '/home',
    '/account',
    '/profile',
    '/profile-edit',
    '/terms',
    '/qr-scanner',
    '/home?accToken=incoming',
  ])('lets the shared browser guard initialize %s without a cookie', (path) => {
    const response = middleware(
      new NextRequest(`https://portal.example${path}`)
    );
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('location')).toBeNull();
  });

  it('does not redirect login based on a stale cookie', () => {
    const response = middleware(
      new NextRequest('https://portal.example/', {
        headers: { cookie: 'accToken=stale' },
      })
    );
    expect(response.headers.get('location')).toBeNull();
  });

  it('redirects disabled routes to the configured MFE independently of cookies', () => {
    mockDisabledRoutes = ['HOME'];
    mockMfeRedirect = 'https://mfe.example/';
    const response = middleware(
      new NextRequest('https://portal.example/home/details')
    );
    expect(response.headers.get('location')).toBe(mockMfeRedirect);
  });

  it('rewrites disabled routes to 404 when no MFE is configured', () => {
    mockDisabledRoutes = ['ACCOUNT'];
    const response = middleware(
      new NextRequest('https://portal.example/account')
    );
    expect(response.headers.get('x-middleware-rewrite')).toBe(
      'https://portal.example/404'
    );
  });

  it.each([
    ['registration', '4300'],
    ['content', '4301'],
    ['sbplayer', '4108'],
    ['pwa', '4200'],
  ])('preserves the %s MFE rewrite', (path, port) => {
    const response = middleware(
      new NextRequest(`http://portal.example/${path}/details?value=1`)
    );
    expect(response.headers.get('x-middleware-rewrite')).toBe(
      `http://localhost:${port}/${path}/details?value=1`
    );
  });
});
