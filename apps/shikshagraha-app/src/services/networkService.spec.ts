import type * as Network from './networkService';

describe('global network state', () => {
  let network: typeof Network;
  let online: boolean;
  let connection: EventTarget & {
    effectiveType: string;
    downlink: number;
    rtt: number;
  };
  let stop: () => void;
  const onlineDescriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  const connectionDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'connection'
  );
  beforeEach(() => {
    jest.useFakeTimers();
    online = true;
    connection = Object.assign(new EventTarget(), {
      effectiveType: '4g',
      downlink: 10,
      rtt: 50,
    });
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => online,
    });
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: connection,
    });
    jest.isolateModules(() => {
      network = require('./networkService');
    });
    stop = network.monitorNetwork();
  });
  afterEach(() => {
    stop();
    jest.clearAllTimers();
    jest.useRealTimers();
    if (onlineDescriptor)
      Object.defineProperty(navigator, 'onLine', onlineDescriptor);
    else delete (navigator as unknown as Record<string, unknown>).onLine;
    if (connectionDescriptor)
      Object.defineProperty(navigator, 'connection', connectionDescriptor);
    else delete (navigator as unknown as Record<string, unknown>).connection;
  });
  const changeOnline = (value: boolean) => {
    online = value;
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  };

  it('does not announce online on initial load or repeated online events', () => {
    expect(network.getNetworkState().notice).toBeNull();
    changeOnline(true);
    expect(network.getNetworkState().notice).toBeNull();
  });

  it('keeps one persistent offline notice until connectivity returns', () => {
    changeOnline(false);
    const snapshot = network.getNetworkState();
    changeOnline(false);
    expect(network.getNetworkState()).toBe(snapshot);
    network.dismissNetworkNotice();
    jest.advanceTimersByTime(30000);
    expect(network.getNetworkState().notice).toBe('offline');
    expect(() => network.assertNetworkOnline()).toThrow(
      network.NetworkOfflineError
    );
    changeOnline(true);
    expect(network.getNetworkState().notice).toBe('online');
    jest.advanceTimersByTime(2999);
    expect(network.getNetworkState().notice).toBe('online');
    jest.advanceTimersByTime(1);
    expect(network.getNetworkState().notice).toBeNull();
    changeOnline(true);
    expect(network.getNetworkState().notice).toBeNull();
  });

  it('recognizes an initially offline browser and detects real-time reconnection', () => {
    stop();
    online = false;
    stop = network.monitorNetwork();
    expect(network.getNetworkState().notice).toBe('offline');
    const recovery = network.getNetworkState().recovery;
    changeOnline(true);
    expect(network.getNetworkState().recovery).toBe(recovery + 1);
    expect(network.getNetworkState().notice).toBe('online');
  });

  it('publishes recovery before notifying subscribers that retry requests', () => {
    changeOnline(false);
    connection.effectiveType = '2g';
    const notices: Network.NetworkNotice[] = [];
    const unsubscribe = network.subscribeNetwork(() => {
      const state = network.getNetworkState();
      notices.push(state.notice);
      // Reconnecting data effects may validate connectivity synchronously.
      if (state.online && !state.slow) network.assertNetworkOnline();
    });
    try {
      changeOnline(true);
      expect(notices.length).toBeGreaterThan(0);
      expect(notices.every((notice) => notice === 'online')).toBe(true);
    } finally {
      unsubscribe();
    }
  });

  it.each(['effectiveType', 'downlink', 'rtt'] as const)(
    'detects slow connections using %s without duplicate notices',
    (property) => {
      if (property === 'effectiveType') connection.effectiveType = '2g';
      else if (property === 'downlink') connection.downlink = 0.2;
      else connection.rtt = 1500;
      connection.dispatchEvent(new Event('change'));
      expect(network.getNetworkState()).toMatchObject({
        slow: true,
        notice: 'slow',
      });
      jest.advanceTimersByTime(3000);
      expect(network.getNetworkState().notice).toBeNull();
      connection.dispatchEvent(new Event('change'));
      expect(network.getNetworkState().notice).toBeNull();
    }
  );

  it('detects slow requests when Network Information API is unavailable', () => {
    stop();
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: undefined,
    });
    stop = network.monitorNetwork();
    const finish = network.monitorRequest();
    jest.advanceTimersByTime(4999);
    expect(network.getNetworkState().notice).toBeNull();
    jest.advanceTimersByTime(1);
    expect(network.getNetworkState().notice).toBe('slow');
    finish();
    finish();
    expect(network.getNetworkState().slow).toBe(false);
  });

  it('does not let slow or online notices overlap an offline notice', () => {
    const first = network.monitorRequest();
    const second = network.monitorRequest();
    jest.advanceTimersByTime(5000);
    expect(network.getNetworkState().notice).toBe('slow');
    changeOnline(false);
    jest.advanceTimersByTime(10000);
    expect(network.getNetworkState().notice).toBe('offline');
    first();
    second();
    connection.effectiveType = '2g';
    changeOnline(true);
    expect(network.getNetworkState().notice).toBe('online');
    jest.advanceTimersByTime(3000);
    expect(network.getNetworkState().notice).toBe('slow');
    jest.advanceTimersByTime(3000);
    expect(network.getNetworkState().notice).toBeNull();
  });

  it('shares browser listeners across consumers and removes them after final cleanup', () => {
    const secondStop = network.monitorNetwork();
    stop();
    changeOnline(false);
    expect(network.getNetworkState().online).toBe(false);
    secondStop();
    online = true;
    window.dispatchEvent(new Event('online'));
    expect(network.getNetworkState().online).toBe(false);
    stop = network.monitorNetwork();
    expect(network.getNetworkState().online).toBe(true);
  });
});
