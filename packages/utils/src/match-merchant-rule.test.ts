import { describe, expect, it } from 'vitest';
import {
  isValidMerchantRegexPattern,
  matchesMerchantRule,
} from './match-merchant-rule';

describe('isValidMerchantRegexPattern', () => {
  it('accepts syntactically valid patterns within length cap', () => {
    expect(isValidMerchantRegexPattern('amazon')).toBe(true);
    expect(isValidMerchantRegexPattern('(a+){2,}$')).toBe(true);
    expect(isValidMerchantRegexPattern('^(a|aa)+$')).toBe(true);
  });

  it('rejects empty, overlong, and invalid syntax', () => {
    expect(isValidMerchantRegexPattern('')).toBe(false);
    expect(isValidMerchantRegexPattern('a'.repeat(121))).toBe(false);
    expect(isValidMerchantRegexPattern('(')).toBe(false);
  });
});

describe('matchesMerchantRule — regex via RE2', () => {
  it('matches without catastrophic backtracking on near-miss input', () => {
    const start = performance.now();
    const matched = matchesMerchantRule('a'.repeat(30) + 'b', {
      matchType: 'regex',
      pattern: '(a+){2,}$',
    });
    const elapsed = performance.now() - start;

    expect(matched).toBe(false);
    expect(elapsed).toBeLessThan(100);
  });

  it('matches simple regex patterns', () => {
    expect(
      matchesMerchantRule('AMAZON MARKETPLACE', {
        matchType: 'regex',
        pattern: 'amazon',
      })
    ).toBe(true);
  });

  it('supports non-regex match types unchanged', () => {
    expect(
      matchesMerchantRule('STARBUCKS', {
        matchType: 'contains',
        pattern: 'star',
      })
    ).toBe(true);
  });

  it('matches a whitespace-trimmed pattern', () => {
    expect(
      matchesMerchantRule('AMAZON MARKETPLACE', {
        matchType: 'regex',
        pattern: '  amazon  ',
      })
    ).toBe(true);
  });

  it('matches a whitespace-trimmed description', () => {
    expect(
      matchesMerchantRule('  AMAZON MARKETPLACE  ', {
        matchType: 'regex',
        pattern: 'amazon',
      })
    ).toBe(true);
  });

  it('matches a pattern at the 120 character cap', () => {
    const pattern = 'a'.repeat(120);
    expect(matchesMerchantRule(pattern, { matchType: 'regex', pattern })).toBe(
      true
    );
  });

  it('never matches a pattern over the 120 character cap', () => {
    const pattern = 'a'.repeat(121);
    expect(matchesMerchantRule(pattern, { matchType: 'regex', pattern })).toBe(
      false
    );
  });

  it('never matches an invalid regex pattern and does not throw', () => {
    const rule = { matchType: 'regex' as const, pattern: '(' };
    expect(() =>
      matchesMerchantRule('AMAZON (MARKETPLACE)', rule)
    ).not.toThrow();
    expect(matchesMerchantRule('AMAZON (MARKETPLACE)', rule)).toBe(false);
  });

  it('evaluates a regex against a haystack at the 256 character cap', () => {
    expect(
      matchesMerchantRule('a'.repeat(256), {
        matchType: 'regex',
        pattern: '^a+$',
      })
    ).toBe(true);
  });

  it('never matches a regex when the haystack exceeds 256 characters', () => {
    expect(
      matchesMerchantRule('a'.repeat(257), {
        matchType: 'regex',
        pattern: '^a+$',
      })
    ).toBe(false);
  });

  it('never matches an empty or whitespace-only description', () => {
    expect(
      matchesMerchantRule('', { matchType: 'regex', pattern: 'amazon' })
    ).toBe(false);
    expect(
      matchesMerchantRule('   ', { matchType: 'regex', pattern: 'amazon' })
    ).toBe(false);
    expect(
      matchesMerchantRule('', { matchType: 'contains', pattern: 'amazon' })
    ).toBe(false);
    expect(
      matchesMerchantRule('   ', { matchType: 'contains', pattern: 'amazon' })
    ).toBe(false);
  });
});
