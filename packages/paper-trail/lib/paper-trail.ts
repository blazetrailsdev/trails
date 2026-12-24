import { Deprecation } from "@blazetrails/activesupport";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { File } from "@blazetrails/ruby-compat/file";
import { extend } from "@blazetrails/ruby-compat/include";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { AttributeSerializerFactory } from "./attribute-serializers/attribute-serializer-factory.js";
import { CastAttributeSerializer } from "./attribute-serializers/cast-attribute-serializer.js";
import { ObjectAttribute } from "./attribute-serializers/object-attribute.js";
import { ObjectChangesAttribute } from "./attribute-serializers/object-changes-attribute.js";
import { Cleaner } from "./cleaner.js";
import { Compatibility } from "./compatibility.js";
import { Config, type Serializer } from "./config.js";
import { Error, InvalidOption, UnsupportedColumnType, UnsupportedSchema } from "./errors.js";
import { Base } from "./events/base.js";
import { Create } from "./events/create.js";
import { Destroy } from "./events/destroy.js";
import { Update } from "./events/update.js";
import { PaperTrail as PaperTrailModule, type PaperTrailNamespace } from "./namespaces.js";
import { WhereAttributeChanges } from "./queries/versions/where-attribute-changes.js";
import { WhereObjectChangesFrom } from "./queries/versions/where-object-changes-from.js";
import { WhereObjectChangesTo } from "./queries/versions/where-object-changes-to.js";
import { WhereObjectChanges } from "./queries/versions/where-object-changes.js";
import { WhereObject } from "./queries/versions/where-object.js";
import { RecordHistory } from "./record-history.js";
import { Request, type RequestOptions } from "./request.js";
import { JSON } from "./serializers/json.js";
import { YAML } from "./serializers/yaml.js";
import { PostgresArraySerializer } from "./type-serializers/postgres-array-serializer.js";
import { VERSION } from "./version-number.js";

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);

export const E_TIMESTAMP_FIELD_CONFIG =
  "PaperTrail.timestamp_field= has been removed, without replacement. It is no " +
  "longer configurable. The timestamp column in the versions table must now be " +
  "named created_at.";

let _config: Config | undefined;

let _deprecator: Deprecation | undefined;

export function setEnabled(value: boolean): void {
  PaperTrail.config().enabled = value;
}

export function isEnabled(): boolean {
  return !!PaperTrail.config().enabled;
}

export function gemVersion(): InstanceType<typeof Gem.Version> {
  return new Gem.Version(VERSION.STRING);
}

export function request(options: RequestOptions | null = null, block?: () => unknown): unknown {
  if (options == null && !block) {
    return Request;
  } else {
    return Request.with(options!, block);
  }
}

export function setTimestampField(_fieldName: unknown): void {
  throw new Error(E_TIMESTAMP_FIELD_CONFIG);
}

export function setSerializer(value: Serializer): void {
  PaperTrail.config().serializer = value;
}

export function serializer(): Serializer {
  return PaperTrail.config().serializer;
}

export function config(block?: (config: Config) => void): Config {
  _config ??= Config.instance();
  if (block) block(_config);
  return _config;
}

export const configure = config;

export function version(): string {
  return VERSION.STRING;
}

export function deprecator(): Deprecation {
  return (_deprecator ??= new Deprecation("16.0", "PaperTrail"));
}

const functions = { isEnabled, gemVersion, config, configure, version, deprecator };

const constants = {
  AttributeSerializers: {
    name: "PaperTrail::AttributeSerializers",
    AttributeSerializerFactory,
    CastAttributeSerializer,
    ObjectAttribute,
    ObjectChangesAttribute,
  },
  Cleaner,
  Compatibility,
  Config,
  Error,
  Events: { name: "PaperTrail::Events", Base, Create, Destroy, Update },
  InvalidOption,
  Queries: {
    name: "PaperTrail::Queries",
    Versions: {
      name: "PaperTrail::Queries::Versions",
      WhereAttributeChanges,
      WhereObject,
      WhereObjectChanges,
      WhereObjectChangesFrom,
      WhereObjectChangesTo,
    },
  },
  RecordHistory,
  Request,
  Serializers: { name: "PaperTrail::Serializers", JSON, YAML },
  TypeSerializers: { name: "PaperTrail::TypeSerializers", PostgresArraySerializer },
  UnsupportedColumnType,
  UnsupportedSchema,
  VERSION,
};

export const PaperTrail = Object.assign(extend(PaperTrailModule, Cleaner), constants, functions, {
  request,
}) as PaperTrailNamespace & typeof constants & typeof Cleaner & typeof functions;

Object.defineProperties(PaperTrail, {
  enabled: { get: isEnabled, set: setEnabled },
  serializer: { get: serializer, set: setSerializer },
  timestampField: { set: setTimestampField },
});
