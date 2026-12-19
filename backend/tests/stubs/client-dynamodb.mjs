// Local test stub for "@aws-sdk/client-dynamodb".
//
// Replaces the real SDK client class so the Lambda module can be imported and
// exercised without any AWS credentials, endpoints, or network activity.

export class DynamoDBClient {
  constructor(_config) {
    // Configuration (region, credentials) is intentionally ignored: no real
    // client is ever constructed.
  }
}
