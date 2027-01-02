import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from '@ploutizo/types';
import { getApiErrorCode } from '@/lib/queryClient';

const TOO_LARGE = `This file is over the limit of ${MAX_IMPORT_BYTES / 1024} KB or ${MAX_IMPORT_ROWS.toLocaleString('en-CA')} lines. Export fewer months at a time.`;
const EMPTY = 'This file has no transactions. Export it from your bank again.';
const DAMAGED = "Couldn't read this file. Export it from your bank again.";
export const NOT_A_STATEMENT =
  "Couldn't find dates and amounts in this file. Export a card statement from your bank.";

const hasExtension = (file: File, extension: string) =>
  file.name.toLowerCase().endsWith(extension);

/** Why a file can't be a statement, told without uploading it. */
export const statementFileProblem = async (
  file: File
): Promise<string | null> => {
  if (file.type === 'application/pdf' || hasExtension(file, '.pdf')) {
    return 'This file is a PDF. Export a CSV from your bank instead.';
  }
  if (!hasExtension(file, '.csv') && file.type !== 'text/csv') {
    return "This file isn't a CSV. Export one from your bank instead.";
  }
  if (file.size > MAX_IMPORT_BYTES) return TOO_LARGE;
  return (await file.text()).trim() === '' ? EMPTY : null;
};

/** The same, as the server tells it. Undefined when trying again may work. */
export const statementErrorProblem = (error: unknown): string | undefined => {
  switch (getApiErrorCode(error)) {
    case 'IMPORT_FILE_EMPTY':
      return EMPTY;
    case 'IMPORT_FILE_TOO_LARGE':
      return TOO_LARGE;
    case 'IMPORT_FILE_CORRUPT':
      return DAMAGED;
    case 'IMPORT_FILE_UNRECOGNIZED':
      return NOT_A_STATEMENT;
    default:
      return undefined;
  }
};

/** True when the request may not have got through, so sending again can help. */
export const isConnectionDrop = (error: unknown) =>
  error instanceof TypeError || !navigator.onLine;
