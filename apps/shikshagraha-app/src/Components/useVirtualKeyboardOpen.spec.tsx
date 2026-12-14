import React from 'react';
import {
  act,
  cleanup,
  render,
  screen,
} from '@testing-library/react';
import { useVirtualKeyboardOpen } from './useVirtualKeyboardOpen';

function Example() {
  const open = useVirtualKeyboardOpen();
  return (
    <>
      <input aria-label="Name" />
      <span>{open ? 'hidden' : 'visible'}</span>
    </>
  );
}

describe('account keyboard visibility', () => {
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

  it('hides actions while typing and restores them only after the keyboard closes', () => {
    render(<Example />);
    const fullHeight = viewport.height;
    act(() => screen.getByRole('textbox').focus());
    resize(fullHeight - 300);
    expect(screen.getByText('hidden')).toBeTruthy();
    act(() => screen.getByRole('textbox').blur());
    expect(screen.getByText('hidden')).toBeTruthy();
    resize(fullHeight);
    expect(screen.getByText('visible')).toBeTruthy();
  });

  it('keeps actions visible for toolbar resizing, zooming, and resizing without input focus', () => {
    render(<Example />);
    const fullHeight = viewport.height;
    resize(fullHeight - 300);
    expect(screen.getByText('visible')).toBeTruthy();
    resize(fullHeight);
    act(() => screen.getByRole('textbox').focus());
    resize(fullHeight - 80);
    expect(screen.getByText('visible')).toBeTruthy();
    viewport.scale = 2;
    resize(fullHeight - 300);
    expect(screen.getByText('visible')).toBeTruthy();
  });
});
