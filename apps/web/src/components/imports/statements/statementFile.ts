import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from '@ploutizo/types';
import { getApiErrorCode } from '@/lib/queryClient';

const DOWNLOAD_CSV =
  "On your bank's site, look for Download or Export and pick CSV.";

const TOO_LARGE = `This is over the limit of ${MAX_IMPORT_BYTES / 1024} KB or ${MAX_IMPORT_ROWS.toLocaleString('en-CA')} lines. Download fewer months at a time.`;
const EMPTY = "There's nothing in this file. Download it from your bank again.";
const DAMAGED = "Couldn't read this file. Download it from your bank again.";
export const NOT_A_STATEMENT =
  "No dates or amounts in this file, so it isn't a statement.";

const hasExtension = (file: File, extension: string) =>
  file.name.toLowerCase().endsWith(extension);

/** Why a file can't be a statement, told without uploading it. */
export const statementFileProblem = async (
  file: File
): Promise<string | null> => {
  if (file.type === 'application/pdf' || hasExtension(file, '.pdf')) {
    return `This is a PDF. ${DOWNLOAD_CSV}`;
  }
  if (!hasExtension(file, '.csv') && file.type !== 'text/csv') {
    return `This isn't a CSV. ${DOWNLOAD_CSV}`;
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

/** "4 KB", never "0 KB". */
export const formatFileSize = (bytes: number) =>
  `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('en-CA')} KB`;
