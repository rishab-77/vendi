import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }

  if (_req.method === "DELETE" && error && typeof error === "object" &&
      "code" in error && error.code === "P2003") {
    res.status(409).json({ error: "Deletion blocked. Other records still depend on this item." });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({ error: "Invalid request data" });
    return;
  }

  res.status(500).json({ error: "Internal server error" });
};