import {
  OrderedOptions as BaseOrderedOptions,
  type NotificationEvent as Event,
} from "@blazetrails/activesupport";
import type { BeforeFormat, CustomOptions, Formatter, Log } from "./namespaces.js";

/** @noRailsEquivalent PERMANENT */
interface Options {
  enabled?: boolean;
  logger?: Log | null;
  logLevel?: string | null;
  logFormat?: string | null;
  formatter?: Formatter | null;
  keepOriginalTrailsLog?: boolean | null;
  baseControllerClass?: string | string[] | null;
  ignoreActions?: string | string[] | null;
  ignoreCustom?: ((event: Event) => unknown) | null;
  customOptions?: CustomOptions;
  beforeFormat?: BeforeFormat;
  customPayloadMethod?: (controller: never) => unknown;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the class/interface merge types the keys `method_missing` answers
export interface OrderedOptions extends Options {}

export class OrderedOptions extends BaseOrderedOptions {
  customPayload(block: (controller: never) => unknown): void {
    this.customPayloadMethod = block;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OrderedOptions, null, "Lograge::OrderedOptions"]]);
