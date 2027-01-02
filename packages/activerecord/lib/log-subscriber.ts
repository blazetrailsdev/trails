import { Attribute } from "@blazetrails/activemodel";
import {
  any,
  BacktraceCleaner,
  classAttribute,
  LogSubscriber as BaseLogSubscriber,
  NotificationEvent as Event,
  type BroadcastLogger,
  type Logger,
} from "@blazetrails/activesupport";
import { eachWithIndex } from "@blazetrails/ruby-compat/enumerable";
import { rbObjAsString, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { verboseQueryLogs } from "./active-record.js";
import { ActiveRecord } from "./namespaces.js";

function byteLength(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === "string") {
    return typeof Buffer !== "undefined"
      ? Buffer.byteLength(value)
      : new TextEncoder().encode(value).length;
  }
  if (typeof ArrayBuffer !== "undefined") {
    if (value instanceof ArrayBuffer) return value.byteLength;
    if (ArrayBuffer.isView(value)) return value.byteLength;
  }
  if (typeof (value as any).byteLength === "number") return (value as any).byteLength;
  return byteLength(rbObjAsString(value));
}

function unwrapDelegator(v: unknown): unknown {
  return v instanceof String && "__getobj__" in v
    ? (v as unknown as { __getobj__(): unknown }).__getobj__()
    : v;
}

function safeJsonStringify(value: unknown): string {
  const probe = JSON.stringify(value, (_key, v) =>
    typeof v === "bigint" ? v.toString() : unwrapDelegator(v),
  );
  let marker = "@bigint@";
  while (probe.includes(marker)) marker += "@";
  const wrapped = JSON.stringify(value, (_key, v) =>
    typeof v === "bigint" ? `${marker}${v.toString()}${marker}` : unwrapDelegator(v),
  );
  const escaped = marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return wrapped.replace(new RegExp(`"${escaped}(-?\\d+)${escaped}"`, "g"), "$1");
}

export class LogSubscriber extends BaseLogSubscriber {
  static readonly IGNORE_PAYLOAD_NAMES = ["SCHEMA", "EXPLAIN"];

  declare static backtraceCleaner: BacktraceCleaner;
  declare backtraceCleaner: BacktraceCleaner;

  strictLoadingViolation(event: Event): void {
    this.debug(undefined, () => {
      const owner = event.payload.owner;
      const reflection = event.payload.reflection as any;
      return this.color(reflection.strictLoadingViolationMessage(owner), BaseLogSubscriber.RED);
    });
  }

  sql(event: Event): boolean | null {
    const payload = event.payload as Event["payload"] & { binds?: any[] | null };

    if (LogSubscriber.IGNORE_PAYLOAD_NAMES.includes(payload.name as string)) return null;

    let name: string;
    if (payload.async) {
      const lockWait = Number(payload.lock_wait ?? payload.lockWait ?? 0);
      name = `ASYNC ${payload.name ?? ""} (${lockWait.toFixed(1)}ms) (db time ${event.duration.toFixed(1)}ms)`;
    } else {
      name = `${payload.name ?? ""} (${event.duration.toFixed(1)}ms)`;
    }

    if (payload.cached) {
      name = `CACHE ${name}`;
    }

    const sql = payload.sql as string;
    let binds: string | null = null;

    if (payload.binds != null && any(payload.binds)) {
      const castedParams = this._typeCastedBinds(
        payload.type_casted_binds ?? payload.typeCastedBinds,
      );
      const bindPairs: [string | null, unknown][] = [];

      eachWithIndex(payload.binds, (attr, i) => {
        const attributeName: string | null = rbObjRespondTo(attr, "name")
          ? attr.name
          : rbObjRespondTo(attr, "get") && rbObjRespondTo(attr[i], "name")
            ? attr[i].name
            : null;

        const filteredParams = this._filter(attributeName, castedParams?.[i]);

        bindPairs.push(this._renderBind(attr, filteredParams));
      });

      binds = `  ${safeJsonStringify(bindPairs)}`;
    }

    const colorizedName = this._colorizePayloadName(
      name,
      payload.name as string | null | undefined,
    );
    const colorizedSql = this.colorizeLogging
      ? this.color(sql, this._sqlColor(sql), { bold: true })
      : sql;

    const message = `  ${colorizedName}  ${colorizedSql}${binds ?? ""}`;
    return this.debug(message);
  }

  /** @internal */
  override get logger(): Logger | BroadcastLogger | null {
    return ActiveRecord.Base.logger ?? null;
  }

  /** @internal */
  protected override debug(progname: string | null = null, block?: () => string): boolean | null {
    if (!super.debug(progname, block)) return null;

    return verboseQueryLogs() ? this._logQuerySource() : null;
  }

  private _logQuerySource(): boolean | null {
    const source = this._querySourceLocation();
    return source ? this.logger!.debug(`  ↳ ${source}`) : null;
  }

  private _querySourceLocation(): string | null {
    return this.backtraceCleaner.firstCleanFrame();
  }

  private _typeCastedBinds(castedBinds: unknown): any[] {
    if (typeof castedBinds === "function") return castedBinds();
    return (castedBinds as any[]) ?? [];
  }

  private _renderBind(attr: unknown, value: unknown): [string | null, unknown] {
    if (attr instanceof Attribute) {
      if (attr.type!.isBinary() && rtest(attr.value())) {
        value = `<${byteLength(rbObjAsString(attr.valueForDatabase))} bytes of binary data>`;
      }
    } else if (Array.isArray(attr)) {
      attr = attr[0] ?? null;
    } else {
      attr = null;
    }

    return [(attr as { name?: string } | null)?.name ?? null, value];
  }

  private _colorizePayloadName(name: string, payloadName: string | null | undefined): string {
    if (!payloadName || payloadName === "" || payloadName === "SQL") {
      return this.color(name, BaseLogSubscriber.MAGENTA, { bold: true });
    }
    return this.color(name, BaseLogSubscriber.CYAN, { bold: true });
  }

  private _sqlColor(sql: string): string {
    let match: RegExpMatchArray | null;
    let color: string | null = null;
    if ((match = sql.match(/^\s*(\w+)(?:\s|$)/))) {
      switch (match[1].toLowerCase()) {
        case "rollback":
          color = BaseLogSubscriber.RED;
          break;
        case "lock":
          color = BaseLogSubscriber.WHITE;
          break;
        case "select":
          if (/for update/i.test(sql)) {
            color = BaseLogSubscriber.WHITE;
          } else {
            color = BaseLogSubscriber.BLUE;
          }
          break;
        case "insert":
          color = BaseLogSubscriber.GREEN;
          break;
        case "update":
          color = BaseLogSubscriber.YELLOW;
          break;
        case "delete":
          color = BaseLogSubscriber.RED;
          break;
      }
    }

    if (color) {
      return color;
    } else {
      if (/transaction\s*$/i.test(sql)) {
        return BaseLogSubscriber.CYAN;
      } else {
        return BaseLogSubscriber.MAGENTA;
      }
    }
  }

  private _filter(name: string | null, value: unknown): unknown {
    return ActiveRecord.Base.inspectionFilter().filterParam(name as string, value);
  }
}

classAttribute.call(LogSubscriber, "backtraceCleaner", { default: new BacktraceCleaner() });

LogSubscriber.subscribeLogLevel("sql", "debug");
LogSubscriber.subscribeLogLevel("strict_loading_violation", "debug");
