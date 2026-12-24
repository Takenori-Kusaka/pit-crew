import { test } from 'node:test';
import assert from 'node:assert/strict';
import { total, itemCount } from '../src/cart.js';

const lines = (n, price = 100) => Array.from({ length: n }, () => ({ price, qty: 1 }));

test('total without discount', () => {
  assert.equal(total([{ price: 100, qty: 2 }, { price: 50, qty: 1 }]), 250);
});

test('total with a customer discount: applied once', () => {
  assert.equal(total([{ price: 1000, qty: 1 }], 0.1), 900);
});

test('F-07 AC-1: 10 lines or more get the 5% bulk discount', () => {
  assert.equal(total(lines(10)), 950);
});

test('F-07 AC-2: 9 lines get no bulk discount', () => {
  assert.equal(total(lines(9)), 900);
});

test('F-07 AC-3: the bulk discount and the customer discount are each applied once', () => {
  assert.equal(total(lines(10), 0.1), 855);
});

test('item count', () => {
  assert.equal(itemCount([{ price: 1, qty: 3 }, { price: 1, qty: 2 }]), 5);
});
