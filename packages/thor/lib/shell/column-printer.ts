import { printf, puts } from "@blazetrails/ruby-compat/io";
import { fixDiv, fixMod, toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString as toS } from "@blazetrails/ruby-compat/object";
import type { StdStream } from "@blazetrails/ruby-compat/process-adapter";
import { strlen } from "@blazetrails/ruby-compat/string/support";
import * as Terminal from "./terminal.js";

export interface ColumnPrinterOptions {
  indent?: unknown;
  colwidth?: number | null;
  truncate?: number | boolean | null;
  borders?: unknown;
}

export class ColumnPrinter {
  readonly stdout: StdStream;
  readonly options: ColumnPrinterOptions;
  /** @internal */
  protected _indent: number;

  constructor(stdout: StdStream, options: ColumnPrinterOptions = {}) {
    this.stdout = stdout;
    this.options = options;
    this._indent = Number(toI(options.indent));
  }

  print(array: unknown[]): void {
    if (array.length === 0) return;
    const colwidth = Math.max(0, ...array.map((el) => strlen(toS(el)))) + 2;
    array.forEach((value, index) => {
      if (
        (fixMod(index + 1, fixDiv(Terminal.terminalWidth(), colwidth)) === 0 && index !== 0) ||
        index + 1 === array.length
      ) {
        puts.call(this.stdout, value);
      } else {
        printf.call(this.stdout, `%-${colwidth}s`, value);
      }
    });
  }
}
