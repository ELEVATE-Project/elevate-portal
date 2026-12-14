import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import NetworkStatus from './NetworkStatus';
import {
  getNetworkState,
  refreshNetworkState,
  dismissNetworkNotice,
  monitorRequest,
} from '../services/networkService';
import { useApiEffect } from './useApiEffect';

let mockLanguage = 'en';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: mockLanguage } }),
}));

describe('global network notifications', () => {
  let online = true;
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  beforeEach(() => {
    jest.useFakeTimers();
    online = true;
    mockLanguage = 'en';
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => online,
    });
    refreshNetworkState();
    dismissNetworkNotice();
  });
  afterEach(() => {
    cleanup();
    online = true;
    refreshNetworkState();
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    if (descriptor) Object.defineProperty(navigator, 'onLine', descriptor);
    else delete (navigator as unknown as Record<string, unknown>).onLine;
  });
  const changeOnline = (value: boolean) =>
    act(() => {
      online = value;
      window.dispatchEvent(new Event(value ? 'online' : 'offline'));
    });

  it('shows no initial success toast, keeps offline persistent, and replaces it with one success toast', () => {
    render(<NetworkStatus />);
    expect(screen.queryByRole('alert')).toBeNull();
    changeOnline(false);
    expect(screen.getByRole('alert').textContent).toBe(
      'You are offline. Please check your internet connection.'
    );
    act(() => jest.advanceTimersByTime(10000));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    changeOnline(false);
    changeOnline(true);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert').textContent).toBe('You are back online.');
    act(() => jest.advanceTimersByTime(3000));
    expect(getNetworkState().notice).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('translates the persistent notice using the selected language', () => {
    const { rerender } = render(<NetworkStatus />);
    changeOnline(false);
    mockLanguage = 'hi';
    rerender(<NetworkStatus />);
    expect(screen.getByRole('alert').textContent).toBe(
      'आप ऑफ़लाइन हैं। कृपया अपना इंटरनेट कनेक्शन जाँचें।'
    );
  });

  it('renders a slow-network warning and dismisses it after three seconds', () => {
    render(<NetworkStatus />);
    const finish = monitorRequest();
    act(() => jest.advanceTimersByTime(5000));
    expect(screen.getByRole('alert').textContent).toBe(
      'Slow network detected. Please check your connection and try again'
    );
    expect(screen.getByRole('alert').className).toContain('Warning');
    act(() => {
      finish();
      jest.advanceTimersByTime(3000);
    });
    expect(getNetworkState().notice).toBeNull();
  });

  it('retries reads initialized offline, but does not replay a user action', () => {
    const load = jest.fn();
    const submit = jest.fn();
    function DataPage() {
      useApiEffect(load, []);
      return <button onClick={submit}>Save</button>;
    }
    online = false;
    render(
      <>
        <NetworkStatus />
        <DataPage />
      </>
    );
    expect(load).toHaveBeenCalledTimes(1);
    changeOnline(false);
    expect(load).toHaveBeenCalledTimes(1);
    changeOnline(true);
    expect(load).toHaveBeenCalledTimes(2);
    expect(submit).not.toHaveBeenCalled();
  });

  it('does not reload an already loaded form when connectivity returns', () => {
    const load = jest.fn();
    function DataPage() {
      useApiEffect(load, []);
      return null;
    }
    render(
      <>
        <NetworkStatus />
        <DataPage />
      </>
    );
    expect(load).toHaveBeenCalledTimes(1);
    changeOnline(false);
    changeOnline(true);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
