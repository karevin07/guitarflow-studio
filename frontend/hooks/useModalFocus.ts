import { useEffect, useRef } from 'react';

/** Keep keyboard focus in a modal and return it to the triggering control. */
export const useModalFocus = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = ref.current;
    if (!root) return;
    const controls = () => [...root.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]')].filter(element => element.getClientRects().length > 0);
    (root.querySelector<HTMLElement>('[autofocus]') ?? controls()[0])?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const elements = controls();
      const first = elements[0]; const last = elements[elements.length - 1];
      if (!first) { event.preventDefault(); root.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    root.addEventListener('keydown', onKeyDown);
    return () => { root.removeEventListener('keydown', onKeyDown); if (previous?.isConnected) previous.focus(); };
  }, []);
  return ref;
};
