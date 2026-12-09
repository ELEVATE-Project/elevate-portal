import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import PostLoginStatus from './PostLoginStatus';
import { setPostLoginStatus } from '../services/postLoginStatus';

describe('post-login status', () => {
  afterEach(() => {
    cleanup();
    setPostLoginStatus({ loading: false, error: '' });
  });

  it('shows the overlay while checking and retains errors across page navigation', () => {
    const { rerender } = render(
      <>
        <PostLoginStatus />
        <div>Login</div>
      </>
    );
    act(() => setPostLoginStatus({ loading: true }));
    expect(
      screen.getByLabelText('Checking required profile fields')
    ).toBeTruthy();
    act(() =>
      setPostLoginStatus({
        loading: false,
        error: 'Please review your profile.',
      })
    );
    rerender(
      <>
        <PostLoginStatus />
        <div>Account</div>
      </>
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'Please review your profile.'
    );
    expect(screen.getByText('Account')).toBeTruthy();
  });
});
