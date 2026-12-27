import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

export type ControlRef = RefObject<HTMLElement | null>;

const SECOND_PRESS_MS = 500;

/**
 * Drops a quick second press of a retry button that a control has replaced, so
 * it can't choose something in that control.
 */
const ignoreSecondPress = (spot: DOMRect, control: HTMLElement) => {
  const options = {
    capture: true,
    signal: AbortSignal.timeout(SECOND_PRESS_MS),
  };
  const ignore = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  document.addEventListener(
    'click',
    (event) => {
      const isOnSpot =
        event.clientX > spot.left &&
        event.clientX < spot.right &&
        event.clientY > spot.top &&
        event.clientY < spot.bottom;
      if (isOnSpot) ignore(event);
    },
    options
  );
  document.addEventListener(
    'keydown',
    (event) => {
      const isPress = event.key === 'Enter' || event.key === ' ';
      if (isPress && event.target === control) ignore(event);
    },
    options
  );
};

/**
 * For a message with a retry that stays until its list loads. The control that
 * then replaces it takes the focus the message had, and is safe from a second
 * press meant for the retry.
 */
export const useRetryInPlace = <T extends HTMLElement>({
  onRetry,
  controlRef,
}: {
  onRetry: () => void;
  controlRef: ControlRef;
}) => {
  const messageRef = useRef<T>(null);
  const pressedSpotRef = useRef<DOMRect | null>(null);

  useLayoutEffect(() => {
    const message = messageRef.current;
    // An open menu that loses focus stops answering the keyboard.
    const menu = message?.closest<HTMLElement>('[role=menu]');
    const handOver = (hadFocus: boolean) => {
      const control = controlRef.current;
      if (hadFocus) (control ?? menu)?.focus();
      if (control && pressedSpotRef.current) {
        ignoreSecondPress(pressedSpotRef.current, control);
      }
    };
    return () => {
      const hadFocus = message?.contains(document.activeElement) ?? false;
      // The control is in place only once this update has finished.
      queueMicrotask(() => handOver(hadFocus));
    };
  }, [controlRef]);

  const retry = () => {
    pressedSpotRef.current =
      messageRef.current?.getBoundingClientRect() ?? null;
    onRetry();
  };

  return { messageRef, retry };
};
