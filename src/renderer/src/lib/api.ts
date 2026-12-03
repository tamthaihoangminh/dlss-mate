import type { RequestInput, RequestResults } from "@shared/api";
import type { RequestName } from "@shared/channels";
import type { Failure, Snapshot } from "@shared/types";

/** A request the main process refused, with the sentence it wrote for the user. */
export class RequestError extends Error {
  readonly code: string;
  readonly details: string | undefined;

  constructor(failure: Failure) {
    super(failure.message);
    this.name = "RequestError";
    this.code = failure.code;
    this.details = failure.details;
  }
}

/** Requests that carry nothing. They are found from the rules: their input is void. */
type VoidRequest = { [N in RequestName]: undefined extends RequestInput<N> ? N : never }[RequestName];
type ValueRequest = Exclude<RequestName, VoidRequest>;

/** Sends one named request and gives back its result, or throws a RequestError. */
export function request<N extends VoidRequest>(name: N, input?: undefined): Promise<RequestResults[N]>;
export function request<N extends ValueRequest>(name: N, input: RequestInput<N>): Promise<RequestResults[N]>;
export async function request(name: RequestName, input?: unknown): Promise<unknown> {
  const result = await window.dlssMate.request(name, input as RequestInput<RequestName>);
  if (!result.ok) throw new RequestError(result.error);
  return result.data;
}

/** The sentence to show for anything a request threw. */
export function describe(error: unknown): string {
  if (error instanceof RequestError) return error.details ? `${error.message} (${error.details})` : error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong that DLSS Mate did not expect.";
}

export function isSnapshot(value: unknown): value is Snapshot {
  return typeof value === "object" && value !== null && "state" in value && "games" in value;
}
