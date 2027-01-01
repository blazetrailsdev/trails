import { Errno } from "../errno.js";
import { File } from "../file.js";
import { _sleepSync } from "../fs-adapter.js";
import { sprintf } from "../kernel-format.js";
import { warn } from "../kernel-warn.js";
import { synchronize } from "../monitor.js";
import { rbObjRespondTo, TEMPORAL_METHOD_TABLE } from "../object.js";
import { RbConfig } from "../rb-config.js";
import { Period } from "./period.js";

interface Dev {
  write(message: string): unknown;
  close?(): unknown;
  stat?(): { size: number; mtime: Date };
}

/** `vendor/ruby/v3.3.11/lib/logger.rb:378`
 * @noRailsEquivalent PERMANENT */
export const ProgName = "logger.rb/v1.6.0";

/**
 * Ruby stdlib `Logger::LogDevice` (`vendor/ruby/v3.3.11/lib/logger/log_device.rb:7`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class LogDevice {
  /** @noRailsEquivalent PERMANENT */
  dev: Dev | null;
  /** @noRailsEquivalent PERMANENT */
  filename: string | null;
  private shiftAge: number | string | null;
  private shiftSize: number | null;
  private shiftPeriodSuffix: string | null;
  private binmode: boolean;
  private nextRotateTime: Date | null = null;
  private _skippedSize = 0;

  /** @noRailsEquivalent PERMANENT */
  constructor(
    log: unknown = null,
    {
      shiftAge = null,
      shiftSize = null,
      shiftPeriodSuffix = null,
      binmode = false,
    }: {
      shiftAge?: number | string | null;
      shiftSize?: number | null;
      shiftPeriodSuffix?: string | null;
      binmode?: boolean;
    } = {},
  ) {
    this.dev = this.filename = this.shiftAge = this.shiftSize = this.shiftPeriodSuffix = null;
    this.binmode = binmode;
    this.setDev(log);
    if (this.filename != null) {
      this.shiftAge = shiftAge ?? 7;
      this.shiftSize = shiftSize ?? 1048576;
      this.shiftPeriodSuffix = shiftPeriodSuffix ?? "%Y%m%d";

      if (typeof this.shiftAge !== "number") {
        const baseTime = rbObjRespondTo(this.dev, "stat") ? this.dev!.stat!().mtime : new Date();
        this.nextRotateTime = Period.nextRotateTime(baseTime, this.shiftAge);
      }
    }
  }

  /** @noRailsEquivalent PERMANENT */
  write(message: string): void {
    try {
      void synchronize.call(this, () => {
        if (this.shiftAge != null && rbObjRespondTo(this.dev, "stat")) {
          try {
            this.checkShiftLog();
          } catch (error) {
            warn(`log shifting failed. ${(error as Error).message}`);
          }
        }
        try {
          this.dev!.write(message);
        } catch (error) {
          warn(`log writing failed. ${(error as Error).message}`);
        }
      });
    } catch (ignored) {
      warn(`log writing failed. ${(ignored as Error).message}`);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  close(): void {
    try {
      void synchronize.call(this, () => this._closeDev());
    } catch {
      this._closeDev();
    }
  }

  /** @noRailsEquivalent PERMANENT */
  reopen(log: unknown = null): this {
    if (this.filename != null) log ??= this.filename;
    if (log != null) {
      void synchronize.call(this, () => {
        if (this.filename != null && this.dev != null) {
          this._closeDev();
          this.filename = null;
        }
        this.setDev(log);
      });
    }
    return this;
  }

  /** @noRailsEquivalent PERMANENT */
  private _closeDev(): void {
    try {
      this.dev!.close!();
    } catch {
      return;
    }
  }

  /** @missingRailsArgs respond_to? — PERMANENT */
  private setDev(log: unknown): void {
    if (rbObjRespondTo(log, "write")) {
      this.dev = log as Dev;
      const path = rbObjRespondTo(log, "path") ? (log as { path(): unknown }).path() : null;
      if (typeof path === "string") {
        if (File.isExist(path)) {
          this.filename = path;
        }
      }
    } else {
      const dev = this.openLogfile(log as string);
      dev.sync = true;
      if (this.binmode) dev.binmode();
      this.dev = dev;
      this.filename = log as string;
    }
  }

  private openLogfile(filename: string): File {
    try {
      return File.open(filename, File.WRONLY | File.APPEND);
    } catch (error) {
      if (!(error instanceof Errno.ENOENT)) throw error;
      return this.createLogfile(filename);
    }
  }

  private createLogfile(filename: string): File {
    let logdev: File;
    try {
      logdev = File.open(filename, File.WRONLY | File.APPEND | File.CREAT | File.EXCL);
      const locked = this._lockEx(logdev);
      if (!locked) warn(`log file ${filename} is created without a lock. ${filename}.lock is held`);
      logdev.sync = true;
      if (this.binmode) logdev.binmode();
      this.addLogHeader(logdev);
      if (locked) logdev.flock(File.LOCK_UN);
    } catch (error) {
      if (!(error instanceof Errno.EEXIST)) throw error;
      logdev = this.openLogfile(filename);
      logdev.sync = true;
    }
    return logdev;
  }

  private addLogHeader(file: File): void {
    if (file.size() === 0) {
      const now = new Date();
      const offset = -now.getTimezoneOffset();
      file.write(
        sprintf(
          "# Logfile created on %04d-%02d-%02d %02d:%02d:%02d %+05d by %s\n",
          now.getFullYear(),
          now.getMonth() + 1,
          now.getDate(),
          now.getHours(),
          now.getMinutes(),
          now.getSeconds(),
          Math.trunc(offset / 60) * 100 + (offset % 60),
          ProgName,
        ),
      );
    }
  }

  private checkShiftLog(): void {
    if (typeof this.shiftAge === "number") {
      if (this.filename != null && this.shiftAge > 0) {
        const { size } = this.dev!.stat!();
        if (size < this._skippedSize) this._skippedSize = 0;
        if (size - this._skippedSize > this.shiftSize!) {
          this._skippedSize = 0;
          this.lockShiftLog(() => this.shiftLogAge());
        }
      }
    } else {
      const now = new Date();
      if (now >= this.nextRotateTime!) {
        this.nextRotateTime = Period.nextRotateTime(now, this.shiftAge);
        this.lockShiftLog(() => this.shiftLogPeriod(Period.previousPeriodEnd(now, this.shiftAge)));
      }
    }
  }

  private lockShiftLog(block: () => void): void {
    if (/mswin|mingw|cygwin/.test(RbConfig.CONFIG["host_os"])) return block();
    let retryLimit = 7;
    let retrySleep = 0.005;
    try {
      while (true) {
        try {
          return File.open(this.filename!, File.WRONLY | File.APPEND, (lock) => {
            if (!this._lockEx(lock)) {
              this._skipRotation();
              warn(`log rotation skipped. ${this.filename}.lock is held`);
            } else if (
              File.isIdentical(this.filename!, lock) &&
              File.isIdentical(lock, this.dev as File)
            ) {
              block();
            } else {
              this._closeDev();
              const dev = this.openLogfile(this.filename!);
              dev.sync = true;
              this.dev = dev;
            }
          });
        } catch (error) {
          if (!(error instanceof Errno.ENOENT)) throw error;
          if (retryLimit <= 0) {
            this._skipRotation();
            warn(`log rotation inter-process lock failed. ${error.message}`);
            return;
          }
          _sleepSync(retrySleep * 1000);
          retryLimit -= 1;
          retrySleep *= 2;
        }
      }
    } catch (error) {
      warn(`log rotation inter-process lock failed. ${(error as Error).message}`);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  private _skipRotation(): void {
    this._skippedSize = this.dev!.stat!().size;
    if (this.nextRotateTime != null) {
      this.nextRotateTime = new Date(Math.max(+this.nextRotateTime, Date.now() + 60_000));
    }
  }

  /** @noRailsEquivalent PERMANENT */
  private _lockEx(file: File): boolean {
    for (let ms = 5; file.flock(File.LOCK_EX | File.LOCK_NB) === false; ms *= 2) {
      if (ms > 320 && File.isExist(`${file.path()}.lock`)) return false;
      _sleepSync(Math.min(ms, 320));
    }
    return true;
  }

  private shiftLogAge(): true {
    for (let i = (this.shiftAge as number) - 3; i >= 0; i--) {
      if (File.isExist(`${this.filename}.${i}`)) {
        File.rename(`${this.filename}.${i}`, `${this.filename}.${i + 1}`);
      }
    }
    this._closeDev();
    File.rename(this.filename!, `${this.filename}.0`);
    this.dev = this.createLogfile(this.filename!);
    return true;
  }

  private shiftLogPeriod(periodEnd: Date): true {
    const strftime = TEMPORAL_METHOD_TABLE.Date.strftime as (time: Date, format: string) => string;
    const suffix = strftime(
      new Date(+periodEnd - periodEnd.getTimezoneOffset() * 60_000),
      this.shiftPeriodSuffix!,
    );
    let ageFile = `${this.filename}.${suffix}`;
    if (File.isExist(ageFile)) {
      let idx = 0;
      while (idx < 100) {
        idx += 1;
        ageFile = `${this.filename}.${suffix}.${idx}`;
        if (!File.isExist(ageFile)) break;
      }
    }
    this._closeDev();
    File.rename(this.filename!, ageFile);
    this.dev = this.createLogfile(this.filename!);
    return true;
  }
}
