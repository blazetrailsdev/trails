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
  "bit varying": "bit_varying",
  "timestamp without time zone": "datetime",
  "timestamp with time zone": "timestamptz",
  "time without time zone": "time",
};

const MYSQL: Record<string, string> = { varchar: "string", char: "string", varbinary: "binary" };
Object.assign(MYSQL, { double: "float", year: "integer", tinyint: "integer", smallint: "integer" });
Object.assign(MYSQL, { mediumint: "integer", int: "integer" });

const MYSQL_LIMITS: Record<string, number> = { tinyint: 1, smallint: 2, mediumint: 3, double: 53 };

function decimal(args: readonly number[]): Options {
  const [precision, scale] = args;
  return { precision, ...(scale ? { scale } : {}) };
}

function postgresqlType(sqlType: string, enums: ReadonlySet<string>): ColumnType {
  const read =
    /^([\w."]+(?: varying| precision)?)(?:\(([\d,]+)\))?( with(?:out)? time zone)?(\[\])*$/;
  const [, name = "", args = "", zone = "", array] = read.exec(sqlType) ?? [];
  if (name === "") return [sqlType, {}];
  const base = name.replace(/^public\./, "").replaceAll('"', "") + zone;
  const isArray = array === undefined ? {} : { array: true };
  if (enums.has(base)) return ["enum", { enum_type: base, ...isArray }];
  const numbers = args === "" ? [] : args.split(",").map(Number);
  const unqualified = base.split(".").at(-1)!;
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

const SQLITE: [RegExp, string][] = [
  [/^bigint\b/i, "bigint"],
  [/^json/i, "json"],
  [/decimal|numeric|number/i, "decimal"],
  [/double|float/i, "float"],
  [/datetime|timestamp/i, "datetime"],
  [/time/i, "time"],
  [/date/i, "date"],
  [/int/i, "integer"],
  [/text|clob/i, "text"],
  [/binary|blob/i, "binary"],
  [/char/i, "string"],
  [/boolean/i, "boolean"],
];

function sqliteType(sqlType: string): ColumnType {
  const numbers = [...sqlType.matchAll(/(?<=\([\d\s,]*)\d+(?=[\d\s,]*\))/g)].map(Number);
  const type = SQLITE.find(([pattern]) => pattern.test(sqlType))?.[1] ?? sqlType;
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

function castDefault(value: string, type: string, { precision, scale }: Options): unknown {
  switch (type) {
    case "integer":
    case "bigint":
    case "float":
      return Number(value);
    case "decimal": {
      const [whole, fraction = ""] = value.split(".");
      if (precision !== undefined && scale === undefined) return whole;
      return `${whole}.${fraction.replace(/0+$/, "") || "0"}`;
    }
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
  const bytes = hex?.replace(/../g, (byte) => String.fromCharCode(parseInt(byte, 16)));
  return single?.replaceAll("''", "'") ?? double?.replaceAll('""', '"') ?? bare ?? bytes;
}

export function defaultValue(
  sql: string,
  type: string,
  dialect: StructureSqlDialect,
  options: Options,
): unknown {
  const expression = dialect === "sqlite" ? sql.replace(/^\((.*)\)$/s, "$1").trim() : sql;
  const value = literal(expression, dialect);
  if (value === undefined) {
    return FUNCTIONS[dialect].test(expression) ? { $lambda: expression } : null;
  }
  if (options.array !== true) return castDefault(value, type, options);
  const elements = value.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g);
  return [...elements].map(([, string, bare]) =>
    castDefault(string?.replace(/\\(.)/g, "$1") ?? bare, type, options),
  );
}
