import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ZONES, normalizeZone } from '../src/zones.js';

test('an area that is not listed is standard', () => {
  assert.equal(normalizeZone('東京'), 'standard');
});

test('the mountains and the islands are remote', () => {
  assert.equal(normalizeZone('山間部'), 'remote');
  assert.equal(normalizeZone('離島'), 'remote');
  assert.equal(normalizeZone('沖縄'), 'remote');
});

test('every zone the function returns is in the list', () => {
  for (const area of ['東京', '山間部', '離島', '沖縄']) assert.ok(ZONES.includes(normalizeZone(area)));
});
