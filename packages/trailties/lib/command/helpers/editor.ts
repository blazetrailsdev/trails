import { defineModule } from "@blazetrails/ruby-compat/include";
import { env, onSignal } from "@blazetrails/ruby-compat/process-adapter";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { Interrupt } from "@blazetrails/ruby-compat/signal-exception";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";

interface EditorHost {
  currentSubcommand: string | null | undefined;
  editor(): string | undefined;
  displayHintIfSystemEditorNotSpecified(): boolean | undefined;
  executable(commandName?: string): string;
  say(message: string): void;
}

export const Editor = defineModule(
  {},
  {},
  {
    /** @internal */
    editor(): string | undefined {
      return (env.VISUAL ?? "") === "" ? env.EDITOR : env.VISUAL;
    },

    /** @internal */
    displayHintIfSystemEditorNotSpecified(this: EditorHost): boolean | undefined {
      if ((this.editor() ?? "") === "") {
        this.say("No $VISUAL or $EDITOR to open file in. Assign one like this:");
        this.say("");
        this.say(`VISUAL="code --wait" ${this.executable(this.currentSubcommand ?? undefined)}`);
        this.say("");
        this.say("For editors that fork and exit immediately, it's important to pass a wait flag;");
        this.say("otherwise, the file will be saved immediately with no chance to edit.");

        return true;
      }
    },

    /**
     * @internal
     * @inventedArm if — PERMANENT
     * @inventedArm try — PERMANENT
     * @inventedArm onSignal — PERMANENT
     * @inventedArm setTimeout — PERMANENT
     */
    async systemEditor(this: EditorHost, filePath: string): Promise<boolean | null> {
      let interrupted = false;
      const untrap = onSignal("SIGINT", () => {
        interrupted = true;
      });
      try {
        const result = await rbFSystem(...Shellwords.shellwords(this.editor()!), String(filePath));
        if (!interrupted) await new Promise((resolve) => setTimeout(resolve, 100));
        if (interrupted) throw new Interrupt();
        return result;
      } finally {
        untrap();
      }
    },

    /** @internal */
    async usingSystemEditor(this: EditorHost, block: () => Promise<void>): Promise<void> {
      try {
        if (!this.displayHintIfSystemEditorNotSpecified()) await block();
      } catch (e) {
        if (!(e instanceof Interrupt)) throw e;
        this.say("Aborted changing file: nothing saved.");
      }
    },
  },
);
