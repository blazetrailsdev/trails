import { b } from "@blazetrails/ruby-compat/string/b";
import {
  rbStrByteindexM,
  rbStrBytesize,
  rbStrByteslice,
  rbStrGetbyte,
} from "@blazetrails/ruby-compat/string/byte-methods";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { ParseError } from "../keyspace-notifications.js";
import { Notification } from "./notification.js";

export const HEADER =
  /^__(keyspace|keyevent|subkeyspace|subkeyevent|subkeyspaceitem|subkeyspaceevent)@(\d+|\*)__:/;

export const COMMA = 0x2c;
export const PIPE = 0x7c;

type Parsed = [string, string, string[]];

export function parse(
  channel: string | Uint8Array,
  payload: string | Uint8Array,
  { pattern = null }: { pattern?: string | null } = {},
): Notification | null {
  channel = strNew(b(channel));
  payload = strNew(b(payload));
  const match = HEADER.exec(channel);
  if (match == null) return null;

  const family = match[1];
  const db = match[2] === "*" ? "*" : parseInt(match[2], 10);
  const rest = rbStrByteslice(channel, rbStrBytesize(match[0]), rbStrBytesize(channel))!;

  let parsed!: Parsed;
  switch (family) {
    case "keyspace":
      parsed = parseKeyspace(rest, payload, channel);
      break;
    case "keyevent":
      parsed = parseKeyevent(rest, payload, channel);
      break;
    case "subkeyspace":
      parsed = parseSubkeyspace(rest, payload, channel);
      break;
    case "subkeyevent":
      parsed = parseSubkeyevent(rest, payload, channel);
      break;
    case "subkeyspaceitem":
      parsed = parseSubkeyspaceitem(rest, payload, channel);
      break;
    case "subkeyspaceevent":
      parsed = parseSubkeyspaceevent(rest, payload, channel);
  }
  const [event, key, subkeys] = parsed;

  if (event === "") throw error("empty event name", channel, payload);

  return new Notification({
    family,
    db,
    event,
    key,
    subkeys,
    channel,
    payload,
    pattern,
  });
}

export function parseKeyspace(rest: string, payload: string, _channel: string): Parsed {
  return [payload, rest, []];
}

export function parseKeyevent(rest: string, payload: string, _channel: string): Parsed {
  return [rest, payload, []];
}

export function parseSubkeyspace(rest: string, payload: string, channel: string): Parsed {
  const bar = rbStrByteindexM(payload, "|");
  if (bar == null) throw error('missing "|" between event and subkeys', channel, payload);

  const event = rbStrByteslice(payload, 0, bar)!;
  const subkeys = parseSubkeyList(payload, bar + 1, channel);
  return [event, rest, subkeys];
}

export function parseSubkeyevent(rest: string, payload: string, channel: string): Parsed {
  const [key, pos] = readLengthPrefixed(payload, 0, channel);
  if (rbStrGetbyte(payload, pos) !== PIPE) throw error('missing "|" after key', channel, payload);

  const subkeys = parseSubkeyList(payload, pos + 1, channel);
  return [rest, key, subkeys];
}

export function parseSubkeyspaceitem(rest: string, payload: string, channel: string): Parsed {
  const newline = rbStrByteindexM(rest, "\n");
  if (newline == null) throw error('missing "\\n" between key and subkey', channel, payload);

  const key = rbStrByteslice(rest, 0, newline)!;
  const subkey = rbStrByteslice(rest, newline + 1, rbStrBytesize(rest))!;
  return [payload, key, [subkey]];
}

export function parseSubkeyspaceevent(rest: string, payload: string, channel: string): Parsed {
  const bar = rbStrByteindexM(rest, "|");
  if (bar == null) throw error('missing "|" between event and key', channel, payload);

  const event = rbStrByteslice(rest, 0, bar)!;
  const key = rbStrByteslice(rest, bar + 1, rbStrBytesize(rest))!;
  const subkeys = parseSubkeyList(payload, 0, channel);
  return [event, key, subkeys];
}

export function readLengthPrefixed(buf: string, pos: number, channel: string): [string, number] {
  const colon = rbStrByteindexM(buf, ":", pos);
  if (colon == null || colon === pos)
    throw error(`missing length prefix at byte ${pos}`, channel, buf);

  const lenStr = rbStrByteslice(buf, pos, colon - pos)!;
  if (!/^\d+$/.test(lenStr))
    throw error(`invalid length ${rbInspect(lenStr)} at byte ${pos}`, channel, buf);

  const len = Number(lenStr);
  if (len > rbStrBytesize(buf) - (colon + 1))
    throw error(`truncated value at byte ${colon + 1}`, channel, buf);

  return [rbStrByteslice(buf, colon + 1, len)!, colon + 1 + len];
}

export function parseSubkeyList(buf: string, pos: number, channel: string): string[] {
  const subkeys: string[] = [];
  const size = rbStrBytesize(buf);
  if (pos >= size) throw error(`missing subkey list at byte ${pos}`, channel, buf);

  for (;;) {
    let value: string;
    [value, pos] = readLengthPrefixed(buf, pos, channel);
    subkeys.push(value);
    if (pos === size) break;
    if (rbStrGetbyte(buf, pos) !== COMMA) throw error(`expected "," at byte ${pos}`, channel, buf);

    pos += 1;
  }
  return subkeys;
}

export function error(message: string, channel: string, payload: string): ParseError {
  return new ParseError(`malformed keyspace notification: ${message}`, { channel, payload });
}
