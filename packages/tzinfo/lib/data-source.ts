import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { TopLevel, rbModName } from "@blazetrails/ruby-compat/object";
import { rbAryBsearch } from "@blazetrails/ruby-compat/array";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { rbRequireLoaded } from "@blazetrails/ruby-compat/load";
import { InvalidCountryCode } from "./country.js";
import type { CountryInfo } from "./data-sources/country-info.js";
import type { TimezoneInfo } from "./data-sources/timezone-info.js";
import { InvalidTimezoneIdentifier } from "./timezone.js";

export class InvalidDataSource extends StandardError {}

export class DataSourceNotFound extends StandardError {}

export class DataSource {
  /** @internal */
  private static instance: DataSource | null = null;

  static get(): DataSource {
    if (!DataSource.instance) {
      if (!DataSource.instance) this.set(this.createDefaultDataSource());
    }
    return DataSource.instance!;
  }

  static set(dataSourceOrType: DataSource | "ruby" | "zoneinfo", ..._args: unknown[]): DataSource {
    const { DataSources } = TopLevel.TZInfo! as unknown as {
      DataSources: { RubyDataSource: new () => DataSource };
    };
    if (dataSourceOrType instanceof DataSource) {
      DataSource.instance = dataSourceOrType;
    } else if (dataSourceOrType === "ruby") {
      DataSource.instance = new DataSources.RubyDataSource();
    } else if (dataSourceOrType === "zoneinfo") {
      throw new NotImplementedError("the :zoneinfo data source is not supported in trails");
    } else {
      throw new ArgumentError(
        "data_source_or_type must be a DataSource instance or a data source type (:ruby or :zoneinfo)",
      );
    }
    return DataSource.instance;
  }

  /** @internal */
  private static createDefaultDataSource(): DataSource {
    const TZInfo = TopLevel.TZInfo! as unknown as {
      DataSources: { RubyDataSource: new () => DataSource };
    };
    let hasTzinfoData = false;

    try {
      rbRequireLoaded("tzinfo/data");
      hasTzinfoData = true;
    } catch (e) {
      if (!(e instanceof LoadError)) throw e;
    }

    if (hasTzinfoData) return new TZInfo.DataSources.RubyDataSource();

    throw new DataSourceNotFound(
      "No source of timezone data could be found.\nPlease refer to https://tzinfo.github.io/datasourcenotfound for help resolving this error.",
    );
  }

  /** @internal */
  private readonly timezones: Map<string, TimezoneInfo>;

  /** @internal */
  private _timezoneIdentifiers: readonly string[] | null = null;

  constructor() {
    this.timezones = new Map();
  }

  getTimezoneInfo(identifier: string | Uint8Array): TimezoneInfo {
    let result = this.timezones.get(
      identifier instanceof Uint8Array ? stringValue(identifier) : identifier,
    );
    if (!result) {
      result = this.loadTimezoneInfo(identifier);
      this.timezones.set(result.identifier, result);
    }
    return result;
  }

  timezoneIdentifiers(): readonly string[] {
    return (this._timezoneIdentifiers ??= this.buildTimezoneIdentifiers());
  }

  dataTimezoneIdentifiers(): readonly string[] {
    this.raiseInvalidDataSource("data_timezone_identifiers");
  }

  linkedTimezoneIdentifiers(): readonly string[] {
    this.raiseInvalidDataSource("linked_timezone_identifiers");
  }

  getCountryInfo(code: string): CountryInfo {
    return this.loadCountryInfo(code);
  }

  countryCodes(): readonly string[] {
    this.raiseInvalidDataSource("country_codes");
  }

  eagerLoadBang(): null {
    this.timezoneIdentifiers().forEach((identifier) => this.loadTimezoneInfo(identifier));
    this.countryCodes().forEach((code) => this.loadCountryInfo(code));
    return null;
  }

  toString(): string {
    return "Default DataSource";
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)}>`;
  }

  /* eslint-disable unused-imports/no-unused-vars */
  /** @internal */
  protected loadTimezoneInfo(identifier: string | Uint8Array): TimezoneInfo {
    this.raiseInvalidDataSource("load_timezone_info");
  }

  /** @internal */
  protected loadCountryInfo(code: string): CountryInfo {
    this.raiseInvalidDataSource("load_country_info");
  }
  /* eslint-enable unused-imports/no-unused-vars */

  /** @internal */
  protected timezoneIdentifierEncoding(): Encoding {
    return Encoding.UTF_8;
  }

  /** @internal */
  protected validateTimezoneIdentifier(identifier: unknown): string {
    if (typeof identifier !== "string" && !(identifier instanceof Uint8Array)) {
      throw new InvalidTimezoneIdentifier(
        `Invalid identifier: ${identifier == null ? "nil" : String(identifier)}`,
      );
    }

    const validIdentifier = this.tryWithEncoding(
      identifier,
      this.timezoneIdentifierEncoding(),
      (id) => this.findTimezoneIdentifier(id),
    );
    if (validIdentifier) return validIdentifier;

    throw new InvalidTimezoneIdentifier(
      `Invalid identifier: ${encode(identifier, Encoding.UTF_8)}`,
    );
  }

  /** @internal */
  protected lookupCountryInfo<T>(
    hash: Record<string, T>,
    code: unknown,
    encoding: Encoding = Encoding.UTF_8,
  ): T {
    if (typeof code !== "string") {
      throw new InvalidCountryCode(`Invalid country code: ${code == null ? "nil" : String(code)}`);
    }
    const info = this.tryWithEncoding(code, encoding, (c) =>
      Object.hasOwn(hash, c) ? hash[c] : null,
    );
    if (info != null) return info;

    throw new InvalidCountryCode(`Invalid country code: ${code}`);
  }

  /** @internal */
  private raiseInvalidDataSource(methodName: string): never {
    throw new InvalidDataSource(`${methodName} not defined`);
  }

  /** @internal */
  private buildTimezoneIdentifiers(): readonly string[] {
    const data = this.dataTimezoneIdentifiers();
    const linked = this.linkedTimezoneIdentifiers();
    return linked.length === 0 ? data : Object.freeze([...data, ...linked].sort());
  }

  /** @internal */
  private findTimezoneIdentifier(identifier: string | Uint8Array): string | null {
    identifier = stringValue(identifier);
    const result = rbAryBsearch(this.timezoneIdentifiers(), (i) => i >= identifier);
    return result === identifier ? result : null;
  }

  /** @internal */
  private tryWithEncoding<T, S extends string | Uint8Array>(
    string: S,
    encoding: Encoding,
    block: (string: S) => T | null,
  ): T | null {
    const result = block(string);
    if (result != null) return result;
    return null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => DataSource, null, "TZInfo::DataSource"],
  [() => DataSourceNotFound, null, "TZInfo::DataSourceNotFound"],
  [() => InvalidDataSource, null, "TZInfo::InvalidDataSource"],
]);
