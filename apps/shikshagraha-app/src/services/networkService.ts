export type NetworkNotice = 'offline' | 'online' | 'slow' | null;
export interface NetworkState {
  online: boolean;
  slow: boolean;
  notice: NetworkNotice;
  recovery: number;
}
interface Connection extends EventTarget {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
}
const initialState: NetworkState = {
  online: true,
  slow: false,
  notice: null,
  recovery: 0,
};
let state = initialState;
const listeners = new Set<() => void>();
let connection: Connection | undefined;
let consumers = 0;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
let slowRequests = 0;
let connectionSlow = false;
export const SLOW_REQUEST_MS = 5000;
export const NETWORK_TOAST_MS = 3000;

export class NetworkOfflineError extends Error {
  readonly code = 'ERR_OFFLINE';
  constructor() {
    super('networkOffline');
    this.name = 'NetworkOfflineError';
  }
}
export const isNetworkOfflineError = (
  error: unknown
): error is NetworkOfflineError =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === 'ERR_OFFLINE';

const publish = (update: Partial<NetworkState>) => {
  const next = { ...state, ...update };
  if (
    next.online === state.online &&
    next.slow === state.slow &&
    next.notice === state.notice &&
    next.recovery === state.recovery
  )
    return;
  state = next;
  listeners.forEach((listener) => listener());
};
const showNotice = (notice: NetworkNotice, update: Partial<NetworkState> = {}) => {
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = undefined;
  publish({ ...update, notice });
  if (notice && notice !== 'offline') {
    noticeTimer = setTimeout(() => dismissNetworkNotice(), NETWORK_TOAST_MS);
  }
};
export const dismissNetworkNotice = () => {
  if (state.notice === 'offline') return;
  const showSlow = state.notice === 'online' && state.online && state.slow;
  showNotice(showSlow ? 'slow' : null);
};
const updateSlow = () => {
  const slow = state.online && (connectionSlow || slowRequests > 0);
  const changed = slow !== state.slow;
  publish({ slow });
  if (changed && slow && state.notice !== 'online') showNotice('slow');
};
const sampleConnection = () => {
  connectionSlow =
    connection?.effectiveType === 'slow-2g' ||
    connection?.effectiveType === '2g' ||
    (typeof connection?.downlink === 'number' && connection.downlink < 0.5) ||
    (typeof connection?.rtt === 'number' && connection.rtt >= 1000);
  updateSlow();
};
export const refreshNetworkState = () => {
  if (typeof window === 'undefined') return;
  const online = navigator.onLine !== false;
  if (online !== state.online) {
    // Publish connectivity and its notice together so reconnect subscribers
    // cannot briefly show a slow warning before the recovery notice.
    showNotice(online ? 'online' : 'offline', {
      online,
      slow: false,
      recovery: state.recovery + (online ? 1 : 0),
    });
  }
  sampleConnection();
};
export const assertNetworkOnline = () => {
  if (typeof window === 'undefined') return;
  refreshNetworkState();
  if (!state.online) throw new NetworkOfflineError();
};
export const getNetworkState = () => state;
export const getServerNetworkState = () => initialState;
export const subscribeNetwork = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const monitorNetwork = () => {
  if (typeof window === 'undefined') return () => undefined;
  if (consumers++ === 0) {
    connection = (navigator as Navigator & { connection?: Connection })
      .connection;
    window.addEventListener('online', refreshNetworkState);
    window.addEventListener('offline', refreshNetworkState);
    connection?.addEventListener?.('change', sampleConnection);
    refreshNetworkState();
    if (state.notice && state.notice !== 'offline') showNotice(state.notice);
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    if (--consumers !== 0) return;
    window.removeEventListener('online', refreshNetworkState);
    window.removeEventListener('offline', refreshNetworkState);
    connection?.removeEventListener?.('change', sampleConnection);
    connection = undefined;
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = undefined;
  };
};

// A slow request is reported without cancelling it or treating it as failed.
export const monitorRequest = () => {
  if (typeof window === 'undefined') return () => undefined;
  let slow = false;
  let finished = false;
  const timer = setTimeout(() => {
    if (finished || !state.online) return;
    slow = true;
    slowRequests++;
    updateSlow();
  }, SLOW_REQUEST_MS);
  return () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    if (slow) slowRequests--;
    updateSlow();
  };
};

// One error policy for callers: connectivity notices are owned globally;
// existing HTTP/business error callbacks and finally blocks stay intact.
export function handleApiError<T>(
  error: unknown,
  onError: () => T
): T | undefined {
  if (isNetworkOfflineError(error)) return;
  // Body reads can fail after the fetch wrapper returns. Suppress only known
  // transport failures offline; HTTP/business callbacks also perform recovery.
  refreshNetworkState();
  const transportError = error as { code?: string; response?: unknown } | null;
  const isTransportError =
    !transportError?.response &&
    (transportError?.code === 'ERR_NETWORK' ||
      (error instanceof TypeError &&
        /^(Failed to fetch|Failed to load|Load failed|NetworkError when attempting to fetch resource\.?)$/i.test(error.message)));
  if (!getNetworkState().online && isTransportError) return;
  return onError();
}
export function rethrowNetworkError(error: unknown): void {
  if (isNetworkOfflineError(error)) throw error;
}

// Submit handlers validate centrally before starting spinners, OTP timers, or
// other optimistic UI work. The API guard remains the final enforcement layer.
export function apiAction<Args extends unknown[], T>(
  action: (...args: Args) => Promise<T>
) {
  return async (...args: Args): Promise<T | undefined> => {
    try {
      assertNetworkOnline();
      return await action(...args);
    } catch (error) {
      return handleApiError(error, () => {
        throw error;
      });
    }
  };
}
