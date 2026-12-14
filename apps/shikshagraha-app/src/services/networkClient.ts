import axios, { type AxiosInstance } from 'axios';
import {
  assertNetworkOnline,
  monitorRequest,
  NetworkOfflineError,
} from './networkService';

export {
  apiAction,
  handleApiError,
  rethrowNetworkError,
} from './networkService';
export * from 'axios';
const installed = new WeakSet<AxiosInstance>();

export function attachNetworkInterceptors(client: AxiosInstance) {
  if (installed.has(client)) return;
  installed.add(client);
  const requests = new WeakMap<object, () => void>();
  client.interceptors.request.use((config) => {
    assertNetworkOnline();
    requests.set(config, monitorRequest());
    return config;
  });
  const finish = (config: object | undefined) => {
    if (!config) return;
    requests.get(config)?.();
    requests.delete(config);
  };
  client.interceptors.response.use(
    (response) => {
      finish(response.config);
      return response;
    },
    (error) => {
      finish(error?.config);
      // An HTTP error (including 401) is still an HTTP error. Only transport
      // failures while the browser is offline become a connectivity error.
      if (
        !error?.response &&
        typeof window !== 'undefined' &&
        navigator.onLine === false
      ) {
        try {
          assertNetworkOnline();
        } catch (offline) {
          return Promise.reject(offline);
        }
      }
      return Promise.reject(error);
    }
  );
}

const apiClient = Object.assign(axios.create(), {
  isAxiosError: axios.isAxiosError,
});
attachNetworkInterceptors(apiClient);
export default apiClient;

// Guard only application API fetches, leaving Next.js routing, static assets,
// service workers and server-side fetch untouched.
export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  assertNetworkOnline();
  const finish = monitorRequest();
  try {
    return await globalThis.fetch(input, init);
  } catch (error) {
    if (
      typeof window !== 'undefined' &&
      navigator.onLine === false &&
      !(error instanceof Error && error.name === 'AbortError')
    ) {
      try {
        assertNetworkOnline();
      } catch {
        throw new NetworkOfflineError();
      }
    }
    throw error;
  } finally {
    finish();
  }
}
