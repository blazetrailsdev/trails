import open from "open";
import { env as ENV, stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

/** @noRailsEquivalent PERMANENT */
export class CommandNotFoundError extends StandardError {}

/** @noRailsEquivalent PERMANENT */
export const Launchy = {
  /** @noRailsEquivalent PERMANENT */
  async open(uri: string): Promise<void> {
    if (ENV.LAUNCHY_DRY_RUN === "true") {
      $stdout.write(`open ${uri}\n`);
      return;
    }

    try {
      await open(uri);
    } catch (error) {
      if ((error as { code?: string }).code !== "ENOENT") throw error;
      throw new CommandNotFoundError("Unable to find a browser command.");
    }
  },
};
