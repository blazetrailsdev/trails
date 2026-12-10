import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class BaseError extends StandardError {}

export class ProtocolError extends BaseError {
  constructor(replyType: unknown) {
    super(
      `
        Got '${String(replyType)}' as initial reply byte.
        If you're in a forking environment, such as Unicorn, you need to
        connect to Redis after forking.
      `.replace(/(?:^|\n)\s*/g, " "),
    );
  }
}

export class CommandError extends BaseError {}

export class PermissionError extends CommandError {}

export class WrongTypeError extends CommandError {}

export class OutOfMemoryError extends CommandError {}

export class NoScriptError extends CommandError {}

export class BaseConnectionError extends BaseError {}

export class CannotConnectError extends BaseConnectionError {}

export class ConnectionError extends BaseConnectionError {}

export class TimeoutError extends BaseConnectionError {}

export class InheritedError extends BaseConnectionError {}

export class ReadOnlyError extends BaseConnectionError {}

export class InvalidClientOptionError extends BaseError {}

export class SubscriptionError extends BaseError {}
