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
  __setGetBehavior,
  __setScanBehavior,
  __setSendBehavior,
  __stubState,
} from './stubs/lib-dynamodb.mjs';

const DEFAULT_ALLOCATION = {
  allocationId: 'ALLOC-1',
  requestId: 'REQ-1',
  shelterId: 'SH-1',
  itemType: 'BLANKET',
  quantity: 10,
  status: 'RESERVED',
};

function setDefaultAllocation(allocation = DEFAULT_ALLOCATION) {
  __setGetBehavior(async (command) => ({
    Item:
      command.input.Key.allocationId === allocation.allocationId
        ? { ...allocation }
        : undefined,
  }));
}

function canceled(reasons) {
  const error = new Error('transaction canceled');
  error.name = 'TransactionCanceledException';
  error.CancellationReasons = reasons;
  return error;
}

function reset() {
  __resetStub();
}

function v1Auth(sub) {
  return { authorizer: { claims: { sub } } };
}

function v2Auth(method, sub) {
  return { http: { method }, authorizer: { jwt: { claims: { sub } } } };
}

test('claim with missing authentication returns 401 without DynamoDB calls', async () => {
  reset();
  for (const evt of [
    { httpMethod: 'GET', path: '/claims' },
    { httpMethod: 'POST', path: '/claims', body: JSON.stringify({ allocationId: 'ALLOC-1' }) },
    { httpMethod: 'POST', path: '/claims/release', body: JSON.stringify({ allocationId: 'ALLOC-1' }) },
    { requestContext: { http: { method: 'POST' } }, rawPath: '/claims', body: JSON.stringify({ allocationId: 'ALLOC-1' }) },
  ]) {
    const result = await handler(evt);
    const body = JSON.parse(result.body);
    assert.equal(result.statusCode, 401);
    assert.equal(body.success, false);
    assert.equal(body.message, 'Authentication required');
    assert.equal(body.error, undefined);
  }
  assert.equal(__stubState().getCalls, 0);
  assert.equal(__stubState().sendCalls, 0);
  assert.equal(__stubState().scanCalls, 0);
});

test('claim with missing allocationId returns 400', async () => {
  reset();
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-7'),
    body: JSON.stringify({}),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 400);
  assert.equal(body.success, false);
  assert.equal(body.message, 'allocationId is required');
  assert.equal(body.error, undefined);
  assert.equal(__stubState().sendCalls, 0);
});

test('claim writes a conditional claim and pickup status atomically using verified JWT sub', async () => {
  reset();
  setDefaultAllocation();
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-7'),
    body: JSON.stringify({ allocationId: 'ALLOC-1', volunteerId: 'SPOOFED-USER' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 200);
  assert.equal(body.success, true);
  assert.equal(body.message, 'Pickup claimed successfully');
  assert.equal(body.allocationId, 'ALLOC-1');
  assert.equal(body.volunteerId, 'VOL-7');
  assert.equal(result.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(result.headers['Access-Control-Allow-Headers'], 'Content-Type,Authorization');

  assert.equal(__stubState().getCalls, 1);
  assert.equal(__stubState().sendCalls, 1);
  const items = __stubState().lastCommand.input.TransactItems;
  assert.equal(items.length, 3);

  const put = items[0].Put;
  assert.equal(put.TableName, 'WinterAidPickupClaims');
  assert.equal(put.Item.allocationId, 'ALLOC-1');
  assert.equal(put.Item.volunteerId, 'VOL-7');
  assert.equal(put.Item.status, 'CLAIMED');
  assert.ok(put.Item.claimedAt);
  assert.equal(
    put.ConditionExpression,
    'attribute_not_exists(allocationId) OR #status = :released',
  );
  assert.deepEqual(put.ExpressionAttributeNames, { '#status': 'status' });
  assert.deepEqual(put.ExpressionAttributeValues, { ':released': 'RELEASED' });

  const update = items[1].Update;
  assert.equal(update.TableName, 'WinterAidAllocations');
  assert.equal(update.Key.allocationId, 'ALLOC-1');
  assert.equal(
    update.ConditionExpression,
    '#status = :reserved AND requestId = :reqId AND shelterId = :shelter AND itemType = :item AND #quantity = :qty',
  );
  assert.equal(update.ExpressionAttributeValues[':picked'], 'PICKED_UP');
  assert.equal(update.ExpressionAttributeValues[':vol'], 'VOL-7');
  assert.equal(update.ExpressionAttributeValues[':reqId'], 'REQ-1');
  assert.equal(update.ExpressionAttributeValues[':shelter'], 'SH-1');
  assert.equal(update.ExpressionAttributeValues[':item'], 'BLANKET');
  assert.equal(update.ExpressionAttributeValues[':qty'], 10);
  assert.equal(
    update.UpdateExpression,
    'SET #status = :picked, pickedUpBy = :vol, updatedAt = :now',
  );

  const check = items[2].ConditionCheck;
  assert.equal(check.TableName, 'WinterAidShelterRequests');
  assert.deepEqual(check.Key, { requestId: 'REQ-1' });
  assert.equal(
    check.ConditionExpression,
    'attribute_exists(requestId) AND #status IN (:allocated, :partial) AND shelterId = :shelter AND itemType = :item AND #quantity >= :qty AND allocatedQuantity <= #quantity',
  );
  assert.equal(check.ExpressionAttributeValues[':allocated'], 'ALLOCATED');
  assert.equal(check.ExpressionAttributeValues[':partial'], 'PARTIALLY_ALLOCATED');
  assert.equal(check.ExpressionAttributeValues[':shelter'], 'SH-1');
  assert.equal(check.ExpressionAttributeValues[':item'], 'BLANKET');
  assert.equal(check.ExpressionAttributeValues[':qty'], 10);
});

test('duplicate claim by another volunteer returns 409', async () => {
  reset();
  setDefaultAllocation();
  __setSendBehavior(async () => {
    throw canceled([
      { Code: 'ConditionalCheckFailed' },
      { Code: 'None' },
      { Code: 'None' },
    ]);
  });
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-8'),
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 409);
  assert.equal(body.success, false);
  assert.equal(body.message, 'Pickup already claimed by another volunteer.');
  assert.equal(body.error, undefined);
});

test('claim of an unavailable allocation returns 409', async () => {
  reset();
  setDefaultAllocation();
  __setSendBehavior(async () => {
    throw canceled([
      { Code: 'None' },
      { Code: 'ConditionalCheckFailed' },
      { Code: 'None' },
    ]);
  });
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-7'),
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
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
    requestContext: v1Auth('VOL-7'),
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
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
    throw canceled([
      { Code: 'ConditionalCheckFailed' },
      { Code: 'ConditionalCheckFailed' },
    ]);
  });
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims/release',
    requestContext: v1Auth('VOL-9'),
    body: JSON.stringify({ allocationId: 'ALLOC-1', volunteerId: 'VOL-7' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 409);
  assert.equal(body.message, 'Only the claiming volunteer can release this pickup.');
});

test('GET /claims lists non-personal claim records for authenticated volunteer', async () => {
  reset();
  __setScanBehavior(async () => ({
    Items: [
      {
        allocationId: 'ALLOC-1',
        volunteerId: 'VOL-7',
        status: 'CLAIMED',
        claimedAt: '2026-12-20T07:00:00.000Z',
        email: 'private@example.com',
        phone: '+91-0000000000',
      },
    ],
  }));
  const result = await handler({
    httpMethod: 'GET',
    path: '/claims',
    requestContext: v1Auth('VOL-9'),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 200);
  assert.equal(body.success, true);
  assert.equal(body.count, 1);
  assert.equal(body.claims[0].allocationId, 'ALLOC-1');
  assert.equal(body.claims[0].volunteerId, 'VOL-7');
  assert.equal('email' in body.claims[0], false);
  assert.equal('phone' in body.claims[0], false);
  assert.equal(__stubState().scanCalls, 1);
  assert.equal(__stubState().lastScanCommand.input.TableName, 'WinterAidPickupClaims');
});

test('unexpected failure returns 500 without internal details', async () => {
  reset();
  setDefaultAllocation();
  __setSendBehavior(async () => {
    throw new Error('secret internal detail');
  });
  const result = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-7'),
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 500);
  assert.equal(body.message, 'Unable to process pickup operation');
  assert.equal(body.error, undefined);
  assert.equal(JSON.stringify(body).includes('secret internal detail'), false);
});

// Minimal atomic in-memory DynamoDB simulator for TransactWriteCommand and
// ScanCommand. Condition evaluation and writes happen atomically in one
// synchronous commit phase (after an async yield so concurrent callers truly
// interleave before committing), mirroring DynamoDB's all-or-nothing
// transaction semantics.
function createAtomicTables({
  claims = {},
  allocations = {},
  requests = {},
  inventory = {},
} = {}) {
  const tables = {
    WinterAidPickupClaims: new Map(
      Object.entries(claims).map(([k, v]) => [k, { ...v }]),
    ),
    WinterAidAllocations: new Map(
      Object.entries(allocations).map(([k, v]) => [k, { ...v }]),
    ),
    WinterAidShelterRequests: new Map(
      Object.entries(requests).map(([k, v]) => [k, { ...v }]),
    ),
    WinterAidInventory: new Map(
      Object.entries(inventory).map(([k, v]) => [k, { ...v }]),
    ),
  };

  function resolveKey(keyObj) {
    if (keyObj.centerId && keyObj.itemType) {
      return `${keyObj.centerId}#${keyObj.itemType}`;
    }
    return keyObj.allocationId ?? keyObj.requestId;
  }

  function evaluateCondition(expr, existing, names = {}, values = {}) {
    if (!expr) return true;
    const statusAttr = names['#status'] ?? 'status';
    const qtyAttr = names['#quantity'] ?? 'quantity';
    if (expr === 'attribute_not_exists(allocationId) OR #status = :released') {
      return !existing || existing[statusAttr] === values[':released'];
    }
    if (
      expr ===
      '#status = :reserved AND requestId = :reqId AND shelterId = :shelter AND itemType = :item AND #quantity = :qty'
    ) {
      return Boolean(
        existing &&
          existing[statusAttr] === values[':reserved'] &&
          existing.requestId === values[':reqId'] &&
          existing.shelterId === values[':shelter'] &&
          existing.itemType === values[':item'] &&
          existing[qtyAttr] === values[':qty'],
      );
    }
    if (
      expr ===
      'attribute_exists(requestId) AND #status IN (:allocated, :partial) AND shelterId = :shelter AND itemType = :item AND #quantity >= :qty AND allocatedQuantity <= #quantity'
    ) {
      return Boolean(
        existing &&
          (existing[statusAttr] === values[':allocated'] ||
            existing[statusAttr] === values[':partial']) &&
          existing.shelterId === values[':shelter'] &&
          existing.itemType === values[':item'] &&
          existing[qtyAttr] >= values[':qty'] &&
          existing.allocatedQuantity <= existing[qtyAttr],
      );
    }
    if (expr === '#status = :claimed AND volunteerId = :vol') {
      return Boolean(
        existing &&
          existing[statusAttr] === values[':claimed'] &&
          existing.volunteerId === values[':vol'],
      );
    }
    if (expr === '#status = :picked AND pickedUpBy = :vol') {
      return Boolean(
        existing &&
          existing[statusAttr] === values[':picked'] &&
          existing.pickedUpBy === values[':vol'],
      );
    }
    if (expr === '#status = :inTransit AND volunteerId = :vol') {
      return Boolean(
        existing &&
          existing[statusAttr] === values[':inTransit'] &&
          existing.volunteerId === values[':vol'],
      );
    }
    if (
      expr ===
      '#status = :inTransit AND pickedUpBy = :vol AND centerId = :center AND itemType = :item AND #quantity = :qty'
    ) {
      return Boolean(
        existing &&
          existing[statusAttr] === values[':inTransit'] &&
          existing.pickedUpBy === values[':vol'] &&
          existing.centerId === values[':center'] &&
          existing.itemType === values[':item'] &&
          existing[qtyAttr] === values[':qty'],
      );
    }
    if (expr === 'reserved >= :qty AND totalStock >= :qty') {
      return Boolean(
        existing &&
          existing.reserved >= values[':qty'] &&
          existing.totalStock >= values[':qty'],
      );
    }
    throw new Error(`Unsupported ConditionExpression in test stub: ${expr}`);
  }

  function applyUpdate(existing, expr, names = {}, values = {}) {
    const next = { ...existing };
    const statusAttr = names['#status'] ?? 'status';
    if (expr === 'SET #status = :picked, pickedUpBy = :vol, updatedAt = :now') {
      next[statusAttr] = values[':picked'];
      next.pickedUpBy = values[':vol'];
      next.updatedAt = values[':now'];
      return next;
    }
    if (expr === 'SET #status = :released, releasedAt = :now') {
      next[statusAttr] = values[':released'];
      next.releasedAt = values[':now'];
      return next;
    }
    if (expr === 'SET #status = :reserved REMOVE pickedUpBy') {
      next[statusAttr] = values[':reserved'];
      delete next.pickedUpBy;
      return next;
    }
    if (expr === 'SET #status = :inTransit, inTransitAt = :now, updatedAt = :now') {
      next[statusAttr] = values[':inTransit'];
      next.inTransitAt = values[':now'];
      next.updatedAt = values[':now'];
      return next;
    }
    if (expr.startsWith('SET #status = :delivered, deliveredAt = :now, updatedAt = :now')) {
      next[statusAttr] = values[':delivered'];
      next.deliveredAt = values[':now'];
      next.updatedAt = values[':now'];
      if (expr.includes('recipientName = :recipientName')) {
        next.recipientName = values[':recipientName'];
      }
      if (expr.includes('deliveryNote = :deliveryNote')) {
        next.deliveryNote = values[':deliveryNote'];
      }
      return next;
    }
    if (expr === 'SET reserved = reserved - :qty, totalStock = totalStock - :qty, updatedAt = :now') {
      next.reserved -= values[':qty'];
      next.totalStock -= values[':qty'];
      next.updatedAt = values[':now'];
      return next;
    }
    throw new Error(`Unsupported UpdateExpression in test stub: ${expr}`);
  }

  function install() {
    __setGetBehavior(async (command) => {
      const table = tables[command.input.TableName];
      const item = table?.get(resolveKey(command.input.Key));
      return { Item: item ? { ...item } : undefined };
    });

    __setScanBehavior(async (command) => {
      const table = tables[command.input.TableName];
      return { Items: Array.from(table.values()).map((item) => ({ ...item })) };
    });

    __setSendBehavior(async (command) => {
      // Yield so concurrent Promise.all requests both enter before commit.
      await Promise.resolve();

      const transactItems = command.input.TransactItems;
      const reasons = transactItems.map((entry) => {
        const op = entry.Put ?? entry.Update ?? entry.ConditionCheck;
        const table = tables[op.TableName];
        const key = entry.Put ? op.Item.allocationId : resolveKey(op.Key);
        const existing = table.get(key);
        const ok = evaluateCondition(
          op.ConditionExpression,
          existing,
          op.ExpressionAttributeNames,
          op.ExpressionAttributeValues,
        );
        return { Code: ok ? 'None' : 'ConditionalCheckFailed' };
      });

      if (reasons.some((r) => r.Code !== 'None')) {
        throw canceled(reasons);
      }

      // All conditions passed: apply every write atomically.
      for (const entry of transactItems) {
        if (entry.Put) {
          const table = tables[entry.Put.TableName];
          table.set(entry.Put.Item.allocationId, { ...entry.Put.Item });
        } else if (entry.Update) {
          const table = tables[entry.Update.TableName];
          const key = resolveKey(entry.Update.Key);
          const existing = table.get(key);
          table.set(
            key,
            applyUpdate(
              existing,
              entry.Update.UpdateExpression,
              entry.Update.ExpressionAttributeNames,
              entry.Update.ExpressionAttributeValues,
            ),
          );
        }
        // ConditionCheck performs no write.
      }
      return {};
    });
  }

  return { tables, install };
}

test('released allocation can be re-claimed without retaining stale releasedAt', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-1': {
        allocationId: 'ALLOC-1',
        requestId: 'REQ-1',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-1': {
        requestId: 'REQ-1',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        allocatedQuantity: 10,
        status: 'ALLOCATED',
      },
    },
  });
  db.install();

  // First claim by VOL-1
  const claim1 = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-1'),
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
  });
  assert.equal(claim1.statusCode, 200);
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-1').volunteerId, 'VOL-1');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-1').status, 'PICKED_UP');

  // Release by VOL-1 sets status RELEASED and records releasedAt
  const release = await handler({
    httpMethod: 'POST',
    path: '/claims/release',
    requestContext: v1Auth('VOL-1'),
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
  });
  assert.equal(release.statusCode, 200);
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-1').status, 'RELEASED');
  assert.ok(db.tables.WinterAidPickupClaims.get('ALLOC-1').releasedAt);
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-1').status, 'RESERVED');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-1').pickedUpBy, undefined);

  // Re-claim by VOL-2 replaces the claim item cleanly and updates allocation
  const claim2 = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-2'),
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
  });
  assert.equal(claim2.statusCode, 200);
  const finalClaim = db.tables.WinterAidPickupClaims.get('ALLOC-1');
  assert.equal(finalClaim.status, 'CLAIMED');
  assert.equal(finalClaim.volunteerId, 'VOL-2');
  assert.equal('releasedAt' in finalClaim, false);
  assert.ok(finalClaim.claimedAt);

  const finalAlloc = db.tables.WinterAidAllocations.get('ALLOC-1');
  assert.equal(finalAlloc.status, 'PICKED_UP');
  assert.equal(finalAlloc.pickedUpBy, 'VOL-2');
});

test('concurrent claims on the same fresh allocation allow exactly one winner', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-RACE': {
        allocationId: 'ALLOC-RACE',
        requestId: 'REQ-RACE',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-RACE': {
        requestId: 'REQ-RACE',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        allocatedQuantity: 10,
        status: 'ALLOCATED',
      },
    },
  });
  db.install();

  const [resA, resB] = await Promise.all([
    handler({
      httpMethod: 'POST',
      path: '/claims',
      requestContext: v1Auth('VOL-A'),
      body: JSON.stringify({ allocationId: 'ALLOC-RACE' }),
    }),
    handler({
      httpMethod: 'POST',
      path: '/claims',
      requestContext: v1Auth('VOL-B'),
      body: JSON.stringify({ allocationId: 'ALLOC-RACE' }),
    }),
  ]);

  const statuses = [resA.statusCode, resB.statusCode].sort();
  assert.deepEqual(statuses, [200, 409]);

  const winner = resA.statusCode === 200 ? JSON.parse(resA.body) : JSON.parse(resB.body);
  const loser = resA.statusCode === 409 ? JSON.parse(resA.body) : JSON.parse(resB.body);

  assert.equal(loser.message, 'Pickup already claimed by another volunteer.');
  assert.equal(
    db.tables.WinterAidPickupClaims.get('ALLOC-RACE').volunteerId,
    winner.volunteerId,
  );
  assert.equal(
    db.tables.WinterAidAllocations.get('ALLOC-RACE').pickedUpBy,
    winner.volunteerId,
  );
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-RACE').status, 'PICKED_UP');
});

test('concurrent re-claims on a released allocation allow exactly one winner', async () => {
  reset();
  const db = createAtomicTables({
    claims: {
      'ALLOC-REL': {
        allocationId: 'ALLOC-REL',
        volunteerId: 'VOL-OLD',
        status: 'RELEASED',
        claimedAt: '2026-12-20T06:00:00.000Z',
        releasedAt: '2026-12-20T06:30:00.000Z',
      },
    },
    allocations: {
      'ALLOC-REL': {
        allocationId: 'ALLOC-REL',
        requestId: 'REQ-REL',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-REL': {
        requestId: 'REQ-REL',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        allocatedQuantity: 10,
        status: 'ALLOCATED',
      },
    },
  });
  db.install();

  const [resA, resB] = await Promise.all([
    handler({
      httpMethod: 'POST',
      path: '/claims',
      requestContext: v1Auth('VOL-NEW-1'),
      body: JSON.stringify({ allocationId: 'ALLOC-REL' }),
    }),
    handler({
      httpMethod: 'POST',
      path: '/claims',
      requestContext: v1Auth('VOL-NEW-2'),
      body: JSON.stringify({ allocationId: 'ALLOC-REL' }),
    }),
  ]);

  assert.deepEqual([resA.statusCode, resB.statusCode].sort(), [200, 409]);

  const winner = resA.statusCode === 200 ? JSON.parse(resA.body) : JSON.parse(resB.body);
  const claim = db.tables.WinterAidPickupClaims.get('ALLOC-REL');
  assert.equal(claim.status, 'CLAIMED');
  assert.equal(claim.volunteerId, winner.volunteerId);
  assert.equal('releasedAt' in claim, false);
  assert.equal(
    db.tables.WinterAidAllocations.get('ALLOC-REL').pickedUpBy,
    winner.volunteerId,
  );
});

test('HTTP API v2 event format works for GET, POST claim, and POST release', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-V2': {
        allocationId: 'ALLOC-V2',
        requestId: 'REQ-V2',
        shelterId: 'SH-2',
        itemType: 'JACKET',
        quantity: 5,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-V2': {
        requestId: 'REQ-V2',
        shelterId: 'SH-2',
        itemType: 'JACKET',
        quantity: 5,
        allocatedQuantity: 5,
        status: 'ALLOCATED',
      },
    },
  });
  db.install();

  const claimRes = await handler({
    requestContext: v2Auth('POST', 'VOL-V2'),
    rawPath: '/claims',
    body: JSON.stringify({ allocationId: 'ALLOC-V2', volunteerId: 'SPOOFED' }),
  });
  assert.equal(claimRes.statusCode, 200);
  assert.equal(JSON.parse(claimRes.body).message, 'Pickup claimed successfully');
  assert.equal(JSON.parse(claimRes.body).volunteerId, 'VOL-V2');

  const listRes = await handler({
    requestContext: v2Auth('GET', 'VOL-V2'),
    rawPath: '/claims',
  });
  assert.equal(listRes.statusCode, 200);
  assert.equal(JSON.parse(listRes.body).count, 1);

  const releaseRes = await handler({
    requestContext: v2Auth('POST', 'VOL-V2'),
    rawPath: '/claims/release',
    body: JSON.stringify({ allocationId: 'ALLOC-V2', volunteerId: 'SPOOFED' }),
  });
  assert.equal(releaseRes.statusCode, 200);
  assert.equal(JSON.parse(releaseRes.body).message, 'Pickup released successfully');
});

test('OPTIONS preflight returns 204 with CORS headers for REST v1 and HTTP v2', async () => {
  reset();
  const events = [
    { httpMethod: 'OPTIONS', path: '/claims' },
    { requestContext: { http: { method: 'OPTIONS' } }, rawPath: '/claims/release' },
  ];
  for (const evt of events) {
    const res = await handler(evt);
    assert.equal(res.statusCode, 204);
    assert.equal(res.body, '');
    assert.equal(res.headers['Access-Control-Allow-Origin'], '*');
    assert.equal(res.headers['Access-Control-Allow-Methods'], 'GET,POST,OPTIONS');
    assert.equal(res.headers['Access-Control-Allow-Headers'], 'Content-Type,Authorization');
  }
  assert.equal(__stubState().sendCalls, 0);
  assert.equal(__stubState().scanCalls, 0);
});

test('claim succeeds for a split allocation when allocation quantity is less than request quantity', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-SPLIT-1': {
        allocationId: 'ALLOC-SPLIT-1',
        requestId: 'REQ-SPLIT',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 12,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-SPLIT': {
        requestId: 'REQ-SPLIT',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 30,
        allocatedQuantity: 12,
        status: 'PARTIALLY_ALLOCATED',
      },
    },
  });
  db.install();

  const res = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-7'),
    body: JSON.stringify({ allocationId: 'ALLOC-SPLIT-1' }),
  });
  assert.equal(res.statusCode, 200);
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-SPLIT-1').status, 'CLAIMED');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-SPLIT-1').status, 'PICKED_UP');
});

test('claim fails with 409 and writes nothing when shelter request is cancelled', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-CANC': {
        allocationId: 'ALLOC-CANC',
        requestId: 'REQ-CANC',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-CANC': {
        requestId: 'REQ-CANC',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        status: 'CANCELLED',
      },
    },
  });
  db.install();

  const res = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-7'),
    body: JSON.stringify({ allocationId: 'ALLOC-CANC' }),
  });
  const body = JSON.parse(res.body);
  assert.equal(res.statusCode, 409);
  assert.equal(
    body.message,
    'The underlying shelter request is no longer active or has insufficient quantity.',
  );
  assert.equal(db.tables.WinterAidPickupClaims.has('ALLOC-CANC'), false);
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-CANC').status, 'RESERVED');
});

test('claim fails with 409 and writes nothing when shelter request is missing', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-MISS': {
        allocationId: 'ALLOC-MISS',
        requestId: 'REQ-MISSING',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        status: 'RESERVED',
      },
    },
    requests: {},
  });
  db.install();

  const res = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-7'),
    body: JSON.stringify({ allocationId: 'ALLOC-MISS' }),
  });
  const body = JSON.parse(res.body);
  assert.equal(res.statusCode, 409);
  assert.equal(
    body.message,
    'The underlying shelter request is no longer active or has insufficient quantity.',
  );
  assert.equal(db.tables.WinterAidPickupClaims.has('ALLOC-MISS'), false);
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-MISS').status, 'RESERVED');
});

test('claim fails with 409 when shelterId or itemType does not match request', async () => {
  for (const patch of [{ shelterId: 'SH-999' }, { itemType: 'JACKET' }]) {
    reset();
    const db = createAtomicTables({
      allocations: {
        'ALLOC-MIS': {
          allocationId: 'ALLOC-MIS',
          requestId: 'REQ-MIS',
          shelterId: 'SH-1',
          itemType: 'BLANKET',
          quantity: 10,
          status: 'RESERVED',
        },
      },
      requests: {
        'REQ-MIS': {
          requestId: 'REQ-MIS',
          shelterId: 'SH-1',
          itemType: 'BLANKET',
          quantity: 10,
          allocatedQuantity: 10,
          status: 'ALLOCATED',
          ...patch,
        },
      },
    });
    db.install();

    const res = await handler({
      httpMethod: 'POST',
      path: '/claims',
      requestContext: v1Auth('VOL-7'),
      body: JSON.stringify({ allocationId: 'ALLOC-MIS' }),
    });
    const body = JSON.parse(res.body);
    assert.equal(res.statusCode, 409);
    assert.equal(
      body.message,
      'The underlying shelter request is no longer active or has insufficient quantity.',
    );
    assert.equal(db.tables.WinterAidPickupClaims.has('ALLOC-MIS'), false);
    assert.equal(db.tables.WinterAidAllocations.get('ALLOC-MIS').status, 'RESERVED');
  }
});

test('claim fails with 409 when shelter request quantity is less than allocation quantity', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-QTY': {
        allocationId: 'ALLOC-QTY',
        requestId: 'REQ-QTY',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 15,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-QTY': {
        requestId: 'REQ-QTY',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        allocatedQuantity: 10,
        status: 'ALLOCATED',
      },
    },
  });
  db.install();

  const res = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-7'),
    body: JSON.stringify({ allocationId: 'ALLOC-QTY' }),
  });
  const body = JSON.parse(res.body);
  assert.equal(res.statusCode, 409);
  assert.equal(
    body.message,
    'The underlying shelter request is no longer active or has insufficient quantity.',
  );
  assert.equal(db.tables.WinterAidPickupClaims.has('ALLOC-QTY'), false);
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-QTY').status, 'RESERVED');
});

test('split allocations (15 + 15) both succeed when request quantity 30 and allocatedQuantity 30', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-S1': {
        allocationId: 'ALLOC-S1',
        requestId: 'REQ-30',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 15,
        status: 'RESERVED',
      },
      'ALLOC-S2': {
        allocationId: 'ALLOC-S2',
        requestId: 'REQ-30',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 15,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-30': {
        requestId: 'REQ-30',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 30,
        allocatedQuantity: 30,
        status: 'ALLOCATED',
      },
    },
  });
  db.install();

  const res1 = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-1'),
    body: JSON.stringify({ allocationId: 'ALLOC-S1' }),
  });
  const res2 = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-2'),
    body: JSON.stringify({ allocationId: 'ALLOC-S2' }),
  });

  assert.equal(res1.statusCode, 200);
  assert.equal(res2.statusCode, 200);
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-S1').status, 'CLAIMED');
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-S2').status, 'CLAIMED');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-S1').status, 'PICKED_UP');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-S2').status, 'PICKED_UP');
});

test('both split allocations (15 + 15) fail with 409 when request quantity drops to 20 while allocatedQuantity is 30', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-R1': {
        allocationId: 'ALLOC-R1',
        requestId: 'REQ-REDUCED',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 15,
        status: 'RESERVED',
      },
      'ALLOC-R2': {
        allocationId: 'ALLOC-R2',
        requestId: 'REQ-REDUCED',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 15,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-REDUCED': {
        requestId: 'REQ-REDUCED',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 20,
        allocatedQuantity: 30,
        status: 'ALLOCATED',
      },
    },
  });
  db.install();

  const res1 = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-1'),
    body: JSON.stringify({ allocationId: 'ALLOC-R1' }),
  });
  const res2 = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-2'),
    body: JSON.stringify({ allocationId: 'ALLOC-R2' }),
  });

  assert.equal(res1.statusCode, 409);
  assert.equal(res2.statusCode, 409);
  assert.equal(
    JSON.parse(res1.body).message,
    'The underlying shelter request is no longer active or has insufficient quantity.',
  );
  assert.equal(
    JSON.parse(res2.body).message,
    'The underlying shelter request is no longer active or has insufficient quantity.',
  );
  assert.equal(db.tables.WinterAidPickupClaims.has('ALLOC-R1'), false);
  assert.equal(db.tables.WinterAidPickupClaims.has('ALLOC-R2'), false);
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-R1').status, 'RESERVED');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-R2').status, 'RESERVED');
});

test('single allocation (15) succeeds when request quantity is 30 and allocatedQuantity is 30', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-SINGLE': {
        allocationId: 'ALLOC-SINGLE',
        requestId: 'REQ-SINGLE',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 15,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-SINGLE': {
        requestId: 'REQ-SINGLE',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 30,
        allocatedQuantity: 30,
        status: 'ALLOCATED',
      },
    },
  });
  db.install();

  const res = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-1'),
    body: JSON.stringify({ allocationId: 'ALLOC-SINGLE' }),
  });
  assert.equal(res.statusCode, 200);
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-SINGLE').status, 'CLAIMED');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-SINGLE').status, 'PICKED_UP');
});

test('cross-user release fails with 409 even when spoofing owner volunteerId in body', async () => {
  reset();
  const db = createAtomicTables({
    allocations: {
      'ALLOC-OWN': {
        allocationId: 'ALLOC-OWN',
        requestId: 'REQ-OWN',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        status: 'RESERVED',
      },
    },
    requests: {
      'REQ-OWN': {
        requestId: 'REQ-OWN',
        shelterId: 'SH-1',
        itemType: 'BLANKET',
        quantity: 10,
        allocatedQuantity: 10,
        status: 'ALLOCATED',
      },
    },
  });
  db.install();

  const claimRes = await handler({
    requestContext: v2Auth('POST', 'cognito-sub-owner'),
    rawPath: '/claims',
    body: JSON.stringify({ allocationId: 'ALLOC-OWN' }),
  });
  assert.equal(claimRes.statusCode, 200);

  const spoofedRelease = await handler({
    requestContext: v2Auth('POST', 'cognito-sub-attacker'),
    rawPath: '/claims/release',
    body: JSON.stringify({ allocationId: 'ALLOC-OWN', volunteerId: 'cognito-sub-owner' }),
  });
  assert.equal(spoofedRelease.statusCode, 409);
  assert.equal(
    JSON.parse(spoofedRelease.body).message,
    'Only the claiming volunteer can release this pickup.',
  );
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-OWN').status, 'CLAIMED');
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-OWN').volunteerId, 'cognito-sub-owner');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-OWN').status, 'PICKED_UP');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-OWN').pickedUpBy, 'cognito-sub-owner');
});

test('stale request conflict using AWS SDK v3 Code property returns specific 409 message', async () => {
  reset();
  setDefaultAllocation();
  __setSendBehavior(async () => {
    throw canceled([
      { Code: 'None' },
      { Code: 'None' },
      { Code: 'ConditionalCheckFailed' },
    ]);
  });
  const result = await handler({
    requestContext: v2Auth('POST', 'VOL-7'),
    rawPath: '/claims',
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
  });
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 409);
  assert.equal(
    body.message,
    'The underlying shelter request is no longer active or has insufficient quantity.',
  );
});

test('legacy cancellation reason property remains compatible', async () => {
  reset();
  setDefaultAllocation();
  __setSendBehavior(async () => {
    throw canceled([
      { reason: 'ConditionalCheckFailed' },
      { reason: 'None' },
      { reason: 'None' },
    ]);
  });
  const claimResult = await handler({
    httpMethod: 'POST',
    path: '/claims',
    requestContext: v1Auth('VOL-8'),
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
  });
  assert.equal(claimResult.statusCode, 409);
  assert.equal(
    JSON.parse(claimResult.body).message,
    'Pickup already claimed by another volunteer.',
  );

  reset();
  __setSendBehavior(async () => {
    throw canceled([{ reason: 'ConditionalCheckFailed' }, { reason: 'None' }]);
  });
  const releaseResult = await handler({
    httpMethod: 'POST',
    path: '/claims/release',
    requestContext: v1Auth('VOL-9'),
    body: JSON.stringify({ allocationId: 'ALLOC-1' }),
  });
  assert.equal(releaseResult.statusCode, 409);
  assert.equal(
    JSON.parse(releaseResult.body).message,
    'Only the claiming volunteer can release this pickup.',
  );
});

function createLifecycleDb({
  claimStatus = 'CLAIMED',
  allocStatus = 'PICKED_UP',
  owner = 'sub-vol-1',
  reserved = 20,
  totalStock = 50,
  available = 30,
  quantity = 10,
} = {}) {
  return createAtomicTables({
    claims: {
      'ALLOC-LIFE': {
        allocationId: 'ALLOC-LIFE',
        volunteerId: owner,
        status: claimStatus,
        claimedAt: '2026-12-20T08:00:00.000Z',
      },
    },
    allocations: {
      'ALLOC-LIFE': {
        allocationId: 'ALLOC-LIFE',
        requestId: 'REQ-LIFE',
        shelterId: 'SH101',
        centerId: 'C101',
        itemType: 'BLANKET',
        quantity,
        status: allocStatus,
        pickedUpBy: owner,
      },
    },
    requests: {
      'REQ-LIFE': {
        requestId: 'REQ-LIFE',
        shelterId: 'SH101',
        itemType: 'BLANKET',
        quantity: 20,
        allocatedQuantity: 20,
        status: 'ALLOCATED',
      },
    },
    inventory: {
      'C101#BLANKET': {
        centerId: 'C101',
        itemType: 'BLANKET',
        available,
        reserved,
        totalStock,
      },
    },
  });
}

test('full lifecycle CLAIMED -> IN_TRANSIT -> DELIVERED persists timestamps, proof fields, and deducts inventory once', async () => {
  reset();
  const db = createLifecycleDb();
  db.install();

  const transitRes = await handler({
    requestContext: v2Auth('POST', 'sub-vol-1'),
    rawPath: '/claims/in-transit',
    body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
  });
  const transitBody = JSON.parse(transitRes.body);
  assert.equal(transitRes.statusCode, 200);
  assert.equal(transitBody.status, 'IN_TRANSIT');
  assert.ok(transitBody.inTransitAt);
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-LIFE').status, 'IN_TRANSIT');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-LIFE').status, 'IN_TRANSIT');
  // Inventory unchanged while in transit.
  assert.equal(db.tables.WinterAidInventory.get('C101#BLANKET').reserved, 20);
  assert.equal(db.tables.WinterAidInventory.get('C101#BLANKET').totalStock, 50);

  const deliverRes = await handler({
    requestContext: v2Auth('POST', 'sub-vol-1'),
    rawPath: '/claims/deliver',
    body: JSON.stringify({
      allocationId: 'ALLOC-LIFE',
      recipientName: '  Shelter Warden  ',
      deliveryNote: '  Left at main gate  ',
    }),
  });
  const deliverBody = JSON.parse(deliverRes.body);
  assert.equal(deliverRes.statusCode, 200);
  assert.equal(deliverBody.status, 'DELIVERED');
  assert.equal(deliverBody.recipientName, 'Shelter Warden');
  assert.equal(deliverBody.deliveryNote, 'Left at main gate');
  assert.ok(deliverBody.deliveredAt);

  const claim = db.tables.WinterAidPickupClaims.get('ALLOC-LIFE');
  assert.equal(claim.status, 'DELIVERED');
  assert.equal(claim.recipientName, 'Shelter Warden');
  assert.equal(claim.deliveryNote, 'Left at main gate');
  assert.ok(claim.inTransitAt);
  assert.ok(claim.deliveredAt);

  const alloc = db.tables.WinterAidAllocations.get('ALLOC-LIFE');
  assert.equal(alloc.status, 'DELIVERED');
  assert.ok(alloc.deliveredAt);

  const inv = db.tables.WinterAidInventory.get('C101#BLANKET');
  assert.equal(inv.reserved, 10);
  assert.equal(inv.totalStock, 40);
  assert.equal(inv.available, 30);

  // GET /claims projects lifecycle fields without exposing PII.
  const listRes = await handler({
    requestContext: v2Auth('GET', 'sub-vol-2'),
    rawPath: '/claims',
  });
  const listBody = JSON.parse(listRes.body);
  assert.equal(listRes.statusCode, 200);
  assert.equal(listBody.claims[0].inTransitAt, transitBody.inTransitAt);
  assert.equal(listBody.claims[0].deliveredAt, deliverBody.deliveredAt);
  assert.equal(listBody.claims[0].recipientName, 'Shelter Warden');
  assert.equal(listBody.claims[0].deliveryNote, 'Left at main gate');

  // Duplicate delivery returns 409 and never deducts stock twice.
  const dupRes = await handler({
    requestContext: v2Auth('POST', 'sub-vol-1'),
    rawPath: '/claims/deliver',
    body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
  });
  assert.equal(dupRes.statusCode, 409);
  assert.equal(db.tables.WinterAidInventory.get('C101#BLANKET').reserved, 10);
  assert.equal(db.tables.WinterAidInventory.get('C101#BLANKET').totalStock, 40);
});

test('wrong volunteer cannot mark pickup in transit or delivered', async () => {
  reset();
  const db = createLifecycleDb();
  db.install();

  const transitRes = await handler({
    requestContext: v2Auth('POST', 'sub-attacker'),
    rawPath: '/claims/in-transit',
    body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
  });
  assert.equal(transitRes.statusCode, 409);
  assert.equal(
    JSON.parse(transitRes.body).message,
    'Only the claiming volunteer can mark an active claim as in transit.',
  );

  // Move to IN_TRANSIT as owner, then attempt deliver as attacker.
  const ownerTransit = await handler({
    requestContext: v2Auth('POST', 'sub-vol-1'),
    rawPath: '/claims/in-transit',
    body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
  });
  assert.equal(ownerTransit.statusCode, 200);

  const deliverRes = await handler({
    requestContext: v2Auth('POST', 'sub-attacker'),
    rawPath: '/claims/deliver',
    body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
  });
  assert.equal(deliverRes.statusCode, 409);
  assert.equal(
    JSON.parse(deliverRes.body).message,
    'Only the claiming volunteer can deliver an in-transit pickup.',
  );
  assert.equal(db.tables.WinterAidInventory.get('C101#BLANKET').reserved, 20);
});

test('direct delivery without in-transit fails with 409', async () => {
  reset();
  const db = createLifecycleDb({ claimStatus: 'CLAIMED', allocStatus: 'PICKED_UP' });
  db.install();

  const res = await handler({
    requestContext: v2Auth('POST', 'sub-vol-1'),
    rawPath: '/claims/deliver',
    body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
  });
  assert.equal(res.statusCode, 409);
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-LIFE').status, 'CLAIMED');
  assert.equal(db.tables.WinterAidInventory.get('C101#BLANKET').reserved, 20);
});

test('release and reclaim are rejected while IN_TRANSIT or DELIVERED', async () => {
  for (const status of ['IN_TRANSIT', 'DELIVERED']) {
    reset();
    const db = createLifecycleDb({ claimStatus: status, allocStatus: status });
    db.install();

    const releaseRes = await handler({
      requestContext: v2Auth('POST', 'sub-vol-1'),
      rawPath: '/claims/release',
      body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
    });
    assert.equal(releaseRes.statusCode, 409);

    const reclaimRes = await handler({
      requestContext: v2Auth('POST', 'sub-vol-2'),
      rawPath: '/claims',
      body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
    });
    assert.equal(reclaimRes.statusCode, 409);
    assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-LIFE').status, status);
  }
});

test('missing JWT returns 401 for in-transit and deliver routes', async () => {
  reset();
  for (const path of ['/claims/in-transit', '/claims/deliver']) {
    const res = await handler({
      httpMethod: 'POST',
      path,
      body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
    });
    assert.equal(res.statusCode, 401);
    assert.equal(JSON.parse(res.body).message, 'Authentication required');
  }
  assert.equal(__stubState().sendCalls, 0);
});

test('delivery fails with 409 and rolls back atomically when inventory is insufficient', async () => {
  reset();
  const db = createLifecycleDb({
    claimStatus: 'IN_TRANSIT',
    allocStatus: 'IN_TRANSIT',
    reserved: 5,
    totalStock: 50,
    quantity: 10,
  });
  db.install();

  const res = await handler({
    requestContext: v2Auth('POST', 'sub-vol-1'),
    rawPath: '/claims/deliver',
    body: JSON.stringify({ allocationId: 'ALLOC-LIFE' }),
  });
  assert.equal(res.statusCode, 409);
  assert.equal(
    JSON.parse(res.body).message,
    'Inventory reservation is insufficient to complete delivery.',
  );
  assert.equal(db.tables.WinterAidPickupClaims.get('ALLOC-LIFE').status, 'IN_TRANSIT');
  assert.equal(db.tables.WinterAidAllocations.get('ALLOC-LIFE').status, 'IN_TRANSIT');
  assert.equal(db.tables.WinterAidInventory.get('C101#BLANKET').reserved, 5);
});

test('delivery proof validation rejects over-length or non-string fields with 400', async () => {
  reset();
  for (const patch of [
    { recipientName: 123 },
    { recipientName: 'A'.repeat(121) },
    { deliveryNote: 'B'.repeat(501) },
  ]) {
    const res = await handler({
      requestContext: v2Auth('POST', 'sub-vol-1'),
      rawPath: '/claims/deliver',
      body: JSON.stringify({ allocationId: 'ALLOC-LIFE', ...patch }),
    });
    assert.equal(res.statusCode, 400);
  }
  assert.equal(__stubState().sendCalls, 0);
});
