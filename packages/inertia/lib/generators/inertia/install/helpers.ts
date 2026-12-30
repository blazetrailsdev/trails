import "../../../constants.inertia-install-helpers.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined, defineModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { Shell } from "@blazetrails/thor/shell";
import type { Base, GeneratorOptions } from "@blazetrails/trailties/generators";

type HelpersHost = Omit<Base, "options"> & {
  options: GeneratorOptions & { interactive?: boolean };
  sayError: Shell["sayError"];
  jsDestinationPath(): string;
  jsDestinationRoot(): string;
  filePath(...relativePath: string[]): string;
};

/**
 * @missingRailsCall dig — PERMANENT
 * @missingRailsCall order:filePath,isFile — PERMANENT
 * @missingRailsArgs file? — PERMANENT
 */
export function jsDestinationPath(this: HelpersHost): string {
  if (constDefined(TopLevel, "ViteAssets"))
    return (constGet(TopLevel, "ViteAssets") as { config(): { sourceCodeDir: string } }).config()
      .sourceCodeDir;

  if (File.isFile(this.filePath("config/vite.json"))) {
    const sourceCodeDir = (
      JSON.parse(File.read(this.filePath("config/vite.json"))) as {
        all?: { sourceCodeDir?: string };
      }
    ).all?.sourceCodeDir;
    if (sourceCodeDir != null) return sourceCodeDir;
  }

  return "app/frontend";
}

export function jsDestinationRoot(this: HelpersHost): string {
  return this.filePath(this.jsDestinationPath());
}

export function jsFilePath(this: HelpersHost, ...relativePath: string[]): string {
  return File.join(this.jsDestinationRoot(), ...relativePath);
}

export function isFile(this: HelpersHost, ...relativePath: string[]): Promise<boolean> {
  return File.isFileAsync(this.filePath(...relativePath));
}

export function filePath(this: HelpersHost, ...relativePath: string[]): string {
  return File.join(this.destinationRoot, ...relativePath);
}

export async function updatePackageJson(
  this: HelpersHost,
  block: (packageJson: Record<string, Record<string, string>>) => void,
): Promise<void> {
  const packageJsonPath = this.filePath("package.json");
  const packageJson = JSON.parse(File.read(packageJsonPath));

  block(packageJson);

  File.write(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`);
}

export async function ask(
  this: HelpersHost,
  ...args: Parameters<Shell["ask"]>
): ReturnType<Shell["ask"]> {
  if (!this.options.interactive) {
    this.sayError("Specify all options when running the generator non-interactively.", ":red");
    exit(1);
  }

  return rbCallSuper(this, ask, ...args);
}

export async function isYes(
  this: HelpersHost,
  ...args: Parameters<Shell["isYes"]>
): ReturnType<Shell["isYes"]> {
  if (!this.options.interactive) return false;

  return rbCallSuper(this, isYes, ...args) as ReturnType<Shell["isYes"]>;
}

export const Helpers = defineModule({
  jsDestinationPath,
  jsDestinationRoot,
  jsFilePath,
  isFile,
  filePath,
  updatePackageJson,
  ask,
  isYes,
});
