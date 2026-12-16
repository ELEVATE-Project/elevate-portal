import type * as Network from './networkService';
import type * as Client from './networkClient';
import axiosLibrary from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';

describe('central network request guards', () => {
  let network: typeof Network;
  let client: typeof Client;
  let online: boolean;
  const originalFetch = global.fetch;
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  beforeEach(() => {
    online = true;
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => online,
    });
    jest.isolateModules(() => {
      network = require('./networkService');
      client = require('./networkClient');
    });
  });
  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
    if (descriptor) Object.defineProperty(navigator, 'onLine', descriptor);
    else delete (navigator as unknown as Record<string, unknown>).onLine;
  });

  it('blocks Axios before the adapter runs, with reusable interceptor installation', async () => {
    online = false;
    const adapter = jest.fn();
    const axios = axiosLibrary.create({ adapter });
    client.attachNetworkInterceptors(axios);
    client.attachNetworkInterceptors(axios);
    await expect(axios.get('/api/example')).rejects.toMatchObject({
      code: 'ERR_OFFLINE',
    });
    expect(adapter).not.toHaveBeenCalled();
    expect(network.getNetworkState().notice).toBe('offline');
  });

  it('blocks fetch without issuing a request and permits it after reconnection', async () => {
    const response = { ok: true } as Response;
    const fetch = jest.fn().mockResolvedValue(response);
    global.fetch = fetch;
    online = false;
    await expect(client.apiFetch('/api/example')).rejects.toMatchObject({
      code: 'ERR_OFFLINE',
    });
    expect(fetch).not.toHaveBeenCalled();
    online = true;
    const controller = new AbortController();
    const options = {
      method: 'POST',
      body: 'payload',
      signal: controller.signal,
      headers: { tenantId: 'tenant' },
    };
    await expect(client.apiFetch('/api/example', options)).resolves.toBe(
      response
    );
    expect(fetch).toHaveBeenCalledWith('/api/example', options);
  });

  it('guards the app client without installing guards on the global Axios client', async () => {
    online = false;
    const adapter = jest.fn(async (config: InternalAxiosRequestConfig) => ({
      data: {},
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }));
    client.default.defaults.adapter = adapter;
    await expect(client.default.get('/api/example')).rejects.toMatchObject({
      code: 'ERR_OFFLINE',
    });
    expect(adapter).not.toHaveBeenCalled();
    const rawAxios = require('axios').default;
    await expect(
      rawAxios.get('/api/example', { adapter })
    ).resolves.toMatchObject({ status: 200 });
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it('keeps HTTP errors such as 401 unchanged for existing authentication handling', async () => {
    const failure = { message: 'Unauthorized', response: { status: 401 } };
    const axios = axiosLibrary.create({
      adapter: async () => {
        throw failure;
      },
    });
    client.attachNetworkInterceptors(axios);
    await expect(axios.get('/api/example')).rejects.toBe(failure);
  });

  it('does not label server/CORS failures as offline while the browser is online', async () => {
    const failure = new TypeError('Failed to fetch');
    global.fetch = jest.fn().mockRejectedValue(failure);
    await expect(client.apiFetch('/api/example')).rejects.toBe(failure);
    expect(network.getNetworkState().notice).toBeNull();
  });

  it('leaves server-side fetch available without browser connectivity APIs', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    if (!descriptor) throw new Error('Expected a browser test environment');
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
    online = false;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: undefined,
    });
    try {
      await expect(
        client.apiFetch('https://api.example.com/read')
      ).resolves.toMatchObject({ ok: true });
      expect(global.fetch).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, 'window', descriptor);
    }
  });

  it('does not show generic errors or leave a loader running when connectivity is lost mid-request', async () => {
    let fail!: (error: Error) => void;
    global.fetch = jest.fn().mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      })
    );
    const genericError = jest.fn();
    let loading = false;
    const action = network.apiAction(async () => {
      loading = true;
      try {
        await client.apiFetch('/api/example');
      } catch (error) {
        network.handleApiError(error, genericError);
      } finally {
        loading = false;
      }
    });
    const pending = action();
    expect(loading).toBe(true);
    online = false;
    fail(new TypeError('Failed to fetch'));
    await pending;
    expect(loading).toBe(false);
    expect(genericError).not.toHaveBeenCalled();
    expect(network.getNetworkState().notice).toBe('offline');
  });

  it('does not start submit loaders, OTP timers, or optimistic work when already offline', async () => {
    online = false;
    const submit = jest.fn(async () => undefined);
    await network.apiAction(submit)();
    expect(submit).not.toHaveBeenCalled();
  });

  it('suppresses update errors when connectivity is lost while reading the response body', async () => {
    let failBody!: (error: Error) => void;
    const body = new Promise((_resolve, reject) => { failBody = reject; });
    global.fetch = jest.fn().mockResolvedValue({ json: () => body });
    const response = await client.apiFetch('/api/profile', { method: 'PATCH' });
    const genericError = jest.fn();
    const pending = response.json().catch(error => network.handleApiError(error, genericError));
    online = false;
    failBody(new TypeError('Failed to fetch'));
    await pending;
    expect(genericError).not.toHaveBeenCalled();
    expect(network.getNetworkState().notice).toBe('offline');
  });

  it.each([
    { response: { status: 404 } },
    { response: { status: 500 }, code: 'ERR_NETWORK' },
    new Error('Invalid form schema response.'),
    new TypeError('Invalid profile data'),
    new SyntaxError('Unexpected end of JSON input'),
  ])('keeps recovery callbacks active for non-connectivity errors after going offline', error => {
    const recover = jest.fn(() => 'recovered');
    online = false;
    expect(network.handleApiError(error, recover)).toBe('recovered');
    expect(recover).toHaveBeenCalledTimes(1);
    expect(network.getNetworkState().notice).toBe('offline');
  });

  it('lets slow Axios requests complete normally', async () => {
    jest.useFakeTimers();
    let finish!: (value: AxiosResponse) => void;
    let config!: InternalAxiosRequestConfig;
    const adapter = jest.fn((request: InternalAxiosRequestConfig) => {
      config = request;
      return new Promise<AxiosResponse>((resolve) => {
        finish = resolve;
      });
    });
    const axios = axiosLibrary.create({ adapter });
    client.attachNetworkInterceptors(axios);
    const pending = axios.get('/api/example');
    await Promise.resolve();
    await Promise.resolve();
    jest.advanceTimersByTime(5000);
    expect(network.getNetworkState().notice).toBe('slow');
    finish({
      data: { saved: true },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    });
    await expect(pending).resolves.toMatchObject({ data: { saved: true } });
    expect(network.getNetworkState().slow).toBe(false);
    jest.clearAllTimers();
  });
});
