// WinterAidLocations Lambda: read-only lookup endpoint for Pune + PCMC demo
// shelter and collection center metadata. Serves GET /shelters, GET /centers,
// and unauthenticated OPTIONS preflight for CORS.
//
// Supports both API Gateway HTTP API (v2) and REST API (v1) payload formats.

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({ region: "ap-south-1" });
const docClient = DynamoDBDocumentClient.from(client);

const SHELTERS_TABLE = "WinterAidShelters";
const CENTERS_TABLE = "WinterAidCenters";

const CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "GET,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization"
};

function getHttpMethod(event) {
    return String(
        event?.requestContext?.http?.method ?? event?.httpMethod ?? "GET"
    ).toUpperCase();
}

function getRequestPath(event) {
    return event?.rawPath ?? event?.path ?? event?.resource ?? "";
}

async function scanAll(tableName) {
    const items = [];
    let exclusiveStartKey;
    do {
        const result = await docClient.send(
            new ScanCommand({
                TableName: tableName,
                ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {})
            })
        );
        if (Array.isArray(result?.Items)) {
            items.push(...result.Items);
        }
        exclusiveStartKey = result?.LastEvaluatedKey;
    } while (exclusiveStartKey);
    return items;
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

        if (method !== "GET") {
            return {
                statusCode: 405,
                headers: CORS_HEADERS,
                body: JSON.stringify({
                    success: false,
                    message: "Method not allowed"
                })
            };
        }

        const path = getRequestPath(event);

        if (path.endsWith("/shelters")) {
            const shelters = await scanAll(SHELTERS_TABLE);
            return {
                statusCode: 200,
                headers: CORS_HEADERS,
                body: JSON.stringify({
                    success: true,
                    count: shelters.length,
                    shelters
                })
            };
        }

        if (path.endsWith("/centers")) {
            const centers = await scanAll(CENTERS_TABLE);
            return {
                statusCode: 200,
                headers: CORS_HEADERS,
                body: JSON.stringify({
                    success: true,
                    count: centers.length,
                    centers
                })
            };
        }

        return {
            statusCode: 404,
            headers: CORS_HEADERS,
            body: JSON.stringify({
                success: false,
                message: "Route not found"
            })
        };
    } catch (error) {
        console.error("Locations lookup failed:", error);
        return {
            statusCode: 500,
            headers: CORS_HEADERS,
            body: JSON.stringify({
                success: false,
                message: "Unable to load location data"
            })
        };
    }
};
