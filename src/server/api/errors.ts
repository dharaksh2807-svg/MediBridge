import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import type { ApiError } from "@/contracts/common";
export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function errorResponse(
  error: unknown,
  requestId = randomUUID(),
): Response {
  const status =
    error instanceof ApiFailure
      ? error.status
      : error instanceof ZodError
        ? 422
        : 500;
  const body: ApiError = {
    error: {
      code:
        error instanceof ApiFailure
          ? error.code
          : error instanceof ZodError
            ? "VALIDATION_ERROR"
            : "INTERNAL_ERROR",
      message:
        error instanceof ApiFailure
          ? error.message
          : error instanceof ZodError
            ? "Invalid request."
            : "The request could not be completed.",
      requestId,
    },
  };
  // Never serialize database errors, connection strings, credentials or submitted values.
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
