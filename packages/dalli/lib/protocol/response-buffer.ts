import { Dalli } from "../dalli.js";

export const COMPACT_THRESHOLD = 4096;

Dalli.Protocol.COMPACT_THRESHOLD = COMPACT_THRESHOLD;
