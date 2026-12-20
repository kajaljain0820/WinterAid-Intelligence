// WinterAidClaimPickups Lambda: volunteer claiming of committed allocation
// pickups. Serves POST /claims (claim), POST /claims/release (release), and
// GET /claims (list). Claiming and releasing are single DynamoDB transactions
// with conditionals, so two volunteers racing for the same bundle resolve to
// exactly one winner and inventory/request state is never touched.

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
    DynamoDBDocumentClient,
    GetCommand,
    ScanCommand,
    TransactWriteCommand
} from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({ region: "ap-south-1" });
const docClient = DynamoDBDocumentClient.from(client);

const CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization"
};

class ValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = "ValidationError";
    }
}

class UnauthorizedError extends Error {
    constructor(message) {
        super(message);
        this.name = "UnauthorizedError";
    }
}

const CLAIMS_TABLE = "WinterAidPickupClaims";
const ALLOCATIONS_TABLE = "WinterAidAllocations";
const REQUESTS_TABLE = "WinterAidShelterRequests";

function parseBody(event) {
    let body;
    try {
        body = JSON.parse(event.body || "{}");
    } catch {
        throw new ValidationError("Invalid JSON request body");
    }
    return body ?? {};
}

function requireAllocationId(body) {
    const allocationId =
        typeof body.allocationId === "string" && body.allocationId.trim() !== ""
            ? body.allocationId
            : null;
    if (!allocationId) {
        throw new ValidationError("allocationId is required");
    }
    return allocationId;
}

function getAuthenticatedVolunteerId(event) {
    // API Gateway verifies the Cognito JWT before invoking this Lambda and
    // populates verified claims on requestContext.authorizer:
    //   - HTTP API v2 JWT authorizer: authorizer.jwt.claims.sub
    //   - REST API v1 Cognito authorizer: authorizer.claims.sub
    const sub =
        event?.requestContext?.authorizer?.jwt?.claims?.sub ??
        event?.requestContext?.authorizer?.claims?.sub;
    if (typeof sub !== "string" || sub.trim() === "") {
        throw new UnauthorizedError("Authentication required");
    }
    return sub;
}

function getHttpMethod(event) {
    return String(
        event?.requestContext?.http?.method ?? event?.httpMethod ?? "GET"
    ).toUpperCase();
}

function getRequestPath(event) {
    return event?.rawPath ?? event?.path ?? event?.resource ?? "";
}

function isReleaseRequest(event) {
    return getRequestPath(event).includes("/release");
}

async function claimPickup(allocationId, volunteerId, now) {
    const allocationResult = await docClient.send(
        new GetCommand({
            TableName: ALLOCATIONS_TABLE,
            Key: { allocationId }
        })
    );
    const allocation = allocationResult?.Item;
    if (
        !allocation ||
        !allocation.requestId ||
        !allocation.shelterId ||
        !allocation.itemType ||
        !Number.isInteger(allocation.quantity) ||
        allocation.quantity <= 0
    ) {
        const error = new Error("Pickup allocation not found or invalid");
        error.name = "ConditionalCheckFailedException";
        error.CancellationReasons = [
            { reason: "None" },
            { reason: "ConditionalCheckFailed" }
        ];
        throw error;
    }

    await docClient.send(
        new TransactWriteCommand({
            TransactItems: [
                {
                    Put: {
                        TableName: CLAIMS_TABLE,
                        Item: {
                            allocationId,
                            volunteerId,
                            status: "CLAIMED",
                            claimedAt: now
                        },
                        ConditionExpression:
                            "attribute_not_exists(allocationId) OR #status = :released",
                        ExpressionAttributeNames: { "#status": "status" },
                        ExpressionAttributeValues: { ":released": "RELEASED" }
                    }
                },
                {
                    Update: {
                        TableName: ALLOCATIONS_TABLE,
                        Key: { allocationId },
                        UpdateExpression:
                            "SET #status = :picked, pickedUpBy = :vol, updatedAt = :now",
                        ConditionExpression:
                            "#status = :reserved AND requestId = :reqId AND shelterId = :shelter AND itemType = :item AND #quantity = :qty",
                        ExpressionAttributeNames: {
                            "#status": "status",
                            "#quantity": "quantity"
                        },
                        ExpressionAttributeValues: {
                            ":picked": "PICKED_UP",
                            ":reserved": "RESERVED",
                            ":vol": volunteerId,
                            ":now": now,
                            ":reqId": allocation.requestId,
                            ":shelter": allocation.shelterId,
                            ":item": allocation.itemType,
                            ":qty": allocation.quantity
                        }
                    }
                },
                {
                    ConditionCheck: {
                        TableName: REQUESTS_TABLE,
                        Key: { requestId: allocation.requestId },
                        ConditionExpression:
                            "attribute_exists(requestId) AND #status IN (:allocated, :partial) AND shelterId = :shelter AND itemType = :item AND #quantity >= :qty AND allocatedQuantity <= #quantity",
                        ExpressionAttributeNames: {
                            "#status": "status",
                            "#quantity": "quantity"
                        },
                        ExpressionAttributeValues: {
                            ":allocated": "ALLOCATED",
                            ":partial": "PARTIALLY_ALLOCATED",
                            ":shelter": allocation.shelterId,
                            ":item": allocation.itemType,
                            ":qty": allocation.quantity
                        }
                    }
                }
            ]
        })
    );
}

async function releasePickup(allocationId, volunteerId, now) {
    await docClient.send(
        new TransactWriteCommand({
            TransactItems: [
                {
                    Update: {
                        TableName: CLAIMS_TABLE,
                        Key: { allocationId },
                        UpdateExpression: "SET #status = :released, releasedAt = :now",
                        ConditionExpression: "#status = :claimed AND volunteerId = :vol",
                        ExpressionAttributeNames: { "#status": "status" },
                        ExpressionAttributeValues: {
                            ":released": "RELEASED",
                            ":claimed": "CLAIMED",
                            ":vol": volunteerId,
                            ":now": now
                        }
                    }
                },
                {
                    Update: {
                        TableName: ALLOCATIONS_TABLE,
                        Key: { allocationId },
                        UpdateExpression: "SET #status = :reserved REMOVE pickedUpBy",
                        ConditionExpression: "#status = :picked AND pickedUpBy = :vol",
                        ExpressionAttributeNames: { "#status": "status" },
                        ExpressionAttributeValues: {
                            ":reserved": "RESERVED",
                            ":picked": "PICKED_UP",
                            ":vol": volunteerId
                        }
                    }
                }
            ]
        })
    );
}

async function listClaims() {
    const result = await docClient.send(
        new ScanCommand({ TableName: CLAIMS_TABLE })
    );
    const items = Array.isArray(result?.Items) ? result.Items : [];
    // Explicitly project non-personal claim fields only (never expose PII).
    return items.map((item) => ({
        allocationId: item.allocationId,
        volunteerId: item.volunteerId,
        status: item.status,
        claimedAt: item.claimedAt,
        ...(item.releasedAt ? { releasedAt: item.releasedAt } : {})
    }));
}

export const handler = async (event) => {
    try {
        const method = getHttpMethod(event);

        if (method === "OPTIONS") {
            return {
                statusCode: 204,
                headers: CORS_HEADERS,
                body: ""
            };
        }

        const volunteerId = getAuthenticatedVolunteerId(event);
        const now = new Date().toISOString();

        if (method === "GET") {
            const claims = await listClaims();
            return {
                statusCode: 200,
                headers: CORS_HEADERS,
                body: JSON.stringify({ success: true, count: claims.length, claims })
            };
        }

        const body = parseBody(event);
        const allocationId = requireAllocationId(body);

        if (isReleaseRequest(event)) {
            await releasePickup(allocationId, volunteerId, now);
            return {
                statusCode: 200,
                headers: CORS_HEADERS,
                body: JSON.stringify({
                    success: true,
                    message: "Pickup released successfully",
                    allocationId,
                    volunteerId
                })
            };
        }

        await claimPickup(allocationId, volunteerId, now);
        return {
            statusCode: 200,
            headers: CORS_HEADERS,
            body: JSON.stringify({
                success: true,
                message: "Pickup claimed successfully",
                allocationId,
                volunteerId
            })
        };
    } catch (error) {
        console.error("Pickup claim operation failed:", error);

        const authError = error instanceof UnauthorizedError;
        const clientError =
            error instanceof ValidationError || error instanceof SyntaxError;

        const conflict =
            error.name === "TransactionCanceledException" ||
            error.name === "ConditionalCheckFailedException";

        const retryable =
            error.name === "TransactionConflictException" ||
            error.name === "ThrottlingException" ||
            error.name === "ProvisionedThroughputExceededException" ||
            error.name === "RequestLimitExceeded";

        let message = null;
        if (authError || clientError) {
            message = error.message;
        } else if (conflict) {
            const reasons = Array.isArray(error.CancellationReasons)
                ? error.CancellationReasons
                : [];
            const firstFailed = reasons.findIndex((reason) => {
                const code = reason?.Code ?? reason?.reason;
                return code && code !== "None";
            });
            const releasing = isReleaseRequest(event);
            if (!releasing && firstFailed === 0) {
                message = "Pickup already claimed by another volunteer.";
            } else if (!releasing && firstFailed === 2) {
                message =
                    "The underlying shelter request is no longer active or has insufficient quantity.";
            } else if (!releasing) {
                message = "Pickup is not available to claim.";
            } else if (releasing && firstFailed === 0) {
                message = "Only the claiming volunteer can release this pickup.";
            } else {
                message = "Pickup state changed. Refresh and try again.";
            }
        } else if (retryable) {
            message = "Pickup operation throttled. Retry the same action.";
        } else {
            message = "Unable to process pickup operation";
        }

        return {
            statusCode: authError
                ? 401
                : clientError
                    ? 400
                    : conflict || retryable
                        ? 409
                        : 500,
            headers: CORS_HEADERS,
            body: JSON.stringify({ success: false, message })
        };
    }
};
