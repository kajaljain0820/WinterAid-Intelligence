// WinterAidClaimPickups Lambda: volunteer claiming of committed allocation
// pickups. Serves POST /claims (claim), POST /claims/release (release), and
// GET /claims (list). Claiming and releasing are single DynamoDB transactions
// with conditionals, so two volunteers racing for the same bundle resolve to
// exactly one winner and inventory/request state is never touched.

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
    DynamoDBDocumentClient,
    ScanCommand,
    TransactWriteCommand
} from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({ region: "ap-south-1" });
const docClient = DynamoDBDocumentClient.from(client);

const CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN || "*"
};

class ValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = "ValidationError";
    }
}

const CLAIMS_TABLE = "WinterAidPickupClaims";
const ALLOCATIONS_TABLE = "WinterAidAllocations";

function parseBody(event) {
    let body;
    try {
        body = JSON.parse(event.body || "{}");
    } catch {
        throw new ValidationError("Invalid JSON request body");
    }
    return body ?? {};
}

function requireIds(body) {
    const allocationId =
        typeof body.allocationId === "string" && body.allocationId.trim() !== ""
            ? body.allocationId
            : null;
    const volunteerId =
        typeof body.volunteerId === "string" && body.volunteerId.trim() !== ""
            ? body.volunteerId
            : null;
    if (!allocationId || !volunteerId) {
        throw new ValidationError("allocationId and volunteerId are required");
    }
    return { allocationId, volunteerId };
}

function isReleaseRequest(event) {
    const path = event.path ?? event.resource ?? "";
    return path.includes("/release");
}

async function claimPickup(allocationId, volunteerId, now) {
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
                        ConditionExpression: "attribute_not_exists(allocationId)"
                    }
                },
                {
                    Update: {
                        TableName: ALLOCATIONS_TABLE,
                        Key: { allocationId },
                        UpdateExpression:
                            "SET #status = :picked, pickedUpBy = :vol, updatedAt = :now",
                        ConditionExpression: "#status = :reserved",
                        ExpressionAttributeNames: { "#status": "status" },
                        ExpressionAttributeValues: {
                            ":picked": "PICKED_UP",
                            ":reserved": "RESERVED",
                            ":vol": volunteerId,
                            ":now": now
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
    return Array.isArray(result?.Items) ? result.Items : [];
}

export const handler = async (event) => {
    try {
        const now = new Date().toISOString();

        if ((event.httpMethod ?? "GET") === "GET") {
            const claims = await listClaims();
            return {
                statusCode: 200,
                headers: CORS_HEADERS,
                body: JSON.stringify({ success: true, count: claims.length, claims })
            };
        }

        const body = parseBody(event);
        const { allocationId, volunteerId } = requireIds(body);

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
        if (clientError) {
            message = error.message;
        } else if (conflict) {
            const reasons = Array.isArray(error.CancellationReasons)
                ? error.CancellationReasons
                : [];
            const firstFailed = reasons.findIndex(
                (reason) => reason?.reason && reason.reason !== "None"
            );
            const releasing = isReleaseRequest(event);
            if (!releasing && firstFailed === 0) {
                message = "Pickup already claimed by another volunteer.";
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
            statusCode: clientError ? 400 : conflict || retryable ? 409 : 500,
            headers: CORS_HEADERS,
            body: JSON.stringify({ success: false, message })
        };
    }
};
