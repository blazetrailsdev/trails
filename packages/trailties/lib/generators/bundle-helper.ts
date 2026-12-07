import "../constants.bundle-helper.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { getPackageManager } from "../package-manager.js";

interface BundleHelperHost {
  options: { quiet?: boolean };
  destinationRoot: string;
  packageManager?: string;
  sayStatus(status: unknown, message: unknown, logStatus?: unknown): void;
  execInstallCommand(
    installCommand: string,
    command: string,
    env: Record<string, string>,
    params: { quiet?: boolean },
  ): Promise<void>;
}

export const BundleHelper = {
  async installCommand(
    this: BundleHelperHost,
    command: string,
    env: Record<string, string> = {},
    params: { quiet?: boolean } = {},
  ): Promise<void> {
    const pm = getPackageManager(this.destinationRoot, {
      fallback: this.packageManager,
    });
    this.sayStatus("run", `${pm.name} ${command}`);
    const _installCommand = pm.name;
    await this.execInstallCommand(_installCommand, command, env, params);
  },

  /** @internal */
  async execInstallCommand(
    this: BundleHelperHost,
    installCommand: string,
    command: string,
    env: Record<string, string>,
    params: { quiet?: boolean },
  ): Promise<void> {
    const fullCommand = `"${installCommand}" ${command}`;
    if (this.options.quiet || params.quiet) {
      await rbFSystem(env, fullCommand, { out: File.NULL });
    } else {
      await rbFSystem(env, fullCommand);
    }
  },
};
