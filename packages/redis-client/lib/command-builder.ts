import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { RedisClient } from "./redis-client.js";

/** @noRailsEquivalent PERMANENT */
export type Command = (string | Uint8Array)[];

/** @noRailsEquivalent PERMANENT */
export type CommandArgs = unknown[] | { toA(): unknown[] };

/** @noRailsEquivalent PERMANENT */
export interface CommandGenerator {
  generate(args: CommandArgs, kwargs?: Record<string, unknown> | null): Command;
}

export const CommandBuilder = {
  generate(args: CommandArgs, kwargs: Record<string, unknown> | null = null): Command {
    args = Array.isArray(args) ? args : args.toA();
    const size = args.length;
    let command: Command = new Array<string | Uint8Array>(size);
    let index = 0;
    while (index < size) {
      const arg = args[index];
      if (typeof arg === "string" || arg instanceof Uint8Array) {
        command[index] = arg;
      } else if (typeof arg === "number" || typeof arg === "bigint") {
        command[index] = String(arg);
      } else {
        command = flattenArgs(args);
        break;
      }
      index += 1;
    }

    if (kwargs !== null) {
      for (const [key, value] of Object.entries(kwargs)) {
        if (value != null && value !== false) {
          if (value === true) {
            command.push(key);
          } else if (typeof value === "string" || value instanceof Uint8Array) {
            command.push(key, value);
          } else if (typeof value === "number" || typeof value === "bigint") {
            command.push(key, String(value));
          } else {
            throw new TypeError(
              `Unsupported command argument type: ${rbModName(rbObjClass(value)) as string}`,
            );
          }
        }
      }
    }

    if (command.length === 0) {
      throw new ArgumentError("can't issue an empty redis command");
    }

    return command;
  },
};

/** @internal */
function flattenArgs(args: unknown[]): Command {
  const command = args.flatMap((element): unknown[] => {
    if (element instanceof Map) {
      return [...(element as Map<unknown, unknown>)].flat();
    } else if (
      element !== null &&
      typeof element === "object" &&
      [Object.prototype, null].includes(Object.getPrototypeOf(element) as object | null)
    ) {
      return Object.entries(element).flat();
    } else if (typeof (element as { toAry?: unknown } | null)?.toAry === "function") {
      return (element as { toAry(): unknown[] }).toAry();
    } else {
      return Array.isArray(element) ? element : [element];
    }
  });

  return command.map((element) => {
    if (typeof element === "string" || element instanceof Uint8Array) {
      return element;
    } else if (typeof element === "number" || typeof element === "bigint") {
      return String(element);
    } else {
      throw new TypeError(
        `Unsupported command argument type: ${rbModName(rbObjClass(element)) as string}`,
      );
    }
  });
}

RedisClient.CommandBuilder = CommandBuilder;
