import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type DependencyList,
  type EffectCallback,
} from 'react';
import {
  getNetworkState,
  getServerNetworkState,
  refreshNetworkState,
  subscribeNetwork,
} from '../services/networkService';

// Retry reads initialized/invalidated offline. Already loaded forms are left
// alone on reconnect so unsaved edits are preserved. Writes use apiAction.
export function useApiEffect(
  effect: EffectCallback,
  dependencies: DependencyList
) {
  const { recovery } = useSyncExternalStore(
    subscribeNetwork,
    getNetworkState,
    getServerNetworkState
  );
  const previous = useRef<{
    dependencies: DependencyList;
    recovery: number;
    retry: boolean;
  }>();
  const changed =
    !previous.current ||
    dependencies.length !== previous.current.dependencies.length ||
    dependencies.some(
      (value, index) => !Object.is(value, previous.current?.dependencies[index])
    );
  const retry =
    changed || previous.current?.retry
      ? recovery
      : previous.current?.recovery ?? recovery;
  useEffect(() => {
    refreshNetworkState();
    previous.current = {
      dependencies: [...dependencies],
      recovery,
      retry: !getNetworkState().online,
    };
    return effect();
  }, [...dependencies, retry]);
}
