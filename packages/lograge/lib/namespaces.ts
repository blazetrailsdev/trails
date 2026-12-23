import type { NotificationEvent as Event } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export interface Formatter {
  call(data: Record<string, unknown>): unknown;
}

/** @noRailsEquivalent PERMANENT */
export type Log = object;

/** @noRailsEquivalent PERMANENT */
export type CustomOptions =
  Record<string, unknown> | ((event: Event) => Record<string, unknown> | null | undefined) | null;

/** @noRailsEquivalent PERMANENT */
export type BeforeFormat =
  | ((
      data: Record<string, unknown>,
      payload: Record<string, unknown>,
    ) => Record<string, unknown> | null | undefined)
  | null;

/** @noRailsEquivalent PERMANENT */
export interface LogrageNamespace {
  name: string;
  logger: Log | null;
  application: LogrageApplication;
  logLevel: string;
  formatter: Formatter | null;
  customOptions(event: Event): Record<string, unknown> | null | undefined;
  beforeFormat(
    data: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Record<string, unknown>;
  isIgnore(event: Event): boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface LogrageApplication {
  config: { actionDispatch: unknown; lograge: unknown };
}

export const Lograge = { name: "Lograge" } as LogrageNamespace;
constSet(TopLevel, "Lograge", Lograge);
