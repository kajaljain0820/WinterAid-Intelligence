// Offline tests for the WinterAidClaimPickups Lambda.
//
// Run with the same loader registration as the commit suite:
//   node --import ./backend/tests/register.mjs --test backend/tests/claim-pickups.test.mjs
//
// The resolve hook routes the SDK imports to the shared offline stubs, so the
// real handler is exercised without any AWS client, credential, or network
// activity. Stub state is reset before every test.

import test from 'node:test';
import assert from 'node:assert/strict';

import { handler } from '../lambdas/claim-pickups/index.mjs';
import {
  __resetStub,
  __setScanBehavior,
  __setSendBehavior,
  __stubState,
} from './stubs/lib-dynamodb.mjs';

function canceled(reasons) {
  const error = new Error('transaction canceled');
  error.name = 'TransactionCanceledException';
  error.CancellationReasons = reasons;
  return error;
}

function reset() {
  __resetStub();
}

test('claim with missing volunteerId returns 400', async () => {
  reset();
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 400);
  assert.equal(body.success, false);
  assert.equal(body.message, 'allocationId and volunteerId are required');
  assert.equal(body.error, undefined);
  assert.equal(__stubState().sendCalls, 0);
});

test('claim writes a conditional claim and pickup status atomically', async () => {
  reset();
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    body: JSON.stringify({ allocationId: 'ALLOC-1', volunteerId: 'VOL-7' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 200);
  assert.equal(body.success, true);
  assert.equal(body.message, 'Pickup claimed successfully');
  assert.equal(body.allocationId, 'ALLOC-1');
  assert.equal(body.volunteerId, 'VOL-7');
  assert.equal(result.headers['Access-Control-Allow-Origin'], '*');

  assert.equal(__stubState().sendCalls, 1);
  const items = __stubState().lastCommand.input.TransactItems;
  assert.equal(items.length, 2);

  const put = items[0].Put;
  assert.equal(put.TableName, 'WinterAidPickupClaims');
  assert.equal(put.Item.allocationId, 'ALLOC-1');
  assert.equal(put.Item.volunteerId, 'VOL-7');
  assert.equal(put.Item.status, 'CLAIMED');
  assert.ok(put.Item.claimedAt);
  assert.equal(put.ConditionExpression, 'attribute_not_exists(allocationId)');

  const update = items[1].Update;
  assert.equal(update.TableName, 'WinterAidAllocations');
  assert.equal(update.Key.allocationId, 'ALLOC-1');
  assert.equal(update.ConditionExpression, '#status = :reserved');
  assert.equal(update.ExpressionAttributeValues[':picked'], 'PICKED_UP');
  assert.equal(update.ExpressionAttributeValues[':vol'], 'VOL-7');
  assert.equal(
    update.UpdateExpression,
    'SET #status = :picked, pickedUpBy = :vol, updatedAt = :now',
  );
});

test('duplicate claim by another volunteer returns 409', async () => {
  reset();
  __setSendBehavior(async () => {
    throw canceled([{ reason: 'ConditionalCheckFailed' }, { reason: 'None' }]);
  });
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    body: JSON.stringify({ allocationId: 'ALLOC-1', volunteerId: 'VOL-8' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 409);
  assert.equal(body.success, false);
  assert.equal(body.message, 'Pickup already claimed by another volunteer.');
  assert.equal(body.error, undefined);
});

test('claim of an unavailable allocation returns 409', async () => {
  reset();
  __setSendBehavior(async () => {
    throw canceled([{ reason: 'None' }, { reason: 'ConditionalCheckFailed' }]);
  });
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    body: JSON.stringify({ allocationId: 'ALLOC-1', volunteerId: 'VOL-7' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 409);
  assert.equal(body.message, 'Pickup is not available to claim.');
});

test('release by the claiming volunteer restores RESERVED atomically', async () => {
  reset();
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims/release',
    body: JSON.stringify({ allocationId: 'ALLOC-1', volunteerId: 'VOL-7' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 200);
  assert.equal(body.success, true);
  assert.equal(body.message, 'Pickup released successfully');

  const items = __stubState().lastCommand.input.TransactItems;
  assert.equal(items.length, 2);

  const claimUpdate = items[0].Update;
  assert.equal(claimUpdate.TableName, 'WinterAidPickupClaims');
  assert.equal(claimUpdate.Key.allocationId, 'ALLOC-1');
  assert.equal(
    claimUpdate.ConditionExpression,
    '#status = :claimed AND volunteerId = :vol',
  );
  assert.equal(claimUpdate.ExpressionAttributeValues[':released'], 'RELEASED');

  const allocUpdate = items[1].Update;
  assert.equal(allocUpdate.TableName, 'WinterAidAllocations');
  assert.equal(
    allocUpdate.ConditionExpression,
    '#status = :picked AND pickedUpBy = :vol',
  );
  assert.equal(
    allocUpdate.UpdateExpression,
    'SET #status = :reserved REMOVE pickedUpBy',
  );
});

test('release by a different volunteer returns 409', async () => {
  reset();
  __setSendBehavior(async () => {
    throw canceled([{ reason: 'ConditionalCheckFailed' }, { reason: 'None' }]);
  });
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims/release',
    body: JSON.stringify({ allocationId: 'ALLOC-1', volunteerId: 'VOL-9' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 409);
  assert.equal(body.message, 'Only the claiming volunteer can release this pickup.');
});

test('GET /claims lists claim records', async () => {
  reset();
  __setScanBehavior(async () => ({
    Items: [
      {
        allocationId: 'ALLOC-1',
        volunteerId: 'VOL-7',
        status: 'CLAIMED',
        claimedAt: '2026-12-20T07:00:00.000Z',
      },
    ],
  }));
  const result = await handler({ httpMethod: 'GET', path: '/claims' });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 200);
  assert.equal(body.success, true);
  assert.equal(body.count, 1);
  assert.equal(body.claims[0].allocationId, 'ALLOC-1');
  assert.equal(body.claims[0].volunteerId, 'VOL-7');
  assert.equal(__stubState().scanCalls, 1);
  assert.equal(__stubState().lastScanCommand.input.TableName, 'WinterAidPickupClaims');
});

test('unexpected failure returns 500 without internal details', async () => {
  reset();
  __setSendBehavior(async () => {
    throw new Error('secret internal detail');
  });
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    body: JSON.stringify({ allocationId: 'ALLOC-1', volunteerId: 'VOL-7' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 500);
  assert.equal(body.message, 'Unable to process pickup operation');
  assert.equal(body.error, undefined);
  assert.equal(JSON.stringify(body).includes('secret internal detail'), false);
});
