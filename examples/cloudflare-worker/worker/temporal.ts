import { Temporal } from "@js-temporal/polyfill";

/** workerd ships no `Temporal`; imported before the framework, whose modules read it as they evaluate. */
(globalThis as { Temporal?: unknown }).Temporal ??= Temporal;
