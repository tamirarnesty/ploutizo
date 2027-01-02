import {
  MAPPING_REQUIRED_SAMPLE_ROW_COUNT,
  MAX_IMPORT_ROWS,
} from '@ploutizo/types';
import type { ImportContentSelection } from '@ploutizo/types';
import type { ImportUploadMappingRequired } from '@ploutizo/validators';
import { coerceImportRows } from './coerce';
import { buildCustomMappingNormalizer } from './normalizers/custom-mapping';
import {
  findAutoDetectableProfiles,
  findMatchingProfiles,
  readCardLastFours,
  resolveSelectedProfile,
} from './normalizers/registry';
import { hasDatesAndAmounts, readCsvUpload } from './read';
import type { CsvUpload, ParseImportUploadResult, ParsedImport } from './types';
import { DomainError } from '@/lib/errors';

export type {
  ParseImportUploadResult,
  ParsedImport,
  ParsedImportRow,
} from './types';

const toMappingRequired = (upload: CsvUpload): ImportUploadMappingRequired => {
  const candidates = findMatchingProfiles(upload).filter(
    (profile) => profile.profileId !== 'internal'
  );
  const dataRecords = upload.hasHeaderRow
    ? upload.records.slice(1)
    : upload.records;

  return {
    kind: 'mapping_required',
    candidateProfileIds: candidates.map((profile) => profile.profileId),
    columns: upload.headers,
    sampleRows: dataRecords
      .slice(0, MAPPING_REQUIRED_SAMPLE_ROW_COUNT)
      .map((record) => record.cells),
  };
};

/**
 * Parse and normalize a CSV upload.
 * When `selection` is omitted, auto-detects a single matching profile or
 * returns `mapping_required` for the caller to prompt the member.
 */
export const parseImportUpload = (
  content: string,
  selection?: ImportContentSelection
): ParseImportUploadResult => {
  const upload = readCsvUpload(content);

  let resolvedSelection = selection;
  if (!resolvedSelection) {
    const autoMatches = findAutoDetectableProfiles(upload);
    if (autoMatches.length === 1) {
      resolvedSelection = {
        kind: 'profile',
        profileId: autoMatches[0].profileId,
      };
    } else if (autoMatches.length > 1) {
      return toMappingRequired(upload);
    } else {
      const hasCandidateProfiles = findMatchingProfiles(upload).some(
        (profile) => profile.profileId !== 'internal'
      );
      if (hasCandidateProfiles) {
        return toMappingRequired(upload);
      }
      if (upload.hasHeaderRow) {
        throw new DomainError(
          400,
          'The CSV format was not recognized.',
          'IMPORT_FILE_UNRECOGNIZED'
        );
      }
      return toMappingRequired(upload);
    }
  }

  const normalizer =
    resolvedSelection.kind === 'profile'
      ? resolveSelectedProfile(upload, resolvedSelection.profileId)
      : buildCustomMappingNormalizer(upload, resolvedSelection.mapping);

  const sourceRows = normalizer.normalize(upload);
  if (sourceRows.length > MAX_IMPORT_ROWS) {
    throw new DomainError(
      413,
      'The CSV file has too many rows. Upload 1,000 rows or fewer.',
      'IMPORT_FILE_TOO_LARGE'
    );
  }
  const rows = coerceImportRows(sourceRows, normalizer.parseDate);

  return {
    kind: 'parsed',
    contentProfileId:
      resolvedSelection.kind === 'profile' ? resolvedSelection.profileId : null,
    rowCount: rows.length,
    rows,
    cardLastFours:
      resolvedSelection.kind === 'profile'
        ? readCardLastFours(upload, resolvedSelection.profileId)
        : [],
  };
};

/**
 * Read a card statement whose layout is known, without asking anything. Says
 * why not when the layout is new, or the file is no statement at all.
 */
export const readStatement = (
  content: string
): ParsedImport | { kind: 'unknown_layout' | 'not_a_statement' } => {
  const upload = readCsvUpload(content);
  const profiles = findAutoDetectableProfiles(upload);
  if (profiles.length === 1) {
    const parsed = parseImportUpload(content, {
      kind: 'profile',
      profileId: profiles[0].profileId,
    });
    if (parsed.kind === 'parsed') return parsed;
  }
  return {
    kind: hasDatesAndAmounts(upload) ? 'unknown_layout' : 'not_a_statement',
  };
};
