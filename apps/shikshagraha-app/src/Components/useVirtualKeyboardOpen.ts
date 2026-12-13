import { useEffect, useState } from 'react';

// iOS reduces the visual viewport when its keyboard opens, even when the
// layout viewport (and CSS viewport units) remains unchanged.
export function useVirtualKeyboardOpen() {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    let fullHeight = Math.max(window.innerHeight, viewport.height);
    let width = window.innerWidth;
    let open = false;
    const update = () => {
      if (width !== window.innerWidth) {
        width = window.innerWidth;
        fullHeight = Math.max(window.innerHeight, viewport.height);
      }
      fullHeight = Math.max(fullHeight, viewport.height);
      const focused = document.activeElement;
      const editing =
        focused instanceof HTMLElement &&
        (focused.matches('textarea, input:not([readonly]):not([disabled])') ||
          focused.isContentEditable);
      // Ignore browser toolbar changes and pinch zoom. Keep actions hidden
      // through blur until the keyboard has actually finished closing.
      open =
        viewport.scale === 1 &&
        fullHeight - viewport.height > Math.max(150, fullHeight * 0.2) &&
        (editing || open);
      setKeyboardOpen(open);
    };

    viewport.addEventListener('resize', update);
    window.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    update();
    return () => {
      viewport.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);

  return keyboardOpen;
}
