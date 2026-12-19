// Local test stub for "@aws-sdk/lib-dynamodb".
//
// Provides the two exports the Lambda imports (DynamoDBDocumentClient and
// TransactWriteCommand) with deterministic, in-process behavior:
//   - TransactWriteCommand records its constructor input for assertions.
//   - DynamoDBDocumentClient.from() returns a send() wrapper that delegates to
//     an injectable implementation and captures the last command seen.
// Tests control outcomes through __setSendBehavior and reset state through
// __resetStub. No network or AWS service is ever contacted.

export class TransactWriteCommand {
  constructor(input) {
    this.input = input;
    this.name = 'TransactWriteCommand';
  }
}

const state = {
  sendImpl: async () => ({}),
  lastCommand: null,
  sendCalls: 0,
};

export const DynamoDBDocumentClient = {
  from(_client) {
    return {
      send: async (command) => {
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

export function __resetStub() {
  state.sendImpl = async () => ({});
  state.lastCommand = null;
  state.sendCalls = 0;
}

export function __stubState() {
  return state;
}
