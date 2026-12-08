import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "conformance");

export interface ConformanceCase {
  label: string;
  input: string;
  blocked?: boolean;
  canonical?: string;
  policies?: Record<string, string>;
}

export const Conformance = {
  ROOT,

  cases(name: string): ConformanceCase[] {
    return (
      JSON.parse(readFileSync(join(ROOT, `${name}.json`), "utf8")) as { cases: ConformanceCase[] }
    ).cases;
  },
};
