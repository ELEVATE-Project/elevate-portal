const initialStatus = { loading: false, error: '' };
let status = initialStatus;
const listeners = new Set<() => void>();

export const getPostLoginStatus = () => status;
export const getServerPostLoginStatus = () => initialStatus;
export const subscribePostLoginStatus = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const setPostLoginStatus = (update: Partial<typeof status>) => {
  status = { ...status, ...update };
  listeners.forEach((listener) => listener());
};
