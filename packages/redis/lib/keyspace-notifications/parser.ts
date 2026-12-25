import * as Parser from "./parser.js";
import { b } from "@blazetrails/ruby-compat/string/b";
import { byteslice } from "@blazetrails/ruby-compat/string/byte-methods";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { KeyspaceNotifications, ParseError } from "../keyspace-notifications.js";
import { Notification } from "./notification.js";

export const HEADER =
  /^__(keyspace|keyevent|subkeyspace|subkeyevent|subkeyspaceitem|subkeyspaceevent)@(\d+|\*)__:/;

export const COMMA = 0x2c;
export const PIPE = 0x7c;

/**
 * @missingRailsArgs new — PERMANENT
 * @inventedArm rbGetKwargs — PERMANENT
 */
export function parse(
  channel: string | Uint8Array,
  payload: string | Uint8Array,
  { pattern = null, ...keywords }: { pattern?: string | null } = {},
): Notification | null {
  rbGetKwargs(keywords, []);
  channel = b(channel);
  payload = b(payload);
  const match = HEADER.exec(strNew(channel));
  if (match == null) return null;

  const family = match[1];
  const db = match[2] === "*" ? "*" : parseInt(match[2], 10);
  const rest = byteslice(channel, match[0].length, channel.length)!;

  let event!: string, key!: string, subkeys!: string[];
  switch (family) {
    case "keyspace":
      [event, key, subkeys] = parseKeyspace(rest, payload, channel);
      break;
    case "keyevent":
      [event, key, subkeys] = parseKeyevent(rest, payload, channel);
      break;
    case "subkeyspace":
      [event, key, subkeys] = parseSubkeyspace(rest, payload, channel);
      break;
    case "subkeyevent":
      [event, key, subkeys] = parseSubkeyevent(rest, payload, channel);
      break;
    case "subkeyspaceitem":
      [event, key, subkeys] = parseSubkeyspaceitem(rest, payload, channel);
      break;
    case "subkeyspaceevent":
      [event, key, subkeys] = parseSubkeyspaceevent(rest, payload, channel);
  }

  if (event === "") throw error("empty event name", channel, payload);

  return new Notification({
    family,
    db,
    event,
    key,
    subkeys,
    channel: strNew(channel),
    payload: strNew(payload),
    pattern,
  });
}

export function parseKeyspace(
  rest: Uint8Array,
  payload: Uint8Array,
  _channel: Uint8Array,
): [string, string, string[]] {
  return [strNew(payload), strNew(rest), []];
}

export function parseKeyevent(
  rest: Uint8Array,
  payload: Uint8Array,
  _channel: Uint8Array,
): [string, string, string[]] {
  return [strNew(rest), strNew(payload), []];
}

export function parseSubkeyspace(
  rest: Uint8Array,
  payload: Uint8Array,
  channel: Uint8Array,
): [string, string, string[]] {
  const bar = payload.indexOf(PIPE);
  if (bar === -1) throw error('missing "|" between event and subkeys', channel, payload);

  const event = strNew(byteslice(payload, 0, bar)!);
  const subkeys = parseSubkeyList(payload, bar + 1, channel);
  return [event, strNew(rest), subkeys];
}

export function parseSubkeyevent(
  rest: Uint8Array,
  payload: Uint8Array,
  channel: Uint8Array,
): [string, string, string[]] {
  const [key, pos] = readLengthPrefixed(payload, 0, channel);
  if (payload[pos] !== PIPE) throw error('missing "|" after key', channel, payload);

  const subkeys = parseSubkeyList(payload, pos + 1, channel);
  return [strNew(rest), key, subkeys];
}

export function parseSubkeyspaceitem(
  rest: Uint8Array,
  payload: Uint8Array,
  channel: Uint8Array,
): [string, string, string[]] {
  const newline = rest.indexOf(0x0a);
  if (newline === -1) throw error('missing "\\n" between key and subkey', channel, payload);

  const key = strNew(byteslice(rest, 0, newline)!);
  const subkey = strNew(byteslice(rest, newline + 1, rest.length)!);
  return [strNew(payload), key, [subkey]];
}

export function parseSubkeyspaceevent(
  rest: Uint8Array,
  payload: Uint8Array,
  channel: Uint8Array,
): [string, string, string[]] {
  const bar = rest.indexOf(PIPE);
  if (bar === -1) throw error('missing "|" between event and key', channel, payload);

  const event = strNew(byteslice(rest, 0, bar)!);
  const key = strNew(byteslice(rest, bar + 1, rest.length)!);
  const subkeys = parseSubkeyList(payload, 0, channel);
  return [event, key, subkeys];
}

export function readLengthPrefixed(
  buf: Uint8Array,
  pos: number,
  channel: Uint8Array,
): [string, number] {
  const colon = buf.indexOf(0x3a, pos);
  if (colon === -1 || colon === pos)
    throw error(`missing length prefix at byte ${pos}`, channel, buf);

  const lenStr = byteslice(buf, pos, colon - pos)!;
  if (!/^\d+$/.test(strNew(lenStr)))
    throw error(`invalid length ${rbInspect(lenStr)} at byte ${pos}`, channel, buf);

  const len = Number(strNew(lenStr));
  if (len > buf.length - (colon + 1))
    throw error(`truncated value at byte ${colon + 1}`, channel, buf);

  return [strNew(byteslice(buf, colon + 1, len)!), colon + 1 + len];
}

export function parseSubkeyList(buf: Uint8Array, pos: number, channel: Uint8Array): string[] {
  const subkeys: string[] = [];
  const size = buf.length;
  if (pos >= size) throw error(`missing subkey list at byte ${pos}`, channel, buf);

  for (;;) {
    let value: string;
    [value, pos] = readLengthPrefixed(buf, pos, channel);
    subkeys.push(value);
    if (pos === size) break;
    if (buf[pos] !== COMMA) throw error(`expected "," at byte ${pos}`, channel, buf);

    pos += 1;
  }
  return subkeys;
}

export function error(message: string, channel: Uint8Array, payload: Uint8Array): ParseError {
  return new ParseError(`malformed keyspace notification: ${message}`, {
    channel: strNew(channel),
    payload: strNew(payload),
  });
}

KeyspaceNotifications.Parser = Parser;
