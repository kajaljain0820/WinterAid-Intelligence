// Zero-install local tests for the WinterAidCommitAllocations Lambda.
//
// Run with:
//   node --import ./backend/tests/register.mjs --test backend/tests/commit-allocations.test.mjs
//
// The resolve hook registered by register.mjs maps the Lambda's two AWS SDK
// imports onto the stubs in ./stubs, so importing the handler by file URL
// yields the real handler wired to a deterministic, offline fake client. No
// AWS call, credential lookup, or network request is ever performed.

import test from 'node:test';
import assert from 'node:assert/strict';

import { handler } from '../lambdas/commit-allocations/index.mjs';
import {
  __resetStub,
  __setSendBehavior,
  __stubState,
} from './stubs/lib-dynamodb.mjs';

// Event factory: API Gateway passes the (possibly absent) body as a string.
const event = (body) => ({ body });

const baseAllocation = {
  requestId: 'REQ-1',
  shelterId: 'SH-1',
  itemType: 'BLANKET',
  requested: 30,
  allocated: 30,
  priorityScore: 65.5,
  assignedCenters: [
    { centerId: 'C101', quantity: 20 },
    { centerId: 'C102', quantity: 10 },
  ],
};

const requestBody = (...allocations) => JSON.stringify({ allocations: [...allocations] });

async function call(body) {
  const result = await handler(event(body));
  return { statusCode: result.statusCode, body: JSON.parse(result.body) };
}

function reset() {
  __resetStub();
}

test('malformed JSON body returns 400', async () => {
  reset();
  const { statusCode, body } = await call('not-json');
  assert.equal(statusCode, 400);
  assert.equal(body.success, false);
  assert.equal(body.message, 'Invalid JSON request body');
  assert.equal(body.error, undefined);
  assert.equal(__stubState().sendCalls, 0);
});

test('JSON null body returns 400 via allocation-envelope validation', async () => {
  reset();
  const { statusCode, body } = await call('null');
  assert.equal(statusCode, 400);
  assert.equal(body.success, false);
  assert.equal(body.message, 'A valid allocation plan is required');
  assert.equal(body.error, undefined);
  assert.equal(__stubState().sendCalls, 0);
});

test('missing allocations returns 400', async () => {
  reset();
  for (const raw of ['{}', JSON.stringify({ foo: 1 }), JSON.stringify({ allocations: [] })]) {
    const { statusCode, body } = await call(raw);
    assert.equal(statusCode, 400, `body ${raw}`);
    assert.equal(body.message, 'A valid allocation plan is required');
    assert.equal(body.error, undefined);
  }
  assert.equal(__stubState().sendCalls, 0);
});

test('invalid allocation fields return 400', async () => {
  reset();
  const invalidAllocations = [
    { ...baseAllocation, shelterId: undefined },
    { ...baseAllocation, itemType: 'FOOD' },
    { ...baseAllocation, requested: 0 },
    { ...baseAllocation, requested: 2.5 },
    { ...baseAllocation, allocated: -1 },
    { ...baseAllocation, allocated: baseAllocation.requested + 1 },
    { ...baseAllocation, assignedCenters: undefined },
  ];
  for (const allocation of invalidAllocations) {
    const { statusCode, body } = await call(requestBody(allocation));
    assert.equal(statusCode, 400, `allocation ${JSON.stringify(allocation).slice(0, 60)}`);
    assert.equal(body.message, 'Invalid allocation data');
    assert.equal(body.error, undefined);
  }
  assert.equal(__stubState().sendCalls, 0);
});

test('duplicate request IDs return 400', async () => {
  reset();
  const first = { ...baseAllocation, assignedCenters: [{ centerId: 'C101', quantity: 30 }] };
  const second = { ...baseAllocation, assignedCenters: [{ centerId: 'C102', quantity: 10 }] };
  const { statusCode, body } = await call(requestBody(first, second));
  assert.equal(statusCode, 400);
  assert.equal(body.message, 'Duplicate request in allocation plan');
  assert.equal(body.error, undefined);
  assert.equal(__stubState().sendCalls, 0);
});

test('invalid center assignment returns 400', async () => {
  reset();
  const invalidAssignments = [
    { assignedCenters: [{ centerId: undefined, quantity: 20 }] },
    { assignedCenters: [{ centerId: 'C101', quantity: 0 }] },
    { assignedCenters: [{ centerId: 'C101', quantity: 1.5 }] },
    {
      assignedCenters: [
        { centerId: 'C101', quantity: 15 },
        { centerId: 'C101', quantity: 15 },
      ],
    },
  ];
  for (const patch of invalidAssignments) {
    const allocation = { ...baseAllocation, ...patch };
    const { statusCode, body } = await call(requestBody(allocation));
    assert.equal(statusCode, 400, `assignment ${JSON.stringify(patch)}`);
    assert.equal(body.message, 'Invalid center assignment');
    assert.equal(body.error, undefined);
  }
  assert.equal(__stubState().sendCalls, 0);
});

test('allocated quantity mismatch returns 400', async () => {
  reset();
  const allocation = {
    ...baseAllocation,
    assignedCenters: [{ centerId: 'C101', quantity: 5 }],
  };
  const { statusCode, body } = await call(requestBody(allocation));
  assert.equal(statusCode, 400);
  assert.equal(body.message, 'Allocated quantity does not match center assignments');
  assert.equal(body.error, undefined);
  assert.equal(__stubState().sendCalls, 0);
});

test('transaction operation limit exceeded returns 400', async () => {
  reset();
  // 50 distinct requests, each assigned the same center/itemType: coalescing
  // keeps inventory updates at 1, so transaction items = 1 + 50 requests +
  // 50 history records = 101 > 100.
  const allocations = Array.from({ length: 50 }, (_, index) => ({
    requestId: `REQ-${index}`,
    shelterId: `SH-${index}`,
    itemType: 'BLANKET',
    requested: 10,
    allocated: 10,
    priorityScore: 50,
    assignedCenters: [{ centerId: 'C101', quantity: 10 }],
  }));
  const { statusCode, body } = await call(requestBody(...allocations));
  assert.equal(statusCode, 400);
  assert.equal(body.message, 'Transaction exceeds DynamoDB operation limit');
  assert.equal(body.error, undefined);
  assert.equal(__stubState().sendCalls, 0);
});

test('zero-allocated-only plan returns 400', async () => {
  reset();
  const allocation = {
    requestId: 'REQ-ZERO',
    shelterId: 'SH-1',
    itemType: 'JACKET',
    requested: 10,
    allocated: 0,
    assignedCenters: [],
  };
  const { statusCode, body } = await call(requestBody(allocation));
  assert.equal(statusCode, 400);
  assert.equal(body.message, 'No resources are available to reserve');
  assert.equal(body.error, undefined);
  assert.equal(__stubState().sendCalls, 0);
});

test('unexpected simulated DynamoDB error returns 500 without internal details', async () => {
  reset();
  __setSendBehavior(async () => {
    throw new Error('secret internal detail');
  });
  const { statusCode, body } = await call(requestBody(baseAllocation));
  assert.equal(statusCode, 500);
  assert.equal(body.success, false);
  assert.equal(body.message, 'Unable to reserve resources');
  assert.equal(body.error, undefined);
  assert.equal(JSON.stringify(body).includes('secret internal detail'), false);
});

test('TransactionCanceledException returns 409', async () => {
  reset();
  __setSendBehavior(async () => {
    const error = new Error('transaction canceled');
    error.name = 'TransactionCanceledException';
    throw error;
  });
  const { statusCode, body } = await call(requestBody(baseAllocation));
  assert.equal(statusCode, 409);
  assert.equal(body.success, false);
  assert.equal(
    body.message,
    'Reservation conflict. Stock or request status may have changed. Generate a fresh allocation plan.',
  );
  assert.equal(body.error, undefined);
});

test('ConditionalCheckFailedException returns 409', async () => {
  reset();
  __setSendBehavior(async () => {
    const error = new Error('conditional check failed');
    error.name = 'ConditionalCheckFailedException';
    throw error;
  });
  const { statusCode, body } = await call(requestBody(baseAllocation));
  assert.equal(statusCode, 409);
  assert.equal(body.success, false);
  assert.equal(
    body.message,
    'Reservation conflict. Stock or request status may have changed. Generate a fresh allocation plan.',
  );
  assert.equal(body.error, undefined);
});

test('successful simulated transaction returns 200 with captured command structure', async () => {
  reset();
  __setSendBehavior(async () => ({ Attributes: {} }));

  const { statusCode, body } = await call(requestBody(baseAllocation));

  assert.equal(statusCode, 200);
  assert.equal(body.success, true);
  assert.equal(body.message, 'Resources reserved successfully');

  // One request, two distinct centers/itemType pairs, two assignments.
  assert.equal(body.requestsReserved, 1);
  assert.equal(body.inventoryItemsUpdated, 2);
  assert.equal(body.allocationRecordsCreated, 2);

  const state = __stubState();
  assert.equal(state.sendCalls, 1);

  const command = state.lastCommand;
  assert.ok(command, 'TransactWriteCommand was captured');
  assert.equal(command.constructor.name, 'TransactWriteCommand');

  const items = command.input.TransactItems;
  assert.ok(Array.isArray(items));
  assert.equal(items.length, 5);

  const inventoryUpdates = items.filter(
    (item) => item.Update?.TableName === 'WinterAidInventory',
  );
  const requestUpdates = items.filter(
    (item) => item.Update?.TableName === 'WinterAidShelterRequests',
  );
  const historyPuts = items.filter(
    (item) => item.Put?.TableName === 'WinterAidAllocations',
  );

  assert.equal(inventoryUpdates.length, 2);
  assert.equal(requestUpdates.length, 1);
  assert.equal(historyPuts.length, 2);

  // Inventory updates: coalesced per (centerId, itemType) with the stock guard.
  const inventoryKeys = inventoryUpdates.map(
    (item) => `${item.Update.Key.centerId}_${item.Update.Key.itemType}`,
  );
  assert.deepEqual(
    [...inventoryKeys].sort(),
    ['C101_BLANKET', 'C102_BLANKET'],
  );
  const inventoryC101 = inventoryUpdates.find(
    (item) => item.Update.Key.centerId === 'C101',
  );
  assert.equal(inventoryC101.Update.ConditionExpression, 'available >= :qty');
  assert.equal(inventoryC101.Update.ExpressionAttributeValues[':qty'], 20);
  const inventoryC102 = inventoryUpdates.find(
    (item) => item.Update.Key.centerId === 'C102',
  );
  assert.equal(inventoryC102.Update.ExpressionAttributeValues[':qty'], 10);

  // Request update: keyed by requestId and still guarded by the OPEN condition.
  const [requestUpdate] = requestUpdates;
  assert.equal(requestUpdate.Update.Key.requestId, 'REQ-1');
  assert.equal(
    requestUpdate.Update.ConditionExpression,
    '#status = :open AND shelterId = :shelter AND itemType = :item AND #quantity = :requested',
  );
  assert.equal(
    requestUpdate.Update.ExpressionAttributeValues[':status'],
    'ALLOCATED',
  );

  // History records: one per center assignment, RESERVED, unique ids, shared
  // timestamp, and quantities matching the plan's assignments.
  const historyRecords = historyPuts.map((item) => item.Put.Item);
  assert.deepEqual(
    historyRecords.map((record) => record.centerId).sort(),
    ['C101', 'C102'],
  );
  for (const record of historyRecords) {
    assert.equal(record.requestId, 'REQ-1');
    assert.equal(record.shelterId, 'SH-1');
    assert.equal(record.itemType, 'BLANKET');
    assert.equal(record.status, 'RESERVED');
    assert.equal(record.priorityScore, 65.5);
    assert.ok(record.allocationId);
  }
  const allocationIds = new Set(historyRecords.map((record) => record.allocationId));
  assert.equal(allocationIds.size, 2);
  const createdAtValues = new Set(historyRecords.map((record) => record.createdAt));
  assert.equal(createdAtValues.size, 1);
  const quantityByCenter = Object.fromEntries(
    historyRecords.map((record) => [record.centerId, record.quantity]),
  );
  assert.deepEqual(quantityByCenter, { C101: 20, C102: 10 });
});
