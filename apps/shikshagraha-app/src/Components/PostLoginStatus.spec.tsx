import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import PostLoginStatus from './PostLoginStatus';
import { setPostLoginStatus } from '../services/postLoginStatus';

let mockLanguage = 'en';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: mockLanguage } }),
}));

describe('post-login status', () => {
  beforeEach(() => { mockLanguage = 'en'; });
  afterEach(() => {
    cleanup();
    setPostLoginStatus({ loading: false, error: '' });
  });

  it('translates the stored error key and updates when the language changes', () => {
    setPostLoginStatus({ error: 'profileCheckFailed' });
    const { rerender } = render(<PostLoginStatus />);
    expect(screen.getByRole('alert').textContent).toContain(
      'We could not check your profile. Please review and complete your details.'
    );
    mockLanguage = 'hi';
    rerender(<PostLoginStatus />);
    expect(screen.getByRole('alert').textContent).toContain(
      'हम आपकी प्रोफ़ाइल की जाँच नहीं कर सके। कृपया अपने विवरण की समीक्षा करें और उन्हें पूरा करें।'
    );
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
