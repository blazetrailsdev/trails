import { BaseError } from "./errors.js";

export class ParseError extends BaseError {
  readonly channel: string | null;
  readonly payload: string | null;

  constructor(
    message: string,
    { channel = null, payload = null }: { channel?: string | null; payload?: string | null } = {},
  ) {
    super(message);
    this.channel = channel;
    this.payload = payload;
  }
}
