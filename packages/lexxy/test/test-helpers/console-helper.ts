import { expect } from "vitest";
import type { ConsoleMessage, Page } from "playwright";
import { included } from "@blazetrails/ruby-compat/include";

interface Host {
  page(): Promise<Page>;
  _consoleMessages?: ConsoleMessage[];
  _consoleMessagesAllowed?: boolean;
  isAllowConsoleMessages(): boolean | undefined;
  assertNoConsoleMessages(level?: string | null): void;
  clearConsoleMessages(): Promise<void>;
}

interface Base {
  setup(callback: (this: Host) => unknown): void;
  teardown(callback: (this: Host) => unknown): void;
}

export const ConsoleHelper = {
  [included](base: Base): void {
    base.setup(function () {
      return this.clearConsoleMessages();
    });

    base.teardown(function () {
      if (!this.isAllowConsoleMessages()) this.assertNoConsoleMessages();
    });
  },

  allowConsoleMessages(this: Host): void {
    this._consoleMessagesAllowed = true;
  },

  isAllowConsoleMessages(this: Host): boolean | undefined {
    return this._consoleMessagesAllowed;
  },

  assertNoConsoleMessages(this: Host, level: string | null = null): void {
    let logs = this._consoleMessages ?? [];
    if (level != null) logs = logs.filter((log) => log.type() === level);
    expect(
      logs.length === 0,
      "Unexpected console messages: \n" + logs.map((log) => log.text()).join("\n\n"),
    ).toBeTruthy();
  },

  async clearConsoleMessages(this: Host): Promise<void> {
    if (this._consoleMessages === undefined) {
      (await this.page()).on("console", (message) => {
        if (["error", "warning"].includes(message.type())) this._consoleMessages!.push(message);
      });
    }
    this._consoleMessages = [];
  },
};
