// ESM resolve hook that redirects only the two AWS SDK bare specifiers the
// Lambda imports to the local test stubs. Every other specifier — including
// node builtins — falls through to Node's default resolution, so the Lambda
// source is loaded byte-for-byte and merely talks to stub modules.

const STUBS = new Map([
  ['@aws-sdk/client-dynamodb', new URL('./stubs/client-dynamodb.mjs', import.meta.url).href],
  ['@aws-sdk/lib-dynamodb', new URL('./stubs/lib-dynamodb.mjs', import.meta.url).href],
]);

export function resolve(specifier, context, next) {
  const stubUrl = STUBS.get(specifier);
  if (stubUrl) {
    return { url: stubUrl, shortCircuit: true };
  }
  return next(specifier, context);
}
