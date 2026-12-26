import { ActionController, ActionDispatch, type Request } from "@blazetrails/actionpack";
import {
  ActiveSupportJSON,
  htmlSafe,
  indexWith,
  isPlainObject,
  isPresent,
  presence,
  type SafeBuffer,
} from "@blazetrails/activesupport";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import type { Controller } from "../base-prop.js";
import { InertiaRails } from "../namespaces.js";
import { Collector } from "./collector.js";
import type { AnyProp } from "../props-resolver.js";
import { EntryBuilder } from "./entry-builder.js";
import { EntryStore } from "./entry-store.js";
import { PropClassifier } from "./prop-classifier.js";
import { SourceLocator, type Source } from "./source-locator.js";

export class Recorder {
  static readonly ENV_KEY = "inertia_rails.devtools";
  static readonly PREFETCH_HEADERS: readonly string[] = Object.freeze([
    "Purpose",
    "Sec-Purpose",
    "X-Moz",
  ]);

  readonly request: Request;
  readonly id: string;
  /** @internal */
  private _startedAt: number;
  /** @internal */
  private _collector: Collector | null;
  /** @internal */
  private _shareSources: Record<string, Source | null>;
  /** @internal */
  private _propSources: Record<string, Source>;
  /** @internal */
  private _shareDeclarations: Map<unknown, Source>;
  /** @internal */
  private _basePath: string | null;
  /** @internal */
  private _authorized?: boolean;
  /** @internal */
  private _classifier?: PropClassifier;

  constructor(env: RackEnv) {
    this.request = new ActionDispatch.Request(env);
    this.id = EntryStore.generateId();
    this._startedAt = Process.clockGettime(Process.CLOCK_MONOTONIC);
    this._collector = null;
    this._shareSources = {};
    this._propSources = {};
    this._shareDeclarations = new Map();
    this._basePath = presence(((env["SCRIPT_NAME"] as string) ?? "").replace(/\/$/, "")) ?? null;
  }

  async record(block: () => Promise<RackResponse>): Promise<RackResponse> {
    this.request.env[Recorder.ENV_KEY] = this;
    const [status, headers, body] = await block();
    await this.finish(status, headers);
    return [status, headers, body];
  }

  async isAuthorized(): Promise<boolean> {
    if (this._authorized !== undefined) return this._authorized;

    return (this._authorized = !!(await InertiaRails.Devtools!.swallow(() =>
      InertiaRails.Devtools!.config().isAllows(this.controller),
    )));
  }

  /** @missingRailsCall to_json — PERMANENT */
  discoveryTag(): SafeBuffer | null {
    if (!this.collector) return null;

    return ActionController.Base.helpers()
      .tag()
      .script(htmlSafe(ActiveSupportJSON.encode(this.id)), {
        data: { inertiaDevtoolsId: "", inertiaDevtoolsBasePath: this._basePath },
        type: "application/json",
      });
  }

  renderStarted({
    component,
    renderSource,
    sharedKeys,
  }: {
    component: string;
    renderSource: Source | null;
    sharedKeys: string[];
  }): void {
    this._collector = new Collector({
      component,
      renderSource,
      shareSources: this._shareSources,
      propSources: this._propSources,
      sharedKeys,
    });
  }

  propResolved(path: string, prop: unknown, { reset = false }: { reset?: boolean } = {}): void {
    this._collector!.addProp(path, this.classifier().classify(prop as AnyProp), { reset });
  }

  async serializerFound(serializer: object, path: string | null = null): Promise<void> {
    if (!rbObjRespondTo(serializer, "inertiaPropSources")) return;

    await InertiaRails.Devtools!.swallow(() => {
      const sources = (
        serializer as { inertiaPropSources(): Record<string, [string, number] | null> }
      ).inertiaPropSources();
      for (const [key, source] of Object.entries(sources)) {
        const [file, line] = source ?? [];
        if (file != null) {
          this._propSources[[path, key].filter((part) => part != null).join(".")] = {
            file,
            line: line!,
          };
        }
      }
    });
  }

  pageRendered(page: unknown): void {
    this._collector!.page = page;
  }

  shareDeclared(data: unknown, source: Source | null): void {
    if (source) this._shareDeclarations.set(data, source);
  }

  async shareResolved(data: unknown, result: unknown): Promise<void> {
    if (!(isPlainObject(result) && (await this.isAuthorized()))) return;

    const source =
      typeof data === "function"
        ? SourceLocator.blockSource(data as () => unknown)
        : (this._shareDeclarations.get(data) ?? null);
    const keys = Object.keys(result);
    Object.assign(
      this._shareSources,
      source ? await SourceLocator.keySources(source, keys) : indexWith(keys, null),
    );
  }

  get collector(): Collector | null {
    return this._collector?.page != null ? this._collector : null;
  }

  get controller(): Controller | null {
    return (this.request.env["action_controller.instance"] as Controller | undefined) ?? null;
  }

  elapsedMs(): number {
    return (
      Math.round((Process.clockGettime(Process.CLOCK_MONOTONIC) - this._startedAt) * 1_000_000) /
      1000
    );
  }

  batchId(): string | null {
    if (!this.request.isInertia()) return null;

    return (presence(this.request.headers.get("X-Inertia-Devtools-Parent")) ?? null) as
      string | null;
  }

  tabUuid(): string | null {
    return (presence(this.request.headers.get("X-Inertia-Devtools-Tab")) ?? null) as string | null;
  }

  visitId(): string | null {
    return (presence(this.request.headers.get("X-Inertia-Devtools-Visit")) ?? null) as
      string | null;
  }

  isDeferred(): boolean {
    return isPresent(this.request.headers.get("X-Inertia-Devtools-Deferred"));
  }

  isPoll(): boolean {
    return isPresent(this.request.headers.get("X-Inertia-Devtools-Poll"));
  }

  isPrefetch(): boolean {
    return Recorder.PREFETCH_HEADERS.some((header) =>
      String(this.request.headers.get(header) ?? "")
        .toLowerCase()
        .includes("prefetch"),
    );
  }

  /** @internal */
  private async finish(status: number, headers: RackResponse[1]): Promise<void> {
    if (Object.isFrozen(headers) || !(await this.isAuthorized())) return;

    hashAset(headers, "x-inertia-devtools-id", this.id);
    hashAset(headers, "x-inertia-devtools-parent-out", this.outgoingParentId());
    if (this._basePath != null) hashAset(headers, "x-inertia-devtools-base-path", this._basePath);

    await InertiaRails.Devtools!.swallow(async () => {
      const entry = await new EntryBuilder(this, { status, headers }).build();
      await InertiaRails.Devtools!.store().write(this.id, entry, { tabUuid: this.tabUuid() });
    });
  }

  /** @internal */
  private outgoingParentId(): string {
    if (this.isPrefetch()) return this.id;

    return this.batchId() ?? this.id;
  }

  /** @internal */
  private classifier(): PropClassifier {
    return (this._classifier ??= new PropClassifier({ deferredRequest: this.isDeferred() }));
  }
}
