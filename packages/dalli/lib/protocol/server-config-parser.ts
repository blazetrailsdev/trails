import { URI } from "@blazetrails/ruby-compat/uri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dalli, DalliError } from "../dalli.js";

export type SocketType = "tcp" | "unix";

export interface UserCreds {
  username: string | null;
  password: string | null;
}

export type ParsedServer = [
  hostname: string,
  port: number | null,
  socketType: SocketType,
  weight: number,
  userCreds: UserCreds | Record<string, never>,
];

export const ServerConfigParser = {
  MEMCACHED_URI_PROTOCOL: "memcached://",

  SERVER_CONFIG_REGEXP: /^(\[([0-9a-fA-F:]+)\]|[^:]+)(?::(\d+))?(?::(\d+))?$/,

  DEFAULT_PORT: 11_211,
  DEFAULT_WEIGHT: 1,

  parse(str: string): ParsedServer {
    if (!str.startsWith(ServerConfigParser.MEMCACHED_URI_PROTOCOL)) {
      return ServerConfigParser.parseNonUri(str);
    }

    return ServerConfigParser.parseUri(str);
  },

  parseUri(str: string): ParsedServer {
    const uri = URI.parse(str);
    const authDetails = {
      username: uri.user,
      password: uri.password,
    };
    return [
      uri.hostname!,
      ServerConfigParser.normalizePort(uri.port),
      "tcp",
      ServerConfigParser.DEFAULT_WEIGHT,
      authDetails,
    ];
  },

  parseNonUri(str: string): ParsedServer {
    const res = ServerConfigParser.deconstructString(str);

    const hostname = ServerConfigParser.normalizeHostFromMatch(str, res);
    let socketType: SocketType;
    let port: number | null;
    let weight: number;
    if (hostname.startsWith("/")) {
      socketType = "unix";
      [port, weight] = ServerConfigParser.attributesForUnixSocket(res);
    } else {
      socketType = "tcp";
      [port, weight] = ServerConfigParser.attributesForTcpSocket(res);
    }
    return [hostname, port, socketType, weight, {}];
  },

  deconstructString(str: string): RegExpMatchArray {
    const mtch = str.match(ServerConfigParser.SERVER_CONFIG_REGEXP);
    if (mtch == null || mtch[1] === "[]") throw new DalliError(`Could not parse hostname ${str}`);

    return mtch;
  },

  attributesForUnixSocket(res: RegExpMatchArray): [null, number] {
    if (res[4] != null) throw new DalliError(`Could not parse hostname ${res[0]}`);

    return [null, ServerConfigParser.normalizeWeight(res[3], res[0])];
  },

  attributesForTcpSocket(res: RegExpMatchArray): [number, number] {
    return [
      ServerConfigParser.normalizePort(res[3]),
      ServerConfigParser.normalizeWeight(res[4], res[0]),
    ];
  },

  normalizeHostFromMatch(str: string, res: RegExpMatchArray | null): string {
    if (res == null || res[1] === "[]") throw new DalliError(`Could not parse hostname ${str}`);

    return res[2] ?? res[1];
  },

  normalizePort(port: string | number | bigint | null | undefined): number {
    return integer(port ?? ServerConfigParser.DEFAULT_PORT);
  },

  normalizeWeight(weight: string | undefined, str: string): number {
    const value = integer(weight ?? ServerConfigParser.DEFAULT_WEIGHT);
    if (value < 1)
      throw new ArgumentError(`Server weight must be at least 1, got ${value} in ${str}`);

    return value;
  },
};

function integer(value: string | number | bigint): number {
  return typeof value === "string" ? Number.parseInt(value, 10) : Number(value);
}

Dalli.Protocol.ServerConfigParser = ServerConfigParser;
