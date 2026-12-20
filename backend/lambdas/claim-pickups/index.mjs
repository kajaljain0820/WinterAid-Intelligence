// WinterAidClaimPickups Lambda: volunteer claiming and delivery lifecycle for
// committed allocation pickups. Serves:
//   - GET  /claims             (list non-personal claim records)
//   - POST /claims             (claim or re-claim: RESERVED/RELEASED -> CLAIMED/PICKED_UP)
//   - POST /claims/release     (release: CLAIMED/PICKED_UP -> RELEASED/RESERVED)
//   - POST /claims/in-transit  (dispatch: CLAIMED/PICKED_UP -> IN_TRANSIT)
//   - POST /claims/deliver     (complete: IN_TRANSIT -> DELIVERED + inventory deduction)
// All transitions are single atomic DynamoDB transactions with verified
// Cognito JWT `sub` ownership enforcement.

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

class NotFoundError extends Error {
    constructor(message) {
        super(message);
        this.name = "NotFoundError";
    }
}

const CLAIMS_TABLE = "WinterAidPickupClaims";
const ALLOCATIONS_TABLE = "WinterAidAllocations";
const REQUESTS_TABLE = "WinterAidShelterRequests";
const INVENTORY_TABLE = "WinterAidInventory";

const MAX_RECIPIENT_NAME_LENGTH = 120;
const MAX_DELIVERY_NOTE_LENGTH = 500;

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

function parseDeliveryProof(body) {
    let recipientName = null;
    let deliveryNote = null;

    if (body.recipientName !== undefined && body.recipientName !== null) {
        if (typeof body.recipientName !== "string") {
            throw new ValidationError("recipientName must be a string");
        }
        const trimmed = body.recipientName.trim();
        if (trimmed.length > MAX_RECIPIENT_NAME_LENGTH) {
            throw new ValidationError(
                `recipientName must be at most ${MAX_RECIPIENT_NAME_LENGTH} characters`
            );
        }
        recipientName = trimmed || null;
    }

    if (body.deliveryNote !== undefined && body.deliveryNote !== null) {
        if (typeof body.deliveryNote !== "string") {
            throw new ValidationError("deliveryNote must be a string");
        }
        const trimmed = body.deliveryNote.trim();
        if (trimmed.length > MAX_DELIVERY_NOTE_LENGTH) {
            throw new ValidationError(
                `deliveryNote must be at most ${MAX_DELIVERY_NOTE_LENGTH} characters`
            );
        }
        deliveryNote = trimmed || null;
    }

    return { recipientName, deliveryNote };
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

function getAction(event) {
    const path = getRequestPath(event).replace(/\/+$/, "");
    if (path.endsWith("/claims/release")) return "release";
    if (path.endsWith("/claims/in-transit")) return "in-transit";
    if (path.endsWith("/claims/deliver")) return "deliver";
    if (path.endsWith("/claims")) return "claim";
    return "unknown";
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
            { Code: "None" },
            { Code: "ConditionalCheckFailed" }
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

async function markInTransit(allocationId, volunteerId, now) {
    await docClient.send(
        new TransactWriteCommand({
            TransactItems: [
                {
                    Update: {
                        TableName: CLAIMS_TABLE,
                        Key: { allocationId },
                        UpdateExpression:
                            "SET #status = :inTransit, inTransitAt = :now, updatedAt = :now",
                        ConditionExpression: "#status = :claimed AND volunteerId = :vol",
                        ExpressionAttributeNames: { "#status": "status" },
                        ExpressionAttributeValues: {
                            ":inTransit": "IN_TRANSIT",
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
                        UpdateExpression:
                            "SET #status = :inTransit, inTransitAt = :now, updatedAt = :now",
                        ConditionExpression: "#status = :picked AND pickedUpBy = :vol",
                        ExpressionAttributeNames: { "#status": "status" },
                        ExpressionAttributeValues: {
                            ":inTransit": "IN_TRANSIT",
                            ":picked": "PICKED_UP",
                            ":vol": volunteerId,
                            ":now": now
                        }
                    }
                }
            ]
        })
    );
}

async function markDelivered(allocationId, volunteerId, now, proof) {
    const allocationResult = await docClient.send(
        new GetCommand({
            TableName: ALLOCATIONS_TABLE,
            Key: { allocationId }
        })
    );
    const allocation = allocationResult?.Item;
    if (!allocation) {
        throw new NotFoundError("Allocation not found.");
    }
    if (
        !allocation.centerId ||
        !allocation.itemType ||
        !Number.isInteger(allocation.quantity) ||
        allocation.quantity <= 0
    ) {
        const error = new Error("Pickup allocation not found or invalid");
        error.name = "ConditionalCheckFailedException";
        error.CancellationReasons = [
            { Code: "None" },
            { Code: "ConditionalCheckFailed" },
            { Code: "None" }
        ];
        throw error;
    }

    const claimUpdateParts = [
        "#status = :delivered",
        "deliveredAt = :now",
        "updatedAt = :now"
    ];
    const claimValues = {
        ":delivered": "DELIVERED",
        ":inTransit": "IN_TRANSIT",
        ":vol": volunteerId,
        ":now": now
    };
    if (proof.recipientName) {
        claimUpdateParts.push("recipientName = :recipientName");
        claimValues[":recipientName"] = proof.recipientName;
    }
    if (proof.deliveryNote) {
        claimUpdateParts.push("deliveryNote = :deliveryNote");
        claimValues[":deliveryNote"] = proof.deliveryNote;
    }

    await docClient.send(
        new TransactWriteCommand({
            TransactItems: [
                {
                    Update: {
                        TableName: CLAIMS_TABLE,
                        Key: { allocationId },
                        UpdateExpression: `SET ${claimUpdateParts.join(", ")}`,
                        ConditionExpression: "#status = :inTransit AND volunteerId = :vol",
                        ExpressionAttributeNames: { "#status": "status" },
                        ExpressionAttributeValues: claimValues
                    }
                },
                {
                    Update: {
                        TableName: ALLOCATIONS_TABLE,
                        Key: { allocationId },
                        UpdateExpression:
                            "SET #status = :delivered, deliveredAt = :now, updatedAt = :now",
                        ConditionExpression:
                            "#status = :inTransit AND pickedUpBy = :vol AND centerId = :center AND itemType = :item AND #quantity = :qty",
                        ExpressionAttributeNames: {
                            "#status": "status",
                            "#quantity": "quantity"
                        },
                        ExpressionAttributeValues: {
                            ":delivered": "DELIVERED",
                            ":inTransit": "IN_TRANSIT",
                            ":vol": volunteerId,
                            ":now": now,
                            ":center": allocation.centerId,
                            ":item": allocation.itemType,
                            ":qty": allocation.quantity
                        }
                    }
                },
                {
                    Update: {
                        TableName: INVENTORY_TABLE,
                        Key: {
                            centerId: allocation.centerId,
                            itemType: allocation.itemType
                        },
                        UpdateExpression:
                            "SET reserved = reserved - :qty, totalStock = totalStock - :qty, updatedAt = :now",
                        ConditionExpression:
                            "reserved >= :qty AND totalStock >= :qty",
                        ExpressionAttributeValues: {
                            ":qty": allocation.quantity,
                            ":now": now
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
        ...(item.releasedAt ? { releasedAt: item.releasedAt } : {}),
        ...(item.inTransitAt ? { inTransitAt: item.inTransitAt } : {}),
        ...(item.deliveredAt ? { deliveredAt: item.deliveredAt } : {}),
        ...(item.recipientName ? { recipientName: item.recipientName } : {}),
        ...(item.deliveryNote ? { deliveryNote: item.deliveryNote } : {})
    }));
}

export const handler = async (event) => {
    const action = getAction(event);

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

        if (action === "unknown") {
            return {
                statusCode: 404,
                headers: CORS_HEADERS,
                body: JSON.stringify({
                    success: false,
                    message: "Route not found"
                })
            };
        }

        const body = parseBody(event);
        const allocationId = requireAllocationId(body);

        if (action === "release") {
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

        if (action === "in-transit") {
            await markInTransit(allocationId, volunteerId, now);
            return {
                statusCode: 200,
                headers: CORS_HEADERS,
                body: JSON.stringify({
                    success: true,
                    message: "Pickup marked in transit",
                    allocationId,
                    volunteerId,
                    status: "IN_TRANSIT",
                    inTransitAt: now
                })
            };
        }

        if (action === "deliver") {
            const proof = parseDeliveryProof(body);
            await markDelivered(allocationId, volunteerId, now, proof);
            return {
                statusCode: 200,
                headers: CORS_HEADERS,
                body: JSON.stringify({
                    success: true,
                    message: "Pickup marked delivered",
                    allocationId,
                    volunteerId,
                    status: "DELIVERED",
                    deliveredAt: now,
                    ...(proof.recipientName ? { recipientName: proof.recipientName } : {}),
                    ...(proof.deliveryNote ? { deliveryNote: proof.deliveryNote } : {})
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
        const notFoundError = error instanceof NotFoundError;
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
        if (authError || notFoundError || clientError) {
            message = error.message;
        } else if (conflict) {
            const reasons = Array.isArray(error.CancellationReasons)
                ? error.CancellationReasons
                : [];
            const firstFailed = reasons.findIndex((reason) => {
                const code = reason?.Code ?? reason?.reason;
                return code && code !== "None";
            });
            if (action === "claim" && firstFailed === 0) {
                message = "Pickup already claimed by another volunteer.";
            } else if (action === "claim" && firstFailed === 2) {
                message =
                    "The underlying shelter request is no longer active or has insufficient quantity.";
            } else if (action === "claim") {
                message = "Pickup is not available to claim.";
            } else if (action === "release" && firstFailed === 0) {
                message = "Only the claiming volunteer can release this pickup.";
            } else if (action === "release") {
                message = "Pickup state changed. Refresh and try again.";
            } else if (action === "in-transit" && firstFailed === 0) {
                message = "Only the claiming volunteer can mark an active claim as in transit.";
            } else if (action === "in-transit") {
                message = "Pickup is not in a valid state to mark as in transit.";
            } else if (action === "deliver" && firstFailed === 2) {
                message = "Inventory reservation is insufficient to complete delivery.";
            } else if (action === "deliver" && (firstFailed === 0 || firstFailed === 1)) {
                message = "Only the claiming volunteer can deliver an in-transit pickup.";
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
                : notFoundError
                    ? 404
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
