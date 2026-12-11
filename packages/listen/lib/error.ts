import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

class ListenError extends RuntimeError {
  static NotStarted: typeof NotStarted;
  static SymlinkLoop: typeof SymlinkLoop;
  static INotifyMaxWatchesExceeded: typeof INotifyMaxWatchesExceeded;
}

export class NotStarted extends ListenError {}
export class SymlinkLoop extends ListenError {}
export class INotifyMaxWatchesExceeded extends ListenError {}

ListenError.NotStarted = NotStarted;
ListenError.SymlinkLoop = SymlinkLoop;
ListenError.INotifyMaxWatchesExceeded = INotifyMaxWatchesExceeded;

export { ListenError as Error };
