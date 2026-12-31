import "../constants.read-only.generated.js";
import { Error } from "../errors.js";
import { Wrapper } from "./wrapper.js";

export class WriteAttempted extends Error {
  constructor(message: string | null = null) {
    super(message ?? "write attempted while in read only mode");
  }
}

export class ReadOnly extends Wrapper {
  static readonly WRITE_METHODS: readonly string[] = [
    "import",
    "add",
    "remove",
    "clear",
    "enable",
    "disable",
    "setSyncVersion",
  ];

  static readonly WriteAttempted: typeof WriteAttempted = WriteAttempted;

  override isReadOnly(): boolean {
    return true;
  }

  /** @internal */
  override async wrap(
    method: string,
    ...args: [...unknown[], block: () => Promise<unknown>]
  ): Promise<unknown> {
    if (ReadOnly.WRITE_METHODS.includes(method)) throw new WriteAttempted();

    return await (args.at(-1) as () => Promise<unknown>)();
  }
}
