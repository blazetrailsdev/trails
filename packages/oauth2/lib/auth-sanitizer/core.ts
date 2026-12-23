import { classModule } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { FilteredAttributes } from "./filtered-attributes.js";
import { ThingFilter } from "./thing-filter.js";
import { VERSION, Version } from "./version.js";

export class Error extends StandardError {}

export class Sanitizer {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly DEFAULT_FILTERED_KEYS: readonly string[] = Object.freeze([
    "access_token",
    "refresh_token",
    "id_token",
    "client_secret",
    "assertion",
    "code_verifier",
    "token",
  ]);
  static readonly DEFAULT_FILTERED_LABEL: string = "[FILTERED]";
  static readonly DEFAULT_FILTERED_LABEL_PROVIDER = (): string => this.DEFAULT_FILTERED_LABEL;

  static readonly Error: typeof Error = Error;
  static readonly FilteredAttributes: typeof FilteredAttributes = FilteredAttributes;
  static readonly ThingFilter: typeof ThingFilter = ThingFilter;
  /** @noRailsEquivalent PERMANENT */
  static readonly Version: typeof Version = Version;
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION: string = VERSION;

  /** @internal */
  private static _filteredLabelProvider: () => string = this.DEFAULT_FILTERED_LABEL_PROVIDER;

  /** @noRailsEquivalent PERMANENT */
  static filteredLabel(): string {
    return this._filteredLabelProvider();
  }

  /** @noRailsEquivalent PERMANENT */
  static set filteredLabelProvider(provider: () => string) {
    this._filteredLabelProvider = provider;
  }

  static defaultFilteredKeys(): readonly string[] {
    return this.DEFAULT_FILTERED_KEYS;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Sanitizer, null, "OAuth2::AUTH_SANITIZER"],
  [() => Error, null, "OAuth2::AUTH_SANITIZER::Error"],
]);
