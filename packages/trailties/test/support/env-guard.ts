import { afterAll, beforeAll, beforeEach, expect } from "vitest";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

const KEYS = ["TRAILS_ENV", "RACK_ENV"] as const;
const snapshot = () => KEYS.map((key) => `${key}=${ENV[key] ?? "<unset>"}`).join(" ");

let fileStart: string;
let previousTest: { name: string | undefined; start: string } | undefined;

beforeAll(() => {
  fileStart = snapshot();
});

beforeEach(() => {
  if (previousTest) {
    expect(snapshot(), `test changed the environment: ${previousTest.name}`).toBe(
      previousTest.start,
    );
  }
  previousTest = { name: expect.getState().currentTestName, start: snapshot() };
});

afterAll(() => {
  expect(snapshot(), `file changed the environment: ${expect.getState().testPath}`).toBe(fileStart);
});
