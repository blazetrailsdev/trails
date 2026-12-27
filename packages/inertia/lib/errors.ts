import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class Error extends StandardError {}

export class DoublePrecognitionError extends StandardError {
  constructor() {
    super(
      "You can only call precognition once per action, use a form object to validate multiple models.",
    );
  }
}

export interface SSRErrorOptions {
  type?: string | null;
  hint?: string | null;
  browserApi?: string | null;
  stack?: string | null;
  sourceLocation?: string | null;
}

export class SSRError extends Error {
  readonly type: string | null;
  readonly hint: string | null;
  readonly browserApi: string | null;
  readonly sourceLocation: string | null;

  constructor(
    message: string | null = null,
    {
      type = null,
      hint = null,
      browserApi = null,
      stack = null,
      sourceLocation = null,
    }: SSRErrorOptions = {},
  ) {
    super(message ?? undefined);
    this.type = type;
    this.hint = hint;
    this.browserApi = browserApi;
    this.stack = stack ?? undefined;
    this.sourceLocation = sourceLocation;
  }

  static fromResponse(body: Record<string, string | null | undefined>): SSRError {
    return new this(body["error"] ?? "Unknown SSR error", {
      type: body["type"],
      hint: body["hint"],
      browserApi: body["browserApi"],
      stack: body["stack"],
      sourceLocation: body["sourceLocation"],
    });
  }
}
