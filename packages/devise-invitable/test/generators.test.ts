import { TopLevel } from "@blazetrails/activesupport";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Trails } from "@blazetrails/trailties";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TRAILS_APP_PATH = `${import.meta.dirname}/trails-app`;

interface GeneratorsModule {
  help(): Promise<void>;
  invoke(namespace: string, args: string[], config: Record<string, unknown>): Promise<void>;
}

describe("GeneratorsTest", () => {
  const cwd = Dir.pwd();
  let Generators: GeneratorsModule;

  beforeAll(async () => {
    Trails.env = "test";
    await import("./trails-app/config/environment.js");
    Dir.chdir(TRAILS_APP_PATH);
    await Trails.application!.loadGenerators();
    Generators = TopLevel.Trails!.Generators as unknown as GeneratorsModule;
  });

  afterAll(() => {
    Dir.chdir(cwd);
  });

  const generate = (namespace: string, ...args: string[]) =>
    capture("stdout", () =>
      Generators.invoke(namespace, args, { behavior: "invoke", destinationRoot: TRAILS_APP_PATH }),
    );

  it("trails g should include the generators", async () => {
    const output = await capture("stdout", () => Generators.help());
    const generators = [
      "devise-invitable",
      "devise-invitable:form-for",
      "devise-invitable:install",
      "devise-invitable:invitation-views",
      "devise-invitable:simple-form-for",
      "devise-invitable:views",
    ];

    for (const generator of generators) {
      expect(output).toContain(generator);
    }
  });

  it("trails g devise_invitable:install", async () => {
    const output = await generate("devise-invitable:install", "-p");
    expect(output.match(/create.* {2}config\/locales\/devise-invitable\.en\.ts\n/)).toBeTruthy();
    expect(output).toMatch(/create.*db\/migrate\/\d{14}_create_devise_invitations\.ts/);
  });

  it("trails g devise_invitable Octopussy", async () => {
    const output = await generate("devise-invitable", "Octopussy", "-p");
    expect(
      output.match(
        /(inject|insert|File unchanged! The supplied flag value not found!).* {2}app\/models\/octopussy\.ts\n/,
      ),
    ).toBeTruthy();
    expect(output).not.toMatch(/invoke.* {2}active-record\n/);
    expect(output).not.toMatch(/db\/migrate\/\d{14}_devise_invitable_add_to_octopussies\.ts/);
  });

  // PERMANENT-SKIP: the upgrade generators migrate a pre-3.0 devise_invitable schema, which no trails app has.
  it.skip("trails g devise_invitable:upgrade User", () => {});
});
