const T = `Temporal`;
const IPADDR = `import("@blazetrails/ruby-compat").IPAddr`;
const TWZ = `import("@blazetrails/activesupport").TimeWithZone`;
const FLOAT = `import("@blazetrails/ruby-compat/numeric").Float`;
const TIME = `import("@blazetrails/date").Time`;

export const ATTRIBUTE_TYPE_MAP: Record<string, string> = {
  string: "string",
  text: "string",
  immutable_string: "string",
  uuid: "string",
  inet: IPADDR,
  cidr: IPADDR,
  citext: "string",
  integer: "number",
  big_integer: "bigint",
  bigint: "number | bigint",
  float: FLOAT,
  decimal: "number",
  boolean: "boolean",
  date: `${T}.PlainDate`,
  datetime: `${TWZ} | ${TIME}`,
  timestamp: `${T}.PlainDateTime`,
  timestamptz: `${T}.Instant`,
  time: `${TWZ} | ${TIME}`,
  json: "unknown",
  jsonb: "unknown",
  hstore: "Record<string, string | null>",
  binary: "Uint8Array",
  array: "unknown[]",
  value: "unknown",
};

export function tsTypeFor(trailsType: string, timeZoneAware?: boolean): string {
  if ((trailsType === "datetime" || trailsType === "time") && timeZoneAware !== undefined) {
    return timeZoneAware ? TWZ : TIME;
  }
  return ATTRIBUTE_TYPE_MAP[trailsType] ?? "unknown";
}

export const ATTRIBUTE_CAST_INPUT_MAP: Record<string, string> = {
  string: "number | boolean",
  text: "number | boolean",
  immutable_string: "number | boolean",
  uuid: "",
  inet: "string",
  cidr: "string",
  citext: "number | boolean",
  integer: "string | bigint",
  big_integer: "number | string",
  bigint: "string",
  float: "number | string | bigint",
  decimal: "string | bigint",
  boolean: "string | number",
  date: "string | { toDate(): unknown }",
  datetime: `string | ${TIME}`,
  timestamp: "string",
  timestamptz: "string",
  time: `string | ${TIME}`,
  json: "",
  jsonb: "",
  hstore: "",
  binary: "string",
  array: "string",
  value: "",
};

export function writerTsTypeFor(trailsType: string, readerType: string): string {
  if (!Object.hasOwn(ATTRIBUTE_TYPE_MAP, trailsType) || readerType === "unknown") return "unknown";
  const extra = ATTRIBUTE_CAST_INPUT_MAP[trailsType];
  if (!extra) return readerType;
  const reader = readerType.split(" | ");
  return [...reader, ...extra.split(" | ").filter((t) => !reader.includes(t))].join(" | ");
}
