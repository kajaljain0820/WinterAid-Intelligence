// Local test stub for "@aws-sdk/lib-dynamodb".
//
// Provides the exports the Lambda imports (DynamoDBDocumentClient,
// TransactWriteCommand, GetCommand) with deterministic, in-process behavior:
//   - TransactWriteCommand records its constructor input for assertions.
//   - GetCommand records its input and returns an injectable lookup result,
//     used to simulate reading the idempotency marker.
//   - DynamoDBDocumentClient.from() returns a send() wrapper that routes
//     writes to an injectable implementation and reads to another, capturing
//     every command seen.
// Tests control outcomes through __setSendBehavior / __setGetBehavior and
// reset state through __resetStub. No network or AWS service is contacted.

export class TransactWriteCommand {
  constructor(input) {
    this.input = input;
    this.name = 'TransactWriteCommand';
  }
}

export class GetCommand {
  constructor(input) {
    this.input = input;
    this.name = 'GetCommand';
  }
}

export class ScanCommand {
  constructor(input) {
    this.input = input;
    this.name = 'ScanCommand';
  }
}

const state = {
  sendImpl: async () => ({}),
  getImpl: async () => ({}),
  scanImpl: async () => ({ Items: [] }),
  lastCommand: null,
  lastGetCommand: null,
  lastScanCommand: null,
  sendCalls: 0,
  getCalls: 0,
  scanCalls: 0,
};

export const DynamoDBDocumentClient = {
  from(_client) {
    return {
      send: async (command) => {
        if (command instanceof ScanCommand) {
          state.lastScanCommand = command;
          state.scanCalls += 1;
          return state.scanImpl(command);
        }
        if (command instanceof GetCommand) {
          state.lastGetCommand = command;
          state.getCalls += 1;
          return state.getImpl(command);
        }
        state.lastCommand = command;
        state.sendCalls += 1;
        return state.sendImpl(command);
      },
    };
  },
};

export function __setSendBehavior(impl) {
  state.sendImpl = impl;
}

export function __setGetBehavior(impl) {
  state.getImpl = impl;
}

export function __setScanBehavior(impl) {
  state.scanImpl = impl;
}

export function __resetStub() {
  state.sendImpl = async () => ({});
  state.getImpl = async () => ({});
  state.scanImpl = async () => ({ Items: [] });
  state.lastCommand = null;
  state.lastGetCommand = null;
  state.lastScanCommand = null;
  state.sendCalls = 0;
  state.getCalls = 0;
  state.scanCalls = 0;
}

export function __stubState() {
  return state;
}
