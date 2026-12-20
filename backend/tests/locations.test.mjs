// Offline tests for the WinterAidLocations read-only Lambda.
//
// Run with:
//   node --import ./backend/tests/register.mjs --test backend/tests/locations.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { handler } from '../lambdas/locations/index.mjs';
import {
  __resetStub,
  __setScanBehavior,
  __stubState,
} from './stubs/lib-dynamodb.mjs';

function reset() {
  __resetStub();
}

test('GET /shelters (REST v1) returns shelters with CORS headers', async () => {
  reset();
  __setScanBehavior(async () => ({
    Items: [
      {
        shelterId: 'SH101',
        name: 'Shivajinagar Night Shelter',
        latitude: 18.5314,
        longitude: 73.8446,
        isDemoData: true,
      },
    ],
  }));

  const res = await handler({ httpMethod: 'GET', path: '/shelters' });
  const body = JSON.parse(res.body);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(res.headers['Access-Control-Allow-Methods'], 'GET,OPTIONS');
  assert.equal(res.headers['Access-Control-Allow-Headers'], 'Content-Type,Authorization');
  assert.equal(body.success, true);
  assert.equal(body.count, 1);
  assert.equal(body.shelters[0].shelterId, 'SH101');
  assert.equal(__stubState().lastScanCommand.input.TableName, 'WinterAidShelters');
});

test('GET /centers (HTTP API v2) returns centers', async () => {
  reset();
  __setScanBehavior(async () => ({
    Items: [
      {
        centerId: 'C101',
        name: 'Shivajinagar Central Hub',
        latitude: 18.5308,
        longitude: 73.8475,
        isDemoData: true,
      },
    ],
  }));

  const res = await handler({
    requestContext: { http: { method: 'GET' } },
    rawPath: '/centers',
  });
  const body = JSON.parse(res.body);

  assert.equal(res.statusCode, 200);
  assert.equal(body.success, true);
  assert.equal(body.count, 1);
  assert.equal(body.centers[0].centerId, 'C101');
  assert.equal(__stubState().lastScanCommand.input.TableName, 'WinterAidCenters');
});

test('GET /shelters paginates across LastEvaluatedKey pages', async () => {
  reset();
  let page = 0;
  __setScanBehavior(async (command) => {
    page += 1;
    if (page === 1) {
      assert.equal(command.input.ExclusiveStartKey, undefined);
      return {
        Items: [{ shelterId: 'SH101' }],
        LastEvaluatedKey: { shelterId: 'SH101' },
      };
    }
    assert.deepEqual(command.input.ExclusiveStartKey, { shelterId: 'SH101' });
    return {
      Items: [{ shelterId: 'SH102' }],
    };
  });

  const res = await handler({ httpMethod: 'GET', path: '/shelters' });
  const body = JSON.parse(res.body);

  assert.equal(res.statusCode, 200);
  assert.equal(body.count, 2);
  assert.deepEqual(
    body.shelters.map((s) => s.shelterId),
    ['SH101', 'SH102'],
  );
  assert.equal(__stubState().scanCalls, 2);
});

test('empty table returns 200 with count 0 and empty array', async () => {
  reset();
  __setScanBehavior(async () => ({ Items: [] }));

  const res = await handler({ httpMethod: 'GET', path: '/centers' });
  const body = JSON.parse(res.body);

  assert.equal(res.statusCode, 200);
  assert.equal(body.success, true);
  assert.equal(body.count, 0);
  assert.deepEqual(body.centers, []);
});

test('OPTIONS preflight returns 204 with CORS headers for v1 and v2', async () => {
  reset();
  for (const evt of [
    { httpMethod: 'OPTIONS', path: '/shelters' },
    { requestContext: { http: { method: 'OPTIONS' } }, rawPath: '/centers' },
  ]) {
    const res = await handler(evt);
    assert.equal(res.statusCode, 204);
    assert.equal(res.body, '');
    assert.equal(res.headers['Access-Control-Allow-Origin'], '*');
    assert.equal(res.headers['Access-Control-Allow-Methods'], 'GET,OPTIONS');
    assert.equal(res.headers['Access-Control-Allow-Headers'], 'Content-Type,Authorization');
  }
  assert.equal(__stubState().scanCalls, 0);
});

test('unsupported method returns 405', async () => {
  reset();
  const res = await handler({ httpMethod: 'POST', path: '/shelters' });
  assert.equal(res.statusCode, 405);
  assert.equal(JSON.parse(res.body).success, false);
});

test('unknown route returns 404', async () => {
  reset();
  const res = await handler({ httpMethod: 'GET', path: '/unknown' });
  assert.equal(res.statusCode, 404);
  assert.equal(JSON.parse(res.body).success, false);
});

test('unexpected error returns 500 without leaking internal details', async () => {
  reset();
  __setScanBehavior(async () => {
    throw new Error('internal dynamo secret');
  });

  const res = await handler({ httpMethod: 'GET', path: '/shelters' });
  const body = JSON.parse(res.body);
  assert.equal(res.statusCode, 500);
  assert.equal(body.success, false);
  assert.equal(body.message, 'Unable to load location data');
  assert.equal(JSON.stringify(body).includes('internal dynamo secret'), false);
});
