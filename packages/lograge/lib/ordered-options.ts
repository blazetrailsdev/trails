import type { ActionController } from "@blazetrails/actionpack";
import {
  OrderedOptions as BaseOrderedOptions,
  type NotificationEvent as Event,
} from "@blazetrails/activesupport";
import type { BeforeFormat, CustomOptions, Formatter, Log } from "./namespaces.js";

type CustomPayload<T> = { call(controller: T): unknown }["call"];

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
  customPayloadMethod?: CustomPayload<unknown>;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface OrderedOptions extends Options {}

export class OrderedOptions extends BaseOrderedOptions {
  customPayload<T = ActionController.Base>(block: CustomPayload<T>): void {
    this.customPayloadMethod = block;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OrderedOptions, null, "Lograge::OrderedOptions"]]);
