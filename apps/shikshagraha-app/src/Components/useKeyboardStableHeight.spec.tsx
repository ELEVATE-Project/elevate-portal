import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useKeyboardStableHeight } from './useKeyboardStableHeight';

function Example() {
  const height = useKeyboardStableHeight();
  return (
    <div
      data-testid="page"
      style={{ height }}
    >
      <input aria-label="Name" />
      <button>Save & Continue</button>
    </div>
  );
}

describe('account keyboard layout', () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  let viewport: EventTarget & { height: number; scale: number };
  beforeEach(() => {
    viewport = Object.assign(new EventTarget(), {
      height: window.innerHeight,
      scale: 1,
    });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: viewport,
    });
  });
  afterEach(() => {
    cleanup();
    if (descriptor) Object.defineProperty(window, 'visualViewport', descriptor);
    else delete (window as unknown as Record<string, unknown>).visualViewport;
  });
  const resize = (height: number) =>
    act(() => {
      viewport.height = height;
      viewport.dispatchEvent(new Event('resize'));
    });

  it('keeps the full page height and the action rendered while the keyboard is open', () => {
    render(<Example />);
    const page = screen.getByTestId('page');
    const fullHeight = viewport.height;
    act(() => screen.getByRole('textbox').focus());
    expect(page.style.height).toBe(`${fullHeight}px`);
    resize(fullHeight - 300);
    expect(page.style.height).toBe(`${fullHeight}px`);
    expect(
      screen.getByRole('button', { name: 'Save & Continue' })
    ).toBeTruthy();
    act(() => screen.getByRole('textbox').blur());
    expect(page.style.height).toBe(`${fullHeight}px`);
    resize(fullHeight);
    expect(page.style.height).toBe('');
  });

  it('allows the responsive layout without input focus and does not lock pinch zoom', () => {
    render(<Example />);
    const page = screen.getByTestId('page');
    const fullHeight = viewport.height;
    resize(fullHeight - 80);
    expect(page.style.height).toBe('');
    resize(fullHeight);
    act(() => screen.getByRole('textbox').focus());
    viewport.scale = 2;
    resize(fullHeight - 300);
    expect(page.style.height).toBe('');
    expect(
      screen.getByRole('button', { name: 'Save & Continue' })
    ).toBeTruthy();
  });
});
