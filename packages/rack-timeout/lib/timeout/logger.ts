import { type Logdev, Logger as TopLevelLogger } from "@blazetrails/ruby-compat/logger";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";
import { Timeout } from "./core.js";
import { type LevelLogger, StateChangeLoggingObserver } from "./logging-observer.js";

let _device: Logdev = null;
let _level: number | string | null = null;
let _logger: LevelLogger | null = null;
let _observer: StateChangeLoggingObserver | null = null;
let _inited = false;

export const Logger = {
  get device(): Logdev {
    return _device;
  },

  set device(newDevice: Logdev) {
    this.update(newDevice, this.level);
  },

  get level(): number | string | null {
    return _level;
  },

  set level(newLevel: number | string | null) {
    this.update(this.device, newLevel);
  },

  get logger(): LevelLogger | null {
    return _logger;
  },

  set logger(newLogger: LevelLogger | null) {
    _observer!.setLogger(newLogger);
    _logger = newLogger;
  },

  init(): void {
    _observer = new StateChangeLoggingObserver();
    Timeout.registerStateChangeObserver("logger", _observer.callback());
    _inited = true;
  },

  disable(): void {
    _observer = _logger = _level = _device = null;
    _inited = false;
    Timeout.unregisterStateChangeObserver("logger");
  },

  update(newDevice: Logdev, newLevel: number | string | null): void {
    if (!_inited) this.init();
    _device = newDevice ?? stderr;
    _level = newLevel ?? TopLevelLogger.INFO;
    this.logger = StateChangeLoggingObserver.mkLogger(this.device, this.level!);
  },
};

Timeout.Logger = Logger;
