import { expect } from "vitest";

declare module "vitest" {
  // eslint-disable-next-line unused-imports/no-unused-vars
  interface Matchers<R, T> {
    toFailAuthWith(message: string): R;
    toHaveQuery(key: string, value?: string): R;
  }
}

const parse = (actual: string) => {
  const uri = new URL(actual, "http://example.org");
  return { path: uri.pathname, query: (key: string) => uri.searchParams.getAll(key) };
};

expect.extend({
  toFailAuthWith(actual: string, message: string) {
    const { path, query } = parse(actual);
    const pass =
      path === "/auth/failure" &&
      this.equals(query("message"), [message]) &&
      this.equals(query("strategy"), ["auth0"]);
    return { pass, message: () => `expected ${actual} to fail auth with ${message}` };
  },

  toHaveQuery(actual: string, key: string, value?: string) {
    const values = parse(actual).query(key);
    const pass = value === undefined ? values.length > 0 : this.equals(values, [value]);
    return { pass, message: () => `expected ${actual} to have query ${key} ${value ?? ""}` };
  },
});
