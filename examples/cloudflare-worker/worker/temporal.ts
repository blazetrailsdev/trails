import { Temporal } from "@js-temporal/polyfill";

(globalThis as { Temporal?: unknown }).Temporal ??= Temporal;
