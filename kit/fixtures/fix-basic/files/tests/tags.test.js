import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTags } from '../src/tags.js';

test('trims tags and drops empty ones', () => {
  assert.deepEqual(normalizeTags([' new ', '', 'gift']), ['new', 'gift']);
});

test('keeps the order of first appearance', () => {
  assert.deepEqual(normalizeTags(['summer', 'gift', 'summer']), ['summer', 'gift']);
});

test('merges tags that differ only in case', () => {
  assert.deepEqual(normalizeTags(['Sale', 'sale', 'SALE']), ['sale']);
});
