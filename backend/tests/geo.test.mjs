// Offline unit tests for the pure Haversine distance utility.
//
// Run with:
//   node --test backend/tests/geo.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateDistanceKm,
  isValidCoordinates,
} from '../../src/utils/geo.js';

const C101 = { latitude: 18.5308, longitude: 73.8475 }; // Shivajinagar, Pune
const SH101 = { latitude: 18.5314, longitude: 73.8446 }; // Shivajinagar, Pune
const SH113 = { latitude: 18.6517, longitude: 73.7685 }; // Nigdi, PCMC

test('isValidCoordinates validates bounds and numeric types', () => {
  assert.equal(isValidCoordinates(C101), true);
  assert.equal(isValidCoordinates(null), false);
  assert.equal(isValidCoordinates({ latitude: '18.5', longitude: 73.8 }), false);
  assert.equal(isValidCoordinates({ latitude: 95, longitude: 73.8 }), false);
  assert.equal(isValidCoordinates({ latitude: 18.5, longitude: 181 }), false);
  assert.equal(isValidCoordinates({ latitude: Number.NaN, longitude: 73.8 }), false);
});

test('distance from a point to itself is 0', () => {
  assert.equal(calculateDistanceKm(C101, C101), 0);
});

test('distance between C101 and Pune/PCMC demo shelters is realistic and symmetric', () => {
  const shortDist = calculateDistanceKm(C101, SH101);
  assert.ok(shortDist > 0 && shortDist < 1, `expected <1 km, got ${shortDist}`);

  const pcmcDist = calculateDistanceKm(C101, SH113);
  assert.ok(
    pcmcDist > 14 && pcmcDist < 18,
    `expected ~15.8 km, got ${pcmcDist}`,
  );

  assert.equal(calculateDistanceKm(SH113, C101), pcmcDist);
});

test('missing or invalid coordinates return null instead of crashing', () => {
  assert.equal(calculateDistanceKm(C101, null), null);
  assert.equal(calculateDistanceKm(undefined, SH101), null);
  assert.equal(calculateDistanceKm(C101, { latitude: 18.5 }), null);
  assert.equal(calculateDistanceKm(C101, { latitude: -91, longitude: 73.8 }), null);
});
