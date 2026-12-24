import { Time } from "@blazetrails/date";
import { vi } from "vitest";

export function freeze(time: Time): void {
  vi.spyOn(Time, "now").mockImplementation(() => Time.at(time));
}

export function hex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

export function hexToBin(s: string): Uint8Array {
  return Uint8Array.from(Buffer.from(s, "hex"));
}

export function queryParamsFor(uri: string): Record<string, string[]> {
  const params: Record<string, string[]> = {};
  for (const [key, value] of new URL(uri).searchParams) (params[key] ??= []).push(value);
  return params;
}
