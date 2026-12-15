import { describe, expect, it } from 'vitest';
import {
  MERCHANT_REGEX_MAX_HAYSTACK_LENGTH,
  MERCHANT_REGEX_MAX_PATTERN_LENGTH,
  compileMerchantRule,
  isValidMerchantRegexPattern,
  matchesCompiledMerchantRule,
} from './match-merchant-rule';
import type { MerchantRuleMatchInput } from './match-merchant-rule';

const matchesCompiledRule = (
  description: string,
  rule: MerchantRuleMatchInput
): boolean =>
  matchesCompiledMerchantRule(description, compileMerchantRule(rule));

describe('isValidMerchantRegexPattern', () => {
  it('accepts syntactically valid patterns within length cap', () => {
    expect(isValidMerchantRegexPattern('amazon')).toBe(true);
    expect(isValidMerchantRegexPattern('(a+){2,}$')).toBe(true);
    expect(isValidMerchantRegexPattern('^(a|aa)+$')).toBe(true);
  });

  it('rejects empty, overlong, and invalid syntax', () => {
    expect(isValidMerchantRegexPattern('')).toBe(false);
    expect(
      isValidMerchantRegexPattern(
        'a'.repeat(MERCHANT_REGEX_MAX_PATTERN_LENGTH + 1)
      )
    ).toBe(false);
    expect(isValidMerchantRegexPattern('(')).toBe(false);
  });
});

describe('matchesCompiledMerchantRule — regex via RE2', () => {
  it('matches without catastrophic backtracking on near-miss input', () => {
    const start = performance.now();
    const matched = matchesCompiledRule('a'.repeat(30) + 'b', {
      matchType: 'regex',
      pattern: '(a+){2,}$',
    });
    const elapsed = performance.now() - start;

    expect(matched).toBe(false);
    expect(elapsed).toBeLessThan(100);
  });

  it('matches simple regex patterns', () => {
    expect(
      matchesCompiledRule('AMAZON MARKETPLACE', {
        matchType: 'regex',
        pattern: 'amazon',
      })
    ).toBe(true);
  });

  it('supports non-regex match types unchanged', () => {
    expect(
      matchesCompiledRule('STARBUCKS', {
        matchType: 'contains',
        pattern: 'star',
      })
    ).toBe(true);
  });

  it('matches a whitespace-trimmed pattern', () => {
    expect(
      matchesCompiledRule('AMAZON MARKETPLACE', {
        matchType: 'regex',
        pattern: '  amazon  ',
      })
    ).toBe(true);
  });

  it('matches a whitespace-trimmed description', () => {
    expect(
      matchesCompiledRule('  AMAZON MARKETPLACE  ', {
        matchType: 'regex',
        pattern: 'amazon',
      })
    ).toBe(true);
  });

  it('matches a pattern at the 120 character cap', () => {
    const pattern = 'a'.repeat(MERCHANT_REGEX_MAX_PATTERN_LENGTH);
    expect(matchesCompiledRule(pattern, { matchType: 'regex', pattern })).toBe(
      true
    );
  });

  it('never matches a pattern over the 120 character cap', () => {
    const pattern = 'a'.repeat(MERCHANT_REGEX_MAX_PATTERN_LENGTH + 1);
    expect(matchesCompiledRule(pattern, { matchType: 'regex', pattern })).toBe(
      false
    );
  });

  it('never matches an invalid regex pattern and does not throw', () => {
    const rule = { matchType: 'regex' as const, pattern: '(' };
    expect(() =>
      matchesCompiledRule('AMAZON (MARKETPLACE)', rule)
    ).not.toThrow();
    expect(matchesCompiledRule('AMAZON (MARKETPLACE)', rule)).toBe(false);
  });

  it('evaluates a regex against a haystack at the 256 character cap', () => {
    expect(
      matchesCompiledRule('a'.repeat(MERCHANT_REGEX_MAX_HAYSTACK_LENGTH), {
        matchType: 'regex',
        pattern: '^a+$',
      })
    ).toBe(true);
  });

  it('never matches a regex when the haystack exceeds 256 characters', () => {
    expect(
      matchesCompiledRule('a'.repeat(MERCHANT_REGEX_MAX_HAYSTACK_LENGTH + 1), {
        matchType: 'regex',
        pattern: '^a+$',
      })
    ).toBe(false);
  });

  it('never matches an empty or whitespace-only description', () => {
    expect(
      matchesCompiledRule('', { matchType: 'regex', pattern: 'amazon' })
    ).toBe(false);
    expect(
      matchesCompiledRule('   ', { matchType: 'regex', pattern: 'amazon' })
    ).toBe(false);
    expect(
      matchesCompiledRule('', { matchType: 'contains', pattern: 'amazon' })
    ).toBe(false);
    expect(
      matchesCompiledRule('   ', { matchType: 'contains', pattern: 'amazon' })
    ).toBe(false);
  });

  it('never matches a whitespace-only pattern', () => {
    expect(
      matchesCompiledRule('AMAZON MARKETPLACE', {
        matchType: 'regex',
        pattern: '   ',
      })
    ).toBe(false);
    expect(
      matchesCompiledRule('AMAZON MARKETPLACE', {
        matchType: 'contains',
        pattern: '   ',
      })
    ).toBe(false);
  });
});
