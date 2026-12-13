'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Alert, Snackbar } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { translatePipe } from '../utils/translatePipe';
import {
  dismissNetworkNotice,
  getNetworkState,
  getServerNetworkState,
  monitorNetwork,
  subscribeNetwork,
} from '../services/networkService';

export default function NetworkStatus() {
  const { i18n } = useTranslation();
  const { notice } = useSyncExternalStore(
    subscribeNetwork,
    getNetworkState,
    getServerNetworkState
  );
  useEffect(monitorNetwork, []);
  // A dismissed notice must not fall through to the slow-warning content
  // while the Snackbar is closing.
  if (!notice) return null;
  const key =
    notice === 'offline'
      ? 'networkOffline'
      : notice === 'online'
      ? 'networkOnline'
      : 'slowNetworkDetected';
  return (
    <Snackbar
      open={notice !== null}
      anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      sx={{ zIndex: (theme) => theme.zIndex.snackbar + 1 }}
      onClose={(_event, reason) => {
        if (reason !== 'clickaway') dismissNetworkNotice();
      }}
    >
      <Alert
        severity={
          notice === 'offline'
            ? 'error'
            : notice === 'online'
            ? 'success'
            : 'warning'
        }
      >
        {translatePipe(key, i18n.language)}
      </Alert>
    </Snackbar>
  );
}
