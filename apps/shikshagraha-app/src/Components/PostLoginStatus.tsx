'use client';

import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { translatePipe } from '../utils/translatePipe';
import { Alert, Backdrop, CircularProgress, Snackbar } from '@mui/material';
import { getNetworkState, getServerNetworkState, subscribeNetwork } from '../services/networkService';
import {
  getPostLoginStatus,
  getServerPostLoginStatus,
  setPostLoginStatus,
  subscribePostLoginStatus,
} from '../services/postLoginStatus';

export const usePostLoginStatus = () =>
  useSyncExternalStore(
    subscribePostLoginStatus,
    getPostLoginStatus,
    getServerPostLoginStatus
  );

// The shared layout keeps the error visible when navigation reaches Account.
export default function PostLoginStatus() {
  const { i18n } = useTranslation();
  const { loading, error } = usePostLoginStatus();
  const network = useSyncExternalStore(subscribeNetwork, getNetworkState, getServerNetworkState);
  const dismiss = () => setPostLoginStatus({ error: '' });
  return (
    <>
      <Backdrop
        open={loading && network.online}
        sx={{ color: '#FFFFFF', zIndex: (theme) => theme.zIndex.modal + 1 }}
      >
        <CircularProgress
          color="inherit"
          aria-label="Checking required profile fields"
        />
      </Backdrop>
      <Snackbar
        open={Boolean(error) && !network.notice}
        autoHideDuration={6000}
        onClose={dismiss}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert severity="error" onClose={dismiss}>
          {translatePipe(error, i18n.language)}
        </Alert>
      </Snackbar>
    </>
  );
}
