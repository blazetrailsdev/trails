import "../constants.http.generated.js";
import { sort } from "@blazetrails/ruby-compat/array";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { fetch, hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { DEFAULT_PARSER, URI } from "@blazetrails/ruby-compat/uri/common";
import {
  Adapter,
  type AdapterClassMethods,
  type AdapterFeature,
  type AdapterGate,
  type AdapterSource,
  type AdapterThing,
  type FeaturesHash,
  type GatesHash,
} from "../adapter.js";
import { Feature } from "../feature.js";
import { Flipper } from "../flipper.js";
import { SyncVersion } from "../sync-version.js";
import { Typecast } from "../typecast.js";
import { Client, type ClientOptions } from "./http/client.js";
import { Error } from "./http/error.js";
import { RedactedDebugOutput } from "./http/redacted-debug-output.js";

type HTTPResponse = InstanceType<typeof Net.HTTPResponse>;
type ApiGate = { key: string; value?: unknown };
type ApiFeature = { key: string; gates: ApiGate[] | null };
type ApiFeatures = { features?: ApiFeature[] | null };
type GatesByKey = Record<string, ApiGate[] | null>;

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Http extends Adapter {}

export class Http {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static readonly Client: typeof Client = Client;
  static readonly Error: typeof Error = Error;
  static readonly RedactedDebugOutput: typeof RedactedDebugOutput = RedactedDebugOutput;

  static {
    include(this, Adapter);
  }

  readonly client: Client;

  /** @internal */
  private _lastGetAllEtag: string | null;
  /** @internal */
  private _lastGetAllResult: Record<string, GatesHash> | null;
  /** @internal */
  private _lastGetAllResponse: HTTPResponse | null;
  /** @internal */
  private _lastGetAllSyncVersion: SyncVersion | null;
  /** @internal */
  private _getAllMutex: Mutex;
  /** @internal */
  private _syncVersionScope: string;

  constructor(options: ClientOptions = {} as ClientOptions) {
    const symbolized = Object.fromEntries(Object.entries(options).map(([k, v]) => [`:${k}`, v]));
    this.client = new Client({
      url: fetch(symbolized, ":url"),
      headers: options.headers,
      basicAuthUsername: options.basicAuthUsername,
      basicAuthPassword: options.basicAuthPassword,
      readTimeout: options.readTimeout,
      openTimeout: options.openTimeout,
      writeTimeout: options.writeTimeout,
      maxRetries: options.maxRetries,
      debugOutput: options.debugOutput,
    });
    this._lastGetAllEtag = null;
    this._lastGetAllResult = null;
    this._lastGetAllResponse = null;
    this._lastGetAllSyncVersion = null;
    this._getAllMutex = new Mutex();
    this._syncVersionScope = this.syncVersionScope(options);
  }

  async syncVersion(): Promise<SyncVersion | null> {
    return await this._getAllMutex.synchronize(() => this._lastGetAllSyncVersion);
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    const response = await this.client.get(`/features/${this.pathEscape(feature.key)}`);
    if (response instanceof Net.HTTPOK) {
      const parsedResponse = Typecast.fromJson(response.body as Uint8Array) as ApiFeature;
      return this.resultForFeature(feature, fetch(parsedResponse, "gates"));
    } else if (response instanceof Net.HTTPNotFound) {
      return this.defaultConfig();
    } else {
      throw new Error(response);
    }
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    const response = await this.client.get(`/features?${this.queryForFeatures(features)}`);
    if (!(response instanceof Net.HTTPOK)) throw new Error(response);

    const parsedResponse = Typecast.fromJson(response.body as Uint8Array) as ApiFeatures;
    const parsedFeatures = fetch<ApiFeature[]>(parsedResponse, "features");
    const gatesByKey = parsedFeatures.reduce<GatesByKey>((hash, parsedFeature) => {
      hashAset(hash, parsedFeature.key, parsedFeature.gates);
      return hash;
    }, {});

    const result: Record<string, GatesHash> = {};
    for (const feature of features) {
      const gates = hashAref(gatesByKey, feature.key) as ApiGate[] | null;
      hashAset(result, feature.key, this.resultForFeature(feature, gates));
    }
    return result;
  }

  async getAll({ cacheBust = false }: { cacheBust?: boolean } = {}): Promise<FeaturesHash> {
    const options: { headers?: Record<string, string> } = {};
    let path = "/features?exclude_gate_names=true";
    if (cacheBust) path += `&_cb=${Math.trunc(Date.now() / 1000)}`;
    const etag = await this._getAllMutex.synchronize(() => this._lastGetAllEtag);

    if (etag != null && !cacheBust) {
      options.headers = { if_none_match: etag };
    }

    const response = await this.client.get(path, options);
    await this._getAllMutex.synchronize(() => {
      this._lastGetAllResponse = response;
    });

    if (response instanceof Net.HTTPNotModified) {
      const cachedResult = await this._getAllMutex.synchronize(() => this._lastGetAllResult);

      if (cachedResult) {
        return cachedResult;
      } else {
        throw new Error(response);
      }
    }

    if (!(response instanceof Net.HTTPOK)) throw new Error(response);

    const body = response.body as Uint8Array;
    const parsedResponse = (body.length === 0 ? {} : Typecast.fromJson(body)) as ApiFeatures;
    const parsedFeatures = parsedResponse.features ?? [];
    const gatesByKey = parsedFeatures.reduce<GatesByKey>((hash, parsedFeature) => {
      hashAset(hash, parsedFeature.key, parsedFeature.gates);
      return hash;
    }, {});

    const result: Record<string, GatesHash> = {};
    for (const key of Object.keys(gatesByKey)) {
      const feature = new Feature(key, this);
      const gates = hashAref(gatesByKey, feature.key) as ApiGate[] | null;
      hashAset(result, feature.key, this.resultForFeature(feature, gates));
    }

    await this._getAllMutex.synchronize(() => {
      if (response.get("etag") != null) this._lastGetAllEtag = response.get("etag");
      this._lastGetAllResult = result;
      this._lastGetAllSyncVersion = SyncVersion.fromHeader(
        this._syncVersionScope,
        response.get(SyncVersion.HEADER),
      );
    });

    return result;
  }

  async lastGetAllResponse(): Promise<HTTPResponse | null> {
    return await this._getAllMutex.synchronize(() => this._lastGetAllResponse);
  }

  /** @missingRailsCall to_set — PERMANENT */
  async features(): Promise<globalThis.Set<string>> {
    const response = await this.client.get("/features?exclude_gate_names=true");
    if (!(response instanceof Net.HTTPOK)) throw new Error(response);

    const parsedResponse = Typecast.fromJson(response.body as Uint8Array) as ApiFeatures;
    return new Set(parsedResponse.features!.map((feature) => feature.key));
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    const body = JSON.generate({ name: feature.key });
    const response = await this.client.post("/features", body);
    if (!(response instanceof Net.HTTPOK)) throw new Error(response);
    return true;
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    const response = await this.client.delete(`/features/${this.pathEscape(feature.key)}`);
    if (!(response instanceof Net.HTTPNoContent)) throw new Error(response);
    return true;
  }

  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const body = this.requestBodyForGate(gate, thing.value);
    const queryString = gate.key === "groups" ? "?allow_unregistered_groups=true" : "";
    const response = await this.client.post(
      `/features/${this.pathEscape(feature.key)}/${this.pathEscape(gate.key)}${queryString}`,
      body,
    );
    if (!(response instanceof Net.HTTPOK)) throw new Error(response);
    return true;
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const body = this.requestBodyForGate(gate, thing.value);
    const queryString = gate.key === "groups" ? "?allow_unregistered_groups=true" : "";
    let response: HTTPResponse;
    switch (gate.key) {
      case "percentage_of_actors":
      case "percentage_of_time":
        response = await this.client.post(
          `/features/${this.pathEscape(feature.key)}/${this.pathEscape(gate.key)}${queryString}`,
          body,
        );
        break;
      default:
        response = await this.client.delete(
          `/features/${this.pathEscape(feature.key)}/${this.pathEscape(gate.key)}${queryString}`,
          body,
        );
    }
    if (!(response instanceof Net.HTTPOK)) throw new Error(response);
    return true;
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    const response = await this.client.delete(`/features/${this.pathEscape(feature.key)}/clear`);
    if (!(response instanceof Net.HTTPNoContent)) throw new Error(response);
    return true;
  }

  async import(source: AdapterSource): Promise<boolean> {
    const adapter = (this.constructor as typeof this.constructor & AdapterClassMethods).from(
      source,
    );
    const export_ = await adapter.export({ format: "json", version: 1 });
    const response = await this.client.post("/import", export_.contents);
    if (!(response instanceof Net.HTTPNoContent)) throw new Error(response);
    return true;
  }

  /** @internal */
  private syncVersionScope(options: ClientOptions): string {
    const headers = sort(
      Object.entries(options.headers ?? {}).map(([key, value]) => [
        key.toLowerCase(),
        rbObjAsString(value),
      ]),
    );
    return Digest.SHA256.hexdigest(rbInspect([rbObjAsString(options.url), headers])).slice(0, 16);
  }

  /** @internal */
  private pathEscape(key: string): string {
    return DEFAULT_PARSER.escape(rbObjAsString(key), /[^A-Za-z0-9_.~-]/u);
  }

  /** @internal */
  private queryEscape(key: string): string {
    return URI.encodeWwwFormComponent(rbObjAsString(key));
  }

  /** @internal */
  private queryForFeatures(features: readonly AdapterFeature[]): string {
    if (features.some((feature) => rbObjAsString(feature.key).includes(","))) {
      return URI.encodeWwwForm([
        ...features.map((feature): [string, string] => ["keys[]", feature.key]),
        ["exclude_gate_names", "true"],
      ]);
    } else {
      const csvKeys = features.map((feature) => this.queryEscape(feature.key)).join(",");
      return `keys=${csvKeys}&exclude_gate_names=true`;
    }
  }

  /** @internal */
  private requestBodyForGate(gate: AdapterGate, value: unknown): string {
    let data: unknown;
    switch (gate.key) {
      case "boolean":
        data = {};
        break;
      case "groups":
        data = { name: rbObjAsString(value) };
        break;
      case "actors":
        data = { flipper_id: rbObjAsString(value) };
        break;
      case "percentage_of_actors":
      case "percentage_of_time":
        data = { percentage: rbObjAsString(value) };
        break;
      case "expression":
        data = value;
        break;
      default:
        throw new RuntimeError(`${gate.key} is not a valid flipper gate key`);
    }
    return JSON.generate(data);
  }

  /** @internal */
  private resultForFeature(feature: AdapterFeature, apiGates: ApiGate[] | null): GatesHash {
    apiGates ??= [];
    const result = this.defaultConfig();

    for (const gate of (feature as Feature).gates) {
      const apiGate = apiGates.find((ag) => ag.key === rbObjAsString(gate.key));
      if (apiGate) result[gate.key] = this.valueForGate(gate, apiGate);
    }

    return result;
  }

  /** @internal */
  private valueForGate(gate: AdapterGate, apiGate: ApiGate): unknown {
    const value = apiGate.value ?? null;
    switch (gate.dataType) {
      case "boolean":
      case "integer":
        return value != null && value !== false ? rbObjAsString(value) : value;
      case "json":
        return value;
      case "set":
        return value != null && value !== false ? new Set(value as string[]) : new Set<string>();
      default:
        return this.unsupportedDataType(gate.dataType);
    }
  }

  /** @internal */
  private unsupportedDataType(dataType: string): never {
    throw new RuntimeError(`${dataType} is not supported by this adapter`);
  }
}

constSet(Flipper.Adapters, "Http", Http);
