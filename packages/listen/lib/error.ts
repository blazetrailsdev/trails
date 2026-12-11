import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

export class Error extends RuntimeError {
  static NotStarted: typeof NotStarted;
  static SymlinkLoop: typeof SymlinkLoop;
  static INotifyMaxWatchesExceeded: typeof INotifyMaxWatchesExceeded;
}

export class NotStarted extends Error {}
export class SymlinkLoop extends Error {}
export class INotifyMaxWatchesExceeded extends Error {}

Error.NotStarted = NotStarted;
Error.SymlinkLoop = SymlinkLoop;
Error.INotifyMaxWatchesExceeded = INotifyMaxWatchesExceeded;
