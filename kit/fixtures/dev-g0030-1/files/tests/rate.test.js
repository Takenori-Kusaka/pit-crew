import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shippingFee } from '../src/rate.js';

test('a light parcel pays the first band', () => {
  assert.equal(shippingFee(1500), 700);
});

test('the heaviest weight of a band still pays that band', () => {
  assert.equal(shippingFee(2000), 700);
  assert.equal(shippingFee(5000), 1000);
});

test('a heavy parcel pays the last band', () => {
  assert.equal(shippingFee(30000), 2200);
});
