import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Basic } from "./shell/basic.js";
import { Color } from "./shell/color.js";
import * as Terminal from "./shell/terminal.js";

type ShellClass = new () => Basic;

const singleton = {
  /** @internal */
  _shell: null as ShellClass | null,

  set shell(shell: ShellClass | null) {
    this._shell = shell;
  },

  get shell(): ShellClass {
    if (this._shell == null) {
      if (env["THOR_SHELL"] != null && env["THOR_SHELL"] !== "") {
        this._shell = constGet(Shell, env["THOR_SHELL"]) as ShellClass;
      } else if (/mswin|mingw/.test(RbConfig.CONFIG["host_os"]) && env["ANSICON"] == null) {
        this._shell = Shell.Basic;
      } else {
        this._shell = Shell.Color;
      }
    }
    return this._shell;
  },
};

const singletonMethods = Object.getOwnPropertyDescriptors(singleton);
for (const descriptor of Object.values(singletonMethods)) descriptor.enumerable = false;

export const Base = Object.defineProperties({}, singletonMethods) as typeof singleton;

export interface Shell {
  /** @internal */
  _shell?: Basic | null;
  shell: Basic;
  ask(...args: Parameters<Basic["ask"]>): ReturnType<Basic["ask"]>;
  error(...args: Parameters<Basic["error"]>): void;
  setColor(...args: Parameters<Basic["setColor"]>): string;
  isYes(...args: Parameters<Basic["isYes"]>): ReturnType<Basic["isYes"]>;
  isNo(...args: Parameters<Basic["isNo"]>): ReturnType<Basic["isNo"]>;
  say(...args: Parameters<Basic["say"]>): void;
  sayError(...args: Parameters<Basic["sayError"]>): void;
  sayStatus(...args: Parameters<Basic["sayStatus"]>): ReturnType<Basic["sayStatus"]>;
  printInColumns(...args: Parameters<Basic["printInColumns"]>): void;
  printTable(...args: Parameters<Basic["printTable"]>): void;
  printWrapped(...args: Parameters<Basic["printWrapped"]>): void;
  fileCollision(...args: Parameters<Basic["fileCollision"]>): ReturnType<Basic["fileCollision"]>;
  terminalWidth(): number;
  withPadding<T>(block: () => T): T;
}

const SHELL_DELEGATED_METHODS = [
  "ask",
  "error",
  "setColor",
  "isYes",
  "isNo",
  "say",
  "sayError",
  "sayStatus",
  "printInColumns",
  "printTable",
  "printWrapped",
  "fileCollision",
  "terminalWidth",
];

function setShell(this: Shell, shell: Basic | null | undefined): void {
  this._shell = shell;
}

function shell(this: Shell): Basic {
  return (this._shell ??= new Base.shell());
}

function ask(this: Shell, ...args: Parameters<Basic["ask"]>): ReturnType<Basic["ask"]> {
  return this.shell.ask(...args);
}

function error(this: Shell, ...args: Parameters<Basic["error"]>): void {
  return this.shell.error(...args);
}

function setColor(this: Shell, ...args: Parameters<Basic["setColor"]>): string {
  return this.shell.setColor(...args);
}

function isYes(this: Shell, ...args: Parameters<Basic["isYes"]>): ReturnType<Basic["isYes"]> {
  return this.shell.isYes(...args);
}

function isNo(this: Shell, ...args: Parameters<Basic["isNo"]>): ReturnType<Basic["isNo"]> {
  return this.shell.isNo(...args);
}

function say(this: Shell, ...args: Parameters<Basic["say"]>): void {
  return this.shell.say(...args);
}

function sayError(this: Shell, ...args: Parameters<Basic["sayError"]>): void {
  return this.shell.sayError(...args);
}

function sayStatus(
  this: Shell,
  ...args: Parameters<Basic["sayStatus"]>
): ReturnType<Basic["sayStatus"]> {
  return this.shell.sayStatus(...args);
}

function printInColumns(this: Shell, ...args: Parameters<Basic["printInColumns"]>): void {
  return this.shell.printInColumns(...args);
}

function printTable(this: Shell, ...args: Parameters<Basic["printTable"]>): void {
  return this.shell.printTable(...args);
}

function printWrapped(this: Shell, ...args: Parameters<Basic["printWrapped"]>): void {
  return this.shell.printWrapped(...args);
}

function fileCollision(
  this: Shell,
  ...args: Parameters<Basic["fileCollision"]>
): ReturnType<Basic["fileCollision"]> {
  return this.shell.fileCollision(...args);
}

function terminalWidth(this: Shell): number {
  return (this.shell as Basic & { terminalWidth(): number }).terminalWidth();
}

function withPadding<T>(this: Shell, block: () => T): T {
  this.shell.padding += 1;
  return rbEnsure(block, () => {
    this.shell.padding -= 1;
  });
}

/** @internal */
function _sharedConfiguration(this: Shell): Record<string, unknown> {
  return Object.assign(rbCallSuper(this, _sharedConfiguration) as Record<string, unknown>, {
    shell: this.shell,
  });
}

export const Shell = {
  SHELL_DELEGATED_METHODS,
  Basic,
  Color,
  Terminal,
  ask,
  error,
  setColor,
  isYes,
  isNo,
  say,
  sayError,
  sayStatus,
  printInColumns,
  printTable,
  printWrapped,
  fileCollision,
  terminalWidth,
  withPadding,
  _sharedConfiguration,
} as {
  SHELL_DELEGATED_METHODS: string[];
  Basic: typeof Basic;
  Color: typeof Color;
  HTML?: typeof Basic;
} & Record<string, unknown>;
Object.defineProperty(Shell, "shell", {
  get: shell,
  set: setShell,
  enumerable: true,
  configurable: true,
});
