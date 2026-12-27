import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';

type FieldContextValue = {
  isInvalid: boolean;
  /** Ids of the help text and error on screen, in the order they appeared. */
  messageIds: readonly string[];
  addMessage: (id: string) => () => void;
};

/** Ties the messages in a `Field` to its control. */
export const FieldContext = createContext<FieldContextValue | null>(null);

export const useFieldContextValue = (isInvalid: boolean): FieldContextValue => {
  const [messageIds, setMessageIds] = useState<readonly string[]>([]);

  const addMessage = useCallback((id: string) => {
    setMessageIds((ids) => [...ids, id]);
    return () => setMessageIds((ids) => ids.filter((item) => item !== id));
  }, []);

  return useMemo(
    () => ({ isInvalid, messageIds, addMessage }),
    [isInvalid, messageIds, addMessage]
  );
};

/** The id for a message that describes the surrounding field while it shows. */
export const useFieldMessageId = (
  idProp: string | undefined,
  isShown = true
): string => {
  const generatedId = useId();
  const id = idProp ?? generatedId;
  const addMessage = useContext(FieldContext)?.addMessage;

  useLayoutEffect(() => {
    if (isShown) return addMessage?.(id);
  }, [addMessage, id, isShown]);

  return id;
};

/** `aria-describedby` for a control: its own, then the surrounding field's messages. */
export const useFieldDescribedBy = (own?: string): string | undefined => {
  const messageIds = useContext(FieldContext)?.messageIds ?? [];
  return [own, ...messageIds].filter(Boolean).join(' ') || undefined;
};

type FieldControlProps = {
  'aria-describedby'?: string;
  'aria-invalid'?: React.AriaAttributes['aria-invalid'];
};

/** What a control in a `Field` takes from it. The control's own props win. */
export const useFieldControl = (props: FieldControlProps) => {
  const isInvalid = useContext(FieldContext)?.isInvalid;
  return {
    'aria-describedby': useFieldDescribedBy(props['aria-describedby']),
    'aria-invalid': props['aria-invalid'] ?? (isInvalid || undefined),
  };
};
