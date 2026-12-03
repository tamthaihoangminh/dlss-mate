import type { Failure } from "@shared/types";

/** An error meant for the user: `code` is stable, `message` is a full sentence. */
export class AppError extends Error {
  readonly code: string;
  readonly details: string | undefined;

  constructor(code: string, message: string, details?: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.details = details;
  }
}

/** Turns anything thrown into a failure the window can show, without leaking internals. */
export function toFailure(error: unknown): Failure {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message, details: error.details };
  }
  if (error instanceof Error) {
    const code = (error as Error & { code?: unknown }).code;
    const text = String(error.message || error.name);
    return {
      code: typeof code === "string" ? code : "unexpected",
      message: "Something went wrong that DLSS Mate did not expect.",
      details: text.slice(0, 500),
    };
  }
  return { code: "unexpected", message: "Something went wrong that DLSS Mate did not expect." };
}
