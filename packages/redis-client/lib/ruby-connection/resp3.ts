import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbInspect, rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { CommandError, Error as RedisClientError, RedisClient } from "../redis-client.js";

export class Error extends RedisClientError {}
export class UnknownType extends Error {}
export class SyntaxError extends Error {}

/** @noRailsEquivalent PERMANENT */
export interface RESP3Source {
  getbyte(deadline: number | null): number | null | Promise<number | null>;
  getsChomp(deadline: number | null): string | Promise<string>;
  getsInteger(deadline: number | null): number | bigint | Promise<number | bigint>;
  getsSignedInteger(deadline: number | null): number | bigint | Promise<number | bigint>;
  readChomp(bytes: number, deadline: number | null): string | Promise<string>;
  skip(offset: number, deadline: number | null): null | Promise<null>;
}

/** @noRailsEquivalent PERMANENT */
export type CommandBuffer = (string | Uint8Array)[];

type Deadline = number | null;

interface Dumper {
  dump(object: unknown, buffer: CommandBuffer): void;
}

const EOL = "\r\n";
const EOL_SIZE = 2;
const DUMP_TYPES = Object.freeze({
  string: "dumpString",
  number: "dumpNumeric",
  bigint: "dumpNumeric",
} as const);

const INTEGER_LINES: readonly string[] = Object.freeze(
  Array.from({ length: 128 }, (_, i) => `${i}\r\n`),
);

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _append(buffer: CommandBuffer, string: string | Uint8Array): void {
  const last = buffer.length - 1;
  if (typeof string === "string" && typeof buffer[last] === "string") buffer[last] += string;
  else buffer.push(string);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 * @perf 3x — PERMANENT
 */
function _isThenable<T>(value: T | Promise<T>): value is Promise<T> {
  return value instanceof Promise;
}

export const RESP3 = {
  Error,
  UnknownType,
  SyntaxError,
  EOL,
  EOL_SIZE,
  DUMP_TYPES,

  dump(command: unknown[], buffer: CommandBuffer | null = null): CommandBuffer {
    buffer ??= RESP3.newBuffer();
    const start = buffer.length;
    const tail = buffer.at(-1);
    const size = command.length;
    _append(buffer, `*${INTEGER_LINES[size] ?? `${size}\r\n`}`);
    let index = 0;
    while (index < size) {
      const element = command[index];
      if (typeof element === "string" || element instanceof Uint8Array) {
        RESP3.dumpString(element, buffer);
      } else {
        buffer.length = start;
        if (tail !== undefined) buffer[start - 1] = tail;
        return RESP3.dumpFlattened(command, buffer);
      }
      index += 1;
    }
    return buffer;
  },

  dumpFlattened(command: unknown[], buffer: CommandBuffer): CommandBuffer {
    command = command.flatMap((element): unknown[] => {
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
    return RESP3.dumpArray(command, buffer);
  },

  load(io: RESP3Source, deadline: Deadline = null): unknown {
    return RESP3.parse(io, deadline);
  },

  newBuffer(): CommandBuffer {
    return [];
  },

  dumpAny(object: unknown, buffer: CommandBuffer): void {
    const type = object instanceof Uint8Array ? "string" : typeof object;
    if (!Object.hasOwn(DUMP_TYPES, type)) {
      throw new TypeError(
        `Unsupported command argument type: ${rbModName(rbObjClass(object)) as string}`,
      );
    }
    const method = DUMP_TYPES[type as keyof typeof DUMP_TYPES];
    const dumpers: Record<typeof method, Dumper["dump"]> = RESP3;
    dumpers[method](object, buffer);
  },

  dumpArray(array: unknown[], buffer: CommandBuffer): CommandBuffer {
    const size = array.length;
    _append(buffer, `*${INTEGER_LINES[size] ?? `${size}\r\n`}`);
    for (const item of array) {
      RESP3.dumpAny(item, buffer);
    }
    return buffer;
  },

  dumpNumeric(numeric: number | bigint, buffer: CommandBuffer): void {
    RESP3.dumpString(String(numeric), buffer);
  },

  dumpString(string: string | Uint8Array, buffer: CommandBuffer): void {
    if (typeof string === "string" && !string.isWellFormed()) string = b(string);
    if (typeof string === "string") {
      const bytesize = Buffer.byteLength(string);
      _append(buffer, `$${INTEGER_LINES[bytesize] ?? `${bytesize}\r\n`}${string}${EOL}`);
    } else {
      const bytesize = string.length;
      _append(buffer, `$${INTEGER_LINES[bytesize] ?? `${bytesize}\r\n`}`);
      _append(buffer, string);
      _append(buffer, EOL);
    }
  },

  parse(io: RESP3Source, deadline: Deadline): unknown {
    const type = io.getbyte(deadline);
    const when = (type: number | null): unknown => {
      switch (type) {
        case 36:
          return RESP3.parseBlob(io, deadline);
        case 42:
          return RESP3.parseArray(io, deadline);
        case 58:
          return RESP3.parseInteger(io, deadline);
        case 43:
          return RESP3.parseString(io, deadline);
        case 37:
          return RESP3.parseMap(io, deadline);
        case 95:
          return RESP3.parseNull(io, deadline);
        case 45:
          return RESP3.parseError(io, deadline);
        case 44:
          return RESP3.parseDouble(io, deadline);
        case 35:
          return RESP3.parseBoolean(io, deadline);
        case 126:
          return RESP3.parseSet(io, deadline);
        case 62:
          return RESP3.parseArray(io, deadline);
        case 61:
          return RESP3.parseVerbatimString(io, deadline);
        case 40:
          return RESP3.parseBigInteger(io, deadline);
        case null:
          throw new SyntaxError("Unexpected end of stream");
        default:
          throw new UnknownType(`Unknown sigil type: ${rbInspect(String.fromCharCode(type))}`);
      }
    };
    return _isThenable(type) ? type.then(when) : when(type);
  },

  parseString(io: RESP3Source, deadline: Deadline): string | Promise<string> {
    return io.getsChomp(deadline);
  },

  parseError(io: RESP3Source, deadline: Deadline): unknown {
    const parseString = RESP3.parseString(io, deadline);
    return _isThenable(parseString)
      ? parseString.then((parseString) => CommandError.parse(parseString))
      : CommandError.parse(parseString);
  },

  parseBoolean(io: RESP3Source, deadline: Deadline): unknown {
    const line = io.getsChomp(deadline);
    const when = (value: string): boolean => {
      switch (value) {
        case "t":
          return true;
        case "f":
          return false;
        default:
          throw new SyntaxError(`Expected \`t\` or \`f\` after \`#\`, got: ${value}`);
      }
    };
    return _isThenable(line) ? line.then(when) : when(line);
  },

  parseArray(io: RESP3Source, deadline: Deadline): unknown {
    const size = io.getsInteger(deadline);
    if (_isThenable(size)) {
      return size.then((size) => RESP3.parseSequence(io, Number(size), deadline));
    }
    return RESP3.parseSequence(io, Number(size), deadline);
  },

  parseSet(io: RESP3Source, deadline: Deadline): unknown {
    const size = io.getsInteger(deadline);
    if (_isThenable(size)) {
      return size.then((size) => RESP3.parseSequence(io, Number(size), deadline));
    }
    return RESP3.parseSequence(io, Number(size), deadline);
  },

  parseMap(io: RESP3Source, deadline: Deadline): unknown {
    const size = io.getsInteger(deadline);
    const hash: Record<string, unknown> = {};
    const times = (size: number | bigint, index: number): unknown => {
      for (; index < size; index++) {
        const at = index;
        const key = RESP3.parse(io, deadline);
        const value = _isThenable(key)
          ? key.then(async (key) => _store(hash, key, await RESP3.parse(io, deadline)))
          : RESP3.parse(io, deadline);
        if (_isThenable(value)) {
          return value.then((value) => {
            if (!_isThenable(key)) _store(hash, key, value);
            return times(size, at + 1);
          });
        }
        _store(hash, key, value);
      }
      return hash;
    };
    return _isThenable(size) ? size.then((size) => times(size, 0)) : times(size, 0);
  },

  parseSequence(
    io: RESP3Source,
    size: number,
    deadline: Deadline,
  ): unknown[] | null | Promise<unknown[]> {
    if (size < 0) return null;

    const array = new Array<unknown>(size);
    const times = (index: number): unknown[] | Promise<unknown[]> => {
      for (; index < size; index++) {
        const at = index;
        const element = RESP3.parse(io, deadline);
        if (_isThenable(element)) {
          return element.then((element) => {
            array[at] = element;
            return times(at + 1);
          });
        }
        array[at] = element;
      }
      return array;
    };
    return times(0);
  },

  parseInteger(io: RESP3Source, deadline: Deadline): unknown {
    return io.getsSignedInteger(deadline);
  },

  parseBigInteger(io: RESP3Source, deadline: Deadline): unknown {
    const line = io.getsChomp(deadline);
    if (_isThenable(line)) return line.then((line) => kernelInteger(line, 10));
    return kernelInteger(line, 10);
  },

  parseDouble(io: RESP3Source, deadline: Deadline): unknown {
    const line = io.getsChomp(deadline);
    const when = (value: string): number => {
      switch (value) {
        case "nan":
          return NaN;
        case "inf":
          return Infinity;
        case "-inf":
          return -Infinity;
        default:
          return kernelFloat(value);
      }
    };
    return _isThenable(line) ? line.then(when) : when(line);
  },

  parseNull(io: RESP3Source, deadline: Deadline): unknown {
    return io.skip(EOL_SIZE, deadline);
  },

  parseBlob(io: RESP3Source, deadline: Deadline): string | null | Promise<string | null> {
    const bytesize = io.getsInteger(deadline);
    if (_isThenable(bytesize)) {
      return bytesize.then((bytesize) =>
        bytesize < 0 ? null : io.readChomp(Number(bytesize), deadline),
      );
    }
    if (bytesize < 0) return null;

    return io.readChomp(Number(bytesize), deadline);
  },

  parseVerbatimString(io: RESP3Source, deadline: Deadline): unknown {
    const blob = RESP3.parseBlob(io, deadline);
    if (_isThenable(blob)) return blob.then((blob) => blob!.slice(4));
    return blob!.slice(4);
  },
};

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _store(hash: Record<string, unknown>, key: unknown, value: unknown): void {
  if (key === "__proto__") {
    Object.defineProperty(hash, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  } else hash[String(key)] = value;
}

RedisClient.RESP3 = RESP3;
