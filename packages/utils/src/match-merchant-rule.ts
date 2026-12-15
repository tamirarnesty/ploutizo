import { RE2JS } from 're2js';
import type { MerchantMatchType } from '@ploutizo/types';

export interface MerchantRuleMatchInput {
  pattern: string;
  matchType: MerchantMatchType;
}

export const MERCHANT_REGEX_MAX_PATTERN_LENGTH = 120;
export const MERCHANT_REGEX_MAX_HAYSTACK_LENGTH = 256;

const CASE_INSENSITIVE = RE2JS.CASE_INSENSITIVE;

export interface CompiledMerchantRule<T extends MerchantRuleMatchInput> {
  rule: T;
  pattern: string;
  patternUpper: string;
  matchType: MerchantMatchType;
  regex: RE2JS | null;
}

const tryCompileMerchantRegex = (pattern: string): RE2JS | null => {
  const trimmed = pattern.trim();
  if (!trimmed || trimmed.length > MERCHANT_REGEX_MAX_PATTERN_LENGTH) {
    return null;
  }
  try {
    return RE2JS.compile(trimmed, CASE_INSENSITIVE);
  } catch {
    return null;
  }
};

/**
 * Syntax + length validation for tenant regex merchant rules.
 * Matching uses RE2JS (linear time) — no heuristic backtracking guards.
 */
export const isValidMerchantRegexPattern = (pattern: string): boolean =>
  tryCompileMerchantRegex(pattern) !== null;

export const compileMerchantRule = <T extends MerchantRuleMatchInput>(
  rule: T
): CompiledMerchantRule<T> => {
  const pattern = rule.pattern.trim();
  return {
    rule,
    pattern,
    patternUpper: pattern.toUpperCase(),
    matchType: rule.matchType,
    regex: rule.matchType === 'regex' ? tryCompileMerchantRegex(pattern) : null,
  };
};

const matchesCompiledWithHaystack = (
  haystack: string,
  haystackUpper: string,
  compiled: CompiledMerchantRule<MerchantRuleMatchInput>
): boolean => {
  if (!haystack || !compiled.pattern) return false;

  switch (compiled.matchType) {
    case 'exact':
      return haystackUpper === compiled.patternUpper;
    case 'contains':
      return haystackUpper.includes(compiled.patternUpper);
    case 'starts_with':
      return haystackUpper.startsWith(compiled.patternUpper);
    case 'ends_with':
      return haystackUpper.endsWith(compiled.patternUpper);
    case 'regex': {
      if (haystack.length > MERCHANT_REGEX_MAX_HAYSTACK_LENGTH) return false;
      return compiled.regex !== null && compiled.regex.test(haystack);
    }
    default:
      return false;
  }
};

/** Case-insensitive merchant-rule match against a description. */
export const matchesCompiledMerchantRule = (
  description: string,
  compiled: CompiledMerchantRule<MerchantRuleMatchInput>
): boolean => {
  const haystack = description.trim();
  return matchesCompiledWithHaystack(
    haystack,
    haystack.toUpperCase(),
    compiled
  );
};

/**
 * First match wins. Compiled rules must already be ordered by ascending
 * priority. Returns the original rule.
 */
export const findMatchingCompiledMerchantRule = <
  T extends MerchantRuleMatchInput,
>(
  description: string,
  compiledRules: readonly CompiledMerchantRule<T>[]
): T | null => {
  const haystack = description.trim();
  if (!haystack) return null;
  const haystackUpper = haystack.toUpperCase();
  for (const compiledRule of compiledRules) {
    if (matchesCompiledWithHaystack(haystack, haystackUpper, compiledRule)) {
      return compiledRule.rule;
    }
  }
  return null;
};
