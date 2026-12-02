// Types for vite.config.ts, which imports the dev middleware from design.js.
import type { IncomingMessage, ServerResponse } from "node:http";

export function classicDevMiddleware(options: { classicPath: string }): (
  req: IncomingMessage,
  res: ServerResponse,
  next: (err?: unknown) => void,
) => void;
