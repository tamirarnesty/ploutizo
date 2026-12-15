import { useEffect } from 'react';
import type { RefObject } from 'react';

type DirtyForm = { state: { isDefaultValue: boolean } };

export const useRegisterDirtyRef = (
  dirtyRef: RefObject<() => boolean> | undefined,
  form: DirtyForm
): void => {
  useEffect(() => {
    if (!dirtyRef) return;
    // Compare to default values, not isDirty — programmatic sync can mark
    // the form dirty while values still match defaults. The identity guard
    // stops an unmounting form from clearing a remounted form's getter.
    const registered = () => !form.state.isDefaultValue;
    dirtyRef.current = registered;
    return () => {
      if (dirtyRef.current === registered) {
        dirtyRef.current = () => false;
      }
    };
  }, [dirtyRef, form]);
};
