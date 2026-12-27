import { useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';

const INVALID_FIELD = '[data-slot="field"][data-invalid="true"]';
/** A toggle group, or what stands in for a control: a link or "Try again". */
const FOCUSABLE = 'button:enabled, a[href]';

/** Moves focus to the first field with a problem, for when Save finds some. */
export const useFocusFirstInvalidField = () => {
  const formRef = useRef<HTMLFormElement>(null);

  const focusFirstInvalidField = useCallback(() => {
    // Draws the messages, which mark the fields that have them.
    flushSync(() => undefined);
    const fields =
      formRef.current?.querySelectorAll<HTMLElement>(INVALID_FIELD) ?? [];
    for (const field of fields) {
      const control =
        field.querySelector<HTMLElement>('[aria-invalid="true"]:enabled') ??
        field.querySelector<HTMLElement>(FOCUSABLE);
      if (!control) continue;
      control.focus();
      // Focus only brings the control into view. This brings its label and message.
      field.scrollIntoView({ block: 'nearest' });
      return;
    }
  }, []);

  return { formRef, focusFirstInvalidField };
};
