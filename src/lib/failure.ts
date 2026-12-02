/**
 * One error voice (x-patterns-01): a failure title says what didn't happen
 * ("Piece not created"), and the body says why in people's words and what to
 * do next. Exception text, HTTP statuses and database messages never reach
 * the screen; only messages the server wrote for people pass through
 * (@tatious/ui describeFailure reads `userFacing`).
 */

import { describeFailure as sharedDescribeFailure } from "@tatious/ui";

/** A non-2xx response. `userFacing` when the server's message was written for people (a 4xx with an `error`). */
export class RequestError extends Error {
  readonly status: number;
  readonly userFacing: boolean;

  constructor(status: number, message: string, userFacing: boolean) {
    super(message);
    this.name = "RequestError";
    this.status = status;
    this.userFacing = userFacing;
  }
}

/** Builds the error for a failed response from its parsed body. */
export function requestError(status: number, body: unknown): RequestError {
  const message =
    body && typeof body === "object" && "error" in body && typeof body.error === "string"
      ? body.error
      : "";
  const userFacing = Boolean(message) && status >= 400 && status < 500 && status !== 401;
  return new RequestError(status, message || `Request failed (${status})`, userFacing);
}

const CONNECTION = "Check your connection and try again.";

/** The body line for a failure: the server's own words when written for people, otherwise `fallback`. */
export function describeFailure(error: unknown, fallback = CONNECTION): string {
  // fetch() rejects with a TypeError when the network is down.
  if (error instanceof TypeError) return CONNECTION;
  return sharedDescribeFailure(error, fallback);
}
