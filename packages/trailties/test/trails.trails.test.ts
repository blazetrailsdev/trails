import { afterEach, describe, expect, it } from "vitest";
import { EnvironmentInquirer } from "@blazetrails/activesupport";
import { EtOrbi } from "@blazetrails/et-orbi";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Trails, _resetTrailsEnv } from "../lib/trails.js";

afterEach(() => {
  _resetTrailsEnv();
});

describe("Trails.env=", () => {
  it("builds a new inquirer from the one it is given", () => {
    const environment = new EnvironmentInquirer("production");
    Trails.env = environment;
    expect(Trails.env).not.toBe(environment);
    expect(Trails.env.isProduction()).toBe(true);
    expect(Trails.env.isLocal()).toBe(false);
  });
});

describe("Trails registered constant", () => {
  it("registers Trails as a top-level constant", () => {
    expect(constGet(Object, "Trails")).toBe(Trails);
  });

  it("answers et-orbi's rorv with Trails::VERSION::STRING", () => {
    expect(EtOrbi.platformInfo()).toContain(`rorv:"${Trails.VERSION.STRING}"`);
  });
});
