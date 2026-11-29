import { afterAll, afterEach, beforeAll, beforeEach, expect } from "vitest";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

const KEYS = ["TRAILS_ENV", "RACK_ENV"] as const;
const snapshot = () => KEYS.map((key) => `${key}=${ENV[key] ?? "<unset>"}`).join(" ");

let fileStart: string;
let testStart: string;

beforeAll(() => {
  fileStart = snapshot();
});

beforeEach(() => {
  testStart = snapshot();
});

afterEach(() => {
  expect(snapshot(), `test changed the environment: ${expect.getState().currentTestName}`).toBe(
    testStart,
  );
});

afterAll(() => {
  expect(snapshot(), `file changed the environment: ${expect.getState().testPath}`).toBe(fileStart);
});
