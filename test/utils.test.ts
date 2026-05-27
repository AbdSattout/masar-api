import { describe, expect, it } from 'bun:test';
import { normalizeSlug, parseBoolean, parseOptions } from '../src/db/utils';

describe('db utils', () => {
  it('normalizes slugs', () => {
    expect(normalizeSlug('Hello World')).toBe('hello-world');
    expect(normalizeSlug('  Café ')).toBe('cafe');
    expect(normalizeSlug('---')).toBe('item');
    expect(normalizeSlug('A/B\u00e9 C')).toBe('a-be-c');
  });

  it('parses booleans from numbers', () => {
    expect(parseBoolean(1)).toBe(true);
    expect(parseBoolean(0)).toBe(false);
    expect(parseBoolean(2)).toBe(false);
  });

  it('parses JSON options', () => {
    expect(parseOptions(JSON.stringify(['a', 'b']))).toEqual(['a', 'b']);
  });
});
