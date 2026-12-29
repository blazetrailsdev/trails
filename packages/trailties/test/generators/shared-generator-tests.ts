import { File } from "@blazetrails/ruby-compat/file";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { expect, vi } from "vitest";
import * as Actions from "../../lib/generators/actions.js";
import type { TestCase } from "../../lib/generators/test-case.js";

interface SharedGeneratorHost {
  destinationRoot: string;
  runGenerator: TestCase["runGenerator"];
  assertFile: TestCase["assertFile"];
}

type GeneratorClass = { prototype: object };

export async function runGeneratorInstance(
  t: SharedGeneratorHost,
  generator: GeneratorClass,
  args: string[],
  bundleCommands: string[] = [],
  bundleCommandStub: (command: string) => Promise<void> = async (command) => {
    bundleCommands.push(command);
  },
): Promise<string[]> {
  const railsCommands: string[] = [];
  const proto = generator.prototype as {
    isInstall(): boolean;
    installCommand(command: string): Promise<void>;
  };
  const stubs = [
    vi.spyOn(proto, "isInstall").mockReturnValue(true),
    vi.spyOn(proto, "installCommand").mockImplementation(bundleCommandStub),
    vi.spyOn(Actions, "trailsCommand").mockImplementation(async (command: string) => {
      railsCommands.push(command);
    }),
  ];
  try {
    await t.runGenerator(args);
  } finally {
    for (const stub of stubs) stub.mockRestore();
  }
  return railsCommands;
}

export async function runGeneratorUsingPrerelease(
  t: SharedGeneratorHost,
  generator: GeneratorClass,
  args: string[],
): Promise<void> {
  const optionArgs = args.filter((arg) => arg.startsWith("--"));
  const positionalArgs = args.filter((arg) => !arg.startsWith("--"));
  const projectPath = File.expandPath(positionalArgs[0], t.destinationRoot);
  const expectedArgs = [projectPath, ...positionalArgs.slice(1), ...optionArgs];

  const prereleaseCommands: string[] = [];
  const prereleaseCommandRailsGems: (string | null)[] = [];
  const railsGemPattern = /"@blazetrails\/trailties": "[^"]*"/;

  const bundleCommands: string[] = [];
  const bundleCommandStub = async (command: string): Promise<void> => {
    bundleCommands.push(command);

    if (command.startsWith("install") || command.startsWith("exec trails")) {
      prereleaseCommands.push(command);
      await t.assertFile(File.expandPath("package.json", projectPath), (gemfile: string) => {
        prereleaseCommandRailsGems.push(gemfile.match(railsGemPattern)?.[0] ?? null);
      });
    }
  };

  const exit = vi.spyOn(getProcessAdapter(), "exit").mockImplementation((() => {
    for (const file of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
      if (File.isExist(File.join(projectPath, file))) File.delete(File.join(projectPath, file));
    }
  }) as never);
  try {
    await runGeneratorInstance(t, generator, args, bundleCommands, bundleCommandStub);
  } finally {
    exit.mockRestore();
  }

  await t.assertFile(File.expandPath("package.json", projectPath), (gemfile: string) => {
    expect(prereleaseCommands[0]).toMatch(/^install/);
    expect(prereleaseCommandRailsGems[0]).toBe(gemfile.match(railsGemPattern)?.[0] ?? null);

    expect(prereleaseCommands[1]).toMatch(
      new RegExp(`^exec trails (?:plugin )?new ${regexpEscape(Shellwords.join(expectedArgs))}`),
    );
    expect(prereleaseCommandRailsGems[1]).toBe(gemfile.match(railsGemPattern)?.[0] ?? null);
  });
}
