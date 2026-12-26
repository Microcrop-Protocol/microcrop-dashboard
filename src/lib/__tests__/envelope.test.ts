/**
 * The contract the eight copies disagreed about. Three unwrapped only `data`, two added
 * `items` and `results`, three added `plots` — so `{ items: [...] }` rendered on some pages
 * and came back empty on others. These cases pin the single answer.
 */
import { describe, expect, it } from 'vitest';
import { toArray } from '@/lib/api/envelope';

describe('toArray', () => {
  it('passes a bare array through', () => {
    expect(toArray<number>([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it.each(['data', 'items', 'results', 'plots'])(
    'unwraps an array under %s — the key the variants disagreed about',
    (key) => {
      expect(toArray<number>({ [key]: [1, 2] })).toEqual([1, 2]);
    },
  );

  it('prefers data when an envelope carries more than one key', () => {
    expect(toArray<string>({ data: ['a'], items: ['b'] })).toEqual(['a']);
  });

  it('returns an empty array for an envelope whose key is not an array', () => {
    expect(toArray({ data: { total: 0 } })).toEqual([]);
    expect(toArray({ data: null })).toEqual([]);
  });

  it('returns an empty array for absent, primitive and unrecognised input', () => {
    expect(toArray(undefined)).toEqual([]);
    expect(toArray(null)).toEqual([]);
    expect(toArray('nope')).toEqual([]);
    expect(toArray(42)).toEqual([]);
    expect(toArray({ total: 3 })).toEqual([]);
  });

  it('keeps an empty list distinct from nothing at the call site', () => {
    // Both render as "no rows"; the function does not claim to tell them apart.
    expect(toArray({ data: [] })).toEqual([]);
    expect(toArray({})).toEqual([]);
  });
});
