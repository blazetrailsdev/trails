import { toD } from "./sibling.js";
import { unescapeString, type StructureSqlDialect } from "./sql-tokens.js";

type Options = Record<string, unknown>;
type ColumnType = [type: string, options: Options];

const POSTGRESQL: Record<string, string> = {
  "character varying": "string",
  character: "string",
  "double precision": "float",
  real: "float",
  numeric: "decimal",
  smallint: "integer",
  bytea: "binary",
  timestamp: "datetime",
  "timestamp with time zone": "timestamptz",
};
const MYSQL: Record<string, string> = { varchar: "string", char: "string", varbinary: "binary" };
Object.assign(MYSQL, { double: "float", year: "integer", tinyint: "integer", smallint: "integer" });
Object.assign(MYSQL, { mediumint: "integer", int: "integer" });
const MYSQL_LIMITS: Record<string, number> = { tinyint: 1, smallint: 2, mediumint: 3, double: 53 };

function decimal([precision, scale]: readonly number[]): Options {
  return { precision, ...(scale ? { scale } : {}) };
}

function postgresqlType(sqlType: string, enums: ReadonlySet<string>): ColumnType {
  const read =
    /^([\w."]+(?: varying| precision)?)(?:\(([\d,]+)\))?( with(?:out)? time zone)?(\[\])*$/;
  const [, name = "", args = "", zone = "", array] = read.exec(sqlType) ?? [];
  if (name === "") return [sqlType, {}];
  const zoned = zone === " without time zone" ? "" : zone;
  const base = name.replace(/^public\./, "").replaceAll('"', "") + zoned;
  const isArray = array === undefined ? {} : { array: true };
  if (enums.has(base)) return ["enum", { enum_type: base, ...isArray }];
  const numbers = args === "" ? [] : args.split(",").map(Number);
  const unqualified = base.split(".").at(-1)!.replace(" ", "_");
  const type = Object.hasOwn(POSTGRESQL, base) ? POSTGRESQL[base] : unqualified;
  const [first] = numbers;
  const options: Options = { ...isArray };
  if (type === "decimal") Object.assign(options, decimal(numbers));
  else if (type === "datetime") options.precision = first ?? null;
  else if (/^(timestamptz|time|interval)/.test(type)) options.precision = first;
  else if (type === "money") options.scale = 2;
  else if (base === "smallint") options.limit = 2;
  else if (base === "real") options.limit = 24;
  else options.limit = first;
  return [type, options];
}

function mysqlType(sqlType: string): ColumnType {
  const [, name = "", args = ""] = /^(\w+)(?:\((.*)\))?/s.exec(sqlType.toLowerCase()) ?? [];
  if (name === "enum" || name === "set") return [sqlType, {}];
  const unsigned = /\bunsigned\b/i.test(sqlType) ? { unsigned: true } : {};
  const numbers = args === "" ? [] : args.split(",").map(Number);
  const [first] = numbers;
  const [, size, kind] = /^(tiny|medium|long)?(text|blob)$/.exec(name) ?? [];
  if (kind) return [kind === "blob" ? "binary" : "text", size ? { size } : {}];
  if (name === "tinyint" && first === 1) return ["boolean", {}];
  const type = Object.hasOwn(MYSQL, name) ? MYSQL[name] : name;
  if (type === "string") return [type, { limit: sqlType === "varchar(255)" ? undefined : first }];
  if (type === "binary") return [type, { limit: first }];
  if (type === "decimal") return [type, { ...decimal(numbers), ...unsigned }];
  if (type === "datetime") return [type, { precision: first ?? null }];
  if (type === "timestamp" && first === 6) return [type, {}];
  if (type === "timestamp" || type === "time") return [type, { precision: first }];
  return [type, { limit: MYSQL_LIMITS[name], ...unsigned }];
}

const SQLITE = {
  ...{ "^bigint": "bigint", "^json": "json", "decimal|numeric|number": "decimal" },
  ...{ "double|float": "float", "datetime|timestamp": "datetime", time: "time", date: "date" },
  ...{ int: "integer", "text|clob": "text", "binary|blob": "binary", char: "string" },
  boolean: "boolean",
};

function sqliteType(sqlType: string): ColumnType {
  const numbers = [...sqlType.matchAll(/(?<=\([\d\s,]*)\d+(?=[\d\s,]*\))/g)].map(Number);
  const type =
    Object.entries(SQLITE).find(([p]) => new RegExp(p, "i").test(sqlType))?.[1] ?? sqlType;
  const [first] = numbers;
  if (type === "decimal") return [type, decimal(numbers)];
  if (type === "datetime") return [type, { precision: first ?? null }];
  if (type === "date" || type === "time") return [type, { precision: first }];
  return [type, { limit: type === "bigint" ? undefined : first }];
}

export function columnType(
  sqlType: string,
  dialect: StructureSqlDialect,
  enums: ReadonlySet<string>,
): ColumnType {
  if (dialect === "postgresql") return postgresqlType(sqlType, enums);
  return dialect === "mysql" ? mysqlType(sqlType) : sqliteType(sqlType);
}

const TIMES = ["datetime", "time", "timestamp", "timestamptz"];
function timeDefault(value: string, type: string): string | null {
  if (value.startsWith("0000")) return null;
  const text = `${type === "time" ? "2000-01-01 " : ""}${value}`;
  const time = Date.parse(/:.*[+-]\d\d/.test(text) ? text : `${text}Z`);
  return Number.isNaN(time) ? value : new Date(time).toISOString().slice(0, 19).replace("T", " ");
}

function intervalDefault(value: string): string {
  const part = (count = "", unit: string) => (Number(count) ? `${Number(count)}${unit}` : "");
  const [, sign, ...clock] = /(-?)(\d+):(\d+):([\d.]+)/.exec(value) ?? [];
  const days = ["y", "m", "d"].map((unit) => new RegExp(`(-?\\d+) ${unit}`).exec(value)?.[1]);
  const date = days.map((count, i) => part(count, "YMD"[i])).join("");
  const time = clock.map((count, i) => part(`${sign}${count}`, "HMS"[i])).join("");
  return time === "" && date !== "" ? `P${date}` : `P${date}T${time || "0S"}`;
}

const bytesOf = (hex: string) => (hex.match(/../g) ?? []).map((byte) => parseInt(byte, 16));
const fromHex = (hex: string): string => String.fromCharCode(...bytesOf(hex));

const RANGES: Record<string, string> = {
  ...{ int4range: "integer", int8range: "bigint", numrange: "decimal" },
  ...{ daterange: "date", tsrange: "timestamp", tstzrange: "timestamptz" },
};
const RANGE = /^([[(])("(?:[^"\\]|""|\\.)*"|[^,"]*),("(?:[^"\\]|""|\\.)*"|[^,"]*)([\])])$/s;
const INFINITE = /^(-?)infinity$/i;

function rangeDefault(value: string, subtype: string): unknown {
  if (["empty", ""].includes(value)) return null;
  const [, start, from, to, end] = RANGE.exec(value) ?? [];
  if (start === undefined) return value;
  const bounds = [from, to].map((quoted, i) => {
    const [, unquoted] = /^"(.*)"$/s.exec(quoted) ?? [];
    const bound = unquoted?.replaceAll('""', '"').replaceAll("\\\\", "\\") ?? quoted;
    return bound || ["-infinity", "infinity"][i];
  });
  const [begin, finish] = bounds.map((bound) => {
    const [, sign] = INFINITE.exec(bound) ?? [];
    return sign === undefined ? castDefault(bound, subtype, {}) : { $code: `${sign}Infinity` };
  });
  if (start === "(" && !INFINITE.test(bounds[0])) return value;
  return { $range: [begin, finish, end === ")"] };
}

function castDefault(value: string, type: string, { precision, scale, bare }: Options): unknown {
  if (["float", "date", ...TIMES].includes(type) && /^(-?infinity|NaN)$/i.test(value)) {
    return { $code: value.replace("inf", "Inf") };
  }
  if (TIMES.includes(type)) return timeDefault(value, type);
  if (Object.hasOwn(RANGES, type)) return rangeDefault(value, RANGES[type]);
  const isWhole = /^(integer|bigint)$/.test(type) || (type === "decimal" && precision && !scale);
  const isNumber = isWhole || type === "float" || type === "decimal";
  if (isNumber && (value.trim() === "" || (isWhole && bare === "false"))) return null;
  const number = { true: "1", false: "0" }[String(bare)] ?? value;
  const whole = String(BigInt(/^\s*\+?(-?\d+)/.exec(number)?.[1] ?? 0));
  switch (type) {
    case "integer":
    case "bigint":
      return Number.isSafeInteger(Number(whole)) ? Number(whole) : { $code: whole };
    case "float":
      return parseFloat(number) || 0;
    case "interval":
      return intervalDefault(value);
    case "binary":
      return value.startsWith("\\x") ? { $bytes: bytesOf(value.slice(2)) } : value;
    case "decimal":
      if (isWhole) return whole;
      return (scale ? toD(number).round(Number(scale), "half_up") : toD(number)).toString("F");
    case "boolean":
      return ["1", "t", "true"].includes(value.toLowerCase());
    case "json":
    case "jsonb":
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    default:
      return value;
  }
}

const FUNCTIONS: Record<StructureSqlDialect, RegExp> = {
  postgresql: /\w+\(.*\)|\(.*\)::\w+|CURRENT_DATE|CURRENT_TIMESTAMP/,
  mysql: /^(?!NULL$)/i,
  sqlite: /\w+\(.*\)|CURRENT_TIME|CURRENT_DATE|CURRENT_TIMESTAMP|\|\|/,
};

function literal(expression: string, dialect: StructureSqlDialect): string | undefined {
  if (dialect === "postgresql") {
    const quoted = /^[(B]?'(.*)'.*::"?([\w. ]+)"?(?:\[\])?$/s.exec(expression);
    if (quoted?.[1] === "now" && quoted[2] === "date") return undefined;
    const bare = /^(true|false)$|^\(?(-?\d+(?:\.\d*)?)\)?(?:::bigint)?$/.exec(expression);
    return quoted?.[1].replaceAll("''", "'") ?? bare?.[1] ?? bare?.[2];
  }
  if (dialect === "mysql" && /^b?'/.test(expression)) {
    return expression.startsWith("b") ? expression : unescapeString(expression.slice(1, -1));
  }
  const [, single, double, bare, hex] =
    /^'([^|]*)'$|^"([^|]*)"$|^(-?\d+(?:\.\d*)?|true|false)$|x'(.*)'/i.exec(expression) ?? [];
  return (
    single?.replaceAll("''", "'") ?? double?.replaceAll('""', '"') ?? bare ?? (hex && fromHex(hex))
  );
}

export function defaultValue(
  sql: string,
  type: string,
  dialect: StructureSqlDialect,
  options: Options,
): unknown {
  const expression = dialect === "sqlite" ? sql.replace(/^\((.*)\)$/s, "$1").trim() : sql;
  const hex = { postgresql: /(?!)/, mysql: /^0x(.*)$/i, sqlite: /^x'(.*)'$/i }[dialect];
  const blob = type === "binary" && hex.exec(expression);
  if (blob) return { $bytes: bytesOf(blob[1]) };
  const value = literal(expression, dialect);
  if (value === undefined) {
    return FUNCTIONS[dialect].test(expression) ? { $lambda: expression } : null;
  }
  const bare = expression.toLowerCase();
  if (!options.array) return castDefault(value, type, { ...options, bare });
  const elements = value.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g);
  return [...elements].map(([, string, bare]) =>
    bare === "NULL" ? null : castDefault(string?.replace(/\\(.)/g, "$1") ?? bare, type, options),
  );
}
