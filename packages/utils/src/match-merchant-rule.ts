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
): CompiledMerchantRule<T> => ({
  rule,
  regex:
    rule.matchType === 'regex' ? tryCompileMerchantRegex(rule.pattern) : null,
});

/** Case-insensitive merchant-rule match against a description. */
export const matchesCompiledMerchantRule = <T extends MerchantRuleMatchInput>(
  description: string,
  compiled: CompiledMerchantRule<T>
): boolean => {
  const haystack = description.trim();
  if (!haystack) return false;

  const { rule } = compiled;
  const pattern = rule.pattern.trim();
  if (!pattern) return false;

  const upperHaystack = haystack.toUpperCase();
  const upperPattern = pattern.toUpperCase();

  switch (rule.matchType) {
    case 'exact':
      return upperHaystack === upperPattern;
    case 'contains':
      return upperHaystack.includes(upperPattern);
    case 'starts_with':
      return upperHaystack.startsWith(upperPattern);
    case 'ends_with':
      return upperHaystack.endsWith(upperPattern);
    case 'regex': {
      if (haystack.length > MERCHANT_REGEX_MAX_HAYSTACK_LENGTH) return false;
      if (!compiled.regex) return false;
      return compiled.regex.test(haystack);
    }
    default:
      return false;
  }
};

/** Case-insensitive merchant-rule match against a description. */
export const matchesMerchantRule = (
  description: string,
  rule: MerchantRuleMatchInput
): boolean =>
  matchesCompiledMerchantRule(description, compileMerchantRule(rule));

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
  for (const compiledRule of compiledRules) {
    if (matchesCompiledMerchantRule(description, compiledRule)) {
      return compiledRule.rule;
    }
  }
  return null;
};
