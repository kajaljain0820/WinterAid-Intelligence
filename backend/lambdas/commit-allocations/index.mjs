
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
    DynamoDBDocumentClient,
    TransactWriteCommand
} from "@aws-sdk/lib-dynamodb";
import { randomUUID } from "node:crypto";

const client = new DynamoDBClient({
    region: "ap-south-1"
});

const docClient = DynamoDBDocumentClient.from(client);

// Client-input problems (bad body shape, invalid allocation data) are signaled
// with this class so the handler can answer them with HTTP 400 instead of 500,
// while unexpected AWS/internal failures remain HTTP 500.
class ValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = "ValidationError";
    }
}

export const handler = async (event) => {
    try {
        // 1. Read the proposed allocation plan
        let body;
        try {
            body = JSON.parse(event.body || "{}");
        } catch {
            throw new ValidationError("Invalid JSON request body");
        }

        const allocations = body?.allocations;

        if (!Array.isArray(allocations) || allocations.length === 0) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    success: false,
                    message: "A valid allocation plan is required"
                })
            };
        }

        // 2. Prepare transaction data
        const inventoryUpdates = new Map();
        const requestUpdates = [];
        const historyRecords = [];

        const processedRequests = new Set();
        const now = new Date().toISOString();

        for (const allocation of allocations) {

            if (
                !allocation.requestId ||
                !allocation.shelterId ||
                !["BLANKET", "JACKET"].includes(allocation.itemType) ||
                !Number.isInteger(allocation.requested) ||
                allocation.requested <= 0 ||
                !Number.isInteger(allocation.allocated) ||
                allocation.allocated < 0 ||
                allocation.allocated > allocation.requested ||
                !Array.isArray(allocation.assignedCenters)
            ) {
                throw new ValidationError("Invalid allocation data");
            }

            // Skip requests receiving no resources
            if (allocation.allocated === 0) continue;

            // Prevent duplicate requests in one transaction
            if (processedRequests.has(allocation.requestId)) {
                throw new ValidationError("Duplicate request in allocation plan");
            }

            processedRequests.add(allocation.requestId);

            let assignedTotal = 0;
            const centersUsed = new Set();

            for (const assignment of allocation.assignedCenters) {

                const { centerId, quantity } = assignment;

                if (
                    !centerId ||
                    !Number.isInteger(quantity) ||
                    quantity <= 0 ||
                    centersUsed.has(centerId)
                ) {
                    throw new ValidationError("Invalid center assignment");
                }

                centersUsed.add(centerId);
                assignedTotal += quantity;

                const key = `${centerId}_${allocation.itemType}`;

                // Combine deductions for the same inventory item
                if (!inventoryUpdates.has(key)) {
                    inventoryUpdates.set(key, {
                        centerId,
                        itemType: allocation.itemType,
                        quantity: 0
                    });
                }

                inventoryUpdates.get(key).quantity += quantity;

                // Create an allocation history record
                historyRecords.push({
                    allocationId: randomUUID(),
                    requestId: allocation.requestId,
                    shelterId: allocation.shelterId,
                    centerId,
                    itemType: allocation.itemType,
                    quantity,
                    priorityScore: allocation.priorityScore,
                    status: "RESERVED",
                    createdAt: now
                });
            }

            if (assignedTotal !== allocation.allocated) {
                throw new ValidationError("Allocated quantity does not match center assignments");
            }

            const newStatus =
                allocation.allocated === allocation.requested
                    ? "ALLOCATED"
                    : "PARTIALLY_ALLOCATED";

            requestUpdates.push({
                requestId: allocation.requestId,
                shelterId: allocation.shelterId,
                itemType: allocation.itemType,
                requested: allocation.requested,
                allocated: allocation.allocated,
                status: newStatus
            });
        }

        if (requestUpdates.length === 0) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    success: false,
                    message: "No resources are available to reserve"
                })
            };
        }

        // 3. Build inventory update operations
        const transactItems = [];

        for (const item of inventoryUpdates.values()) {
            transactItems.push({
                Update: {
                    TableName: "WinterAidInventory",

                    Key: {
                        centerId: item.centerId,
                        itemType: item.itemType
                    },

                    UpdateExpression:
                        "SET available = available - :qty, reserved = reserved + :qty, updatedAt = :now",

                    ConditionExpression:
                        "available >= :qty",

                    ExpressionAttributeValues: {
                        ":qty": item.quantity,
                        ":now": now
                    }
                }
            });
        }

        // 4. Update each shelter request
        for (const request of requestUpdates) {
            transactItems.push({
                Update: {
                    TableName: "WinterAidShelterRequests",

                    Key: {
                        requestId: request.requestId
                    },

                    UpdateExpression:
                        "SET #status = :status, allocatedQuantity = :allocated, updatedAt = :now",

                    ConditionExpression:
                        "#status = :open AND shelterId = :shelter AND itemType = :item AND #quantity = :requested",

                    ExpressionAttributeNames: {
                        "#status": "status",
                        "#quantity": "quantity"
                    },

                    ExpressionAttributeValues: {
                        ":status": request.status,
                        ":allocated": request.allocated,
                        ":open": "OPEN",
                        ":shelter": request.shelterId,
                        ":item": request.itemType,
                        ":requested": request.requested,
                        ":now": now
                    }
                }
            });
        }

        // 5. Insert allocation history records
        for (const record of historyRecords) {
            transactItems.push({
                Put: {
                    TableName: "WinterAidAllocations",
                    Item: record,
                    ConditionExpression:
                        "attribute_not_exists(allocationId)"
                }
            });
        }

        // DynamoDB transactions support at most 100 operations
        if (transactItems.length > 100) {
            throw new ValidationError("Transaction exceeds DynamoDB operation limit");
        }

        // 6. Commit everything atomically
        await docClient.send(
            new TransactWriteCommand({
                TransactItems: transactItems
            })
        );

        return {
            statusCode: 200,
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                success: true,
                message: "Resources reserved successfully",
                requestsReserved: requestUpdates.length,
                inventoryItemsUpdated: inventoryUpdates.size,
                allocationRecordsCreated: historyRecords.length
            })
        };

    } catch (error) {
        console.error("Reservation failed:", error);

        const clientError =
            error instanceof ValidationError || error instanceof SyntaxError;

        const conflict =
            error.name === "TransactionCanceledException" ||
            error.name === "ConditionalCheckFailedException";

        const statusCode = clientError ? 400 : conflict ? 409 : 500;

        return {
            statusCode,
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                success: false,
                message: clientError
                    ? error.message
                    : conflict
                        ? "Reservation conflict. Stock or request status may have changed. Generate a fresh allocation plan."
                        : "Unable to reserve resources"
            })
        };
    }
};
