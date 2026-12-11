import { Logger } from "@blazetrails/ruby-compat/logger";
import { STDERR } from "@blazetrails/ruby-compat/io";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { isSymbol, stringToSym } from "@blazetrails/ruby-compat/symbol";

/** @internal */
let _logger: Logger | null = null;

/** @internal */
let _adapterWarnBehavior: unknown = ":warn";

export function adapterWarnBehavior(): unknown {
  return _adapterWarnBehavior;
}

export function setAdapterWarnBehavior(adapterWarnBehavior: unknown): void {
  _adapterWarnBehavior = adapterWarnBehavior;
}

export function setLogger(logger: Logger | null): void {
  _logger = logger;
}

export function logger(): Logger {
  return (_logger ??= defaultLogger());
}

export function adapterWarn(message: string): void {
  const envBehavior = env["LISTEN_GEM_ADAPTER_WARN_BEHAVIOR"];
  switch (envBehavior != null ? stringToSym(envBehavior) : adapterWarnBehaviorCallback(message)) {
    case ":log":
      logger().warn(message);
      break;
    case ":silent":
    case null:
    case undefined:
    case false:
      break;
    default:
      warn(message);
  }
}

/** @internal */
function defaultLogger(): Logger {
  const debugging = env["LISTEN_GEM_DEBUGGING"] ?? "";
  let level: number;
  if (/debug|2/i.test(debugging)) {
    level = Logger.DEBUG;
  } else if (/info|true|yes|1/i.test(debugging)) {
    level = Logger.INFO;
  } else if (/warn/i.test(debugging)) {
    level = Logger.WARN;
  } else if (/fatal/i.test(debugging)) {
    level = Logger.FATAL;
  } else {
    level = Logger.ERROR;
  }

  return new Logger(STDERR, { level });
}

/** @internal */
function adapterWarnBehaviorCallback(message: string): unknown {
  if (rbObjRespondTo(adapterWarnBehavior(), "call")) {
    const behavior = rbProcCall(adapterWarnBehavior(), message);
    if (isSymbol(behavior)) {
      return behavior;
    } else if (behavior === false || behavior == null) {
      return ":silent";
    } else {
      return ":warn";
    }
  } else {
    return adapterWarnBehavior();
  }
}
