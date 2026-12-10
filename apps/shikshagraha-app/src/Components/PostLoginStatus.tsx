'use client';

import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { translatePipe } from '../utils/translatePipe';
import { Alert, Backdrop, CircularProgress, Snackbar } from '@mui/material';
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
  const dismiss = () => setPostLoginStatus({ error: '' });
  return (
    <>
      <Backdrop
        open={loading}
        sx={{ color: '#FFFFFF', zIndex: (theme) => theme.zIndex.modal + 1 }}
      >
        <CircularProgress
          color="inherit"
          aria-label="Checking required profile fields"
        />
      </Backdrop>
      <Snackbar
        open={Boolean(error)}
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
