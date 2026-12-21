import { IsolatedExecutionState, Notifications } from "@blazetrails/activesupport";

const REGISTRY_KEY = "active_record_explain_registry";

export interface ExplainPayload {
  sql?: string;
  binds?: unknown[];
  name?: string;
  exception?: unknown;
  cached?: boolean;
  [key: string]: unknown;
}

class Subscriber {
  static readonly MUTEX = {
    synchronize<T>(block: () => T): T {
      return block();
    },
  };
  /** @internal */
  static _subscribed = false;

  static ensureSubscribed(): void {
    if (this._subscribed) return;
    this.MUTEX.synchronize(() => {
      if (this._subscribed) return;

      Notifications.subscribe("sql.active_record", new this());
      this._subscribed = true;
    });
  }

  start(_name: unknown, _id: unknown, _payload: ExplainPayload): void {}

  finish(_name: unknown, _id: unknown, payload: ExplainPayload): void {
    if (ExplainRegistry.isCollect() && !this.ignorePayload(payload)) {
      ExplainRegistry.queries.push([payload.sql!, payload.binds!]);
    }
  }

  isSilenced(_name: unknown): boolean {
    return !ExplainRegistry.isCollect();
  }

  static readonly IGNORED_PAYLOADS = ["SCHEMA", "EXPLAIN"];
  static readonly EXPLAINED_SQLS = /^\s*(\/\*.*\*\/)?\s*(with|select|update|delete|insert)\b/i;
  ignorePayload(payload: ExplainPayload): unknown {
    return (
      payload.exception ||
      payload.cached ||
      Subscriber.IGNORED_PAYLOADS.includes(payload.name!) ||
      !Subscriber.EXPLAINED_SQLS.test(payload.sql!)
    );
  }
}

export class ExplainRegistry {
  static Subscriber = Subscriber;

  static start(): void {
    instance().start();
  }

  static get collect(): boolean {
    return instance().collect;
  }

  static set collect(value: boolean) {
    instance().collect = value;
  }

  static isCollect(): boolean {
    return instance().isCollect();
  }

  static get queries(): [string, unknown[]][] {
    return instance().queries;
  }

  static reset(): void {
    instance().reset();
  }

  collect!: boolean;
  queries!: [string, unknown[]][];

  constructor() {
    this.reset();
  }

  /** @noRailsEquivalent PERMANENT */
  initializeCopy(other: ExplainRegistry): void {
    this.queries = [...other.queries];
  }

  start(): void {
    Subscriber.ensureSubscribed();
    this.collect = true;
  }

  isCollect(): boolean {
    return this.collect;
  }

  reset(): void {
    this.collect = false;
    this.queries = [];
  }
}

/** @internal */
export function instance(): ExplainRegistry {
  return (
    IsolatedExecutionState.get<ExplainRegistry>(REGISTRY_KEY) ??
    IsolatedExecutionState.set(REGISTRY_KEY, new ExplainRegistry())
  );
}
