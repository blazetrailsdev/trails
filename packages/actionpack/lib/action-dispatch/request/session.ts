import { block, deleteIf, fetch, hashReplace } from "@blazetrails/ruby-compat/hash";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { rbModName, rbObjId, rbObjInspect } from "@blazetrails/ruby-compat/object";
import { stringifyKeys } from "@blazetrails/activesupport";

import type { Request as Req } from "../http/request.js";

/** @noRailsEquivalent PERMANENT */
export interface SessionStore {
  loadSession(
    req: Req,
  ):
    | [unknown, Record<string, unknown> | Map<string, unknown>]
    | Promise<[unknown, Record<string, unknown> | Map<string, unknown>]>;
  sessionExists(req: Req): boolean;
  deleteSession(req: Req, id: unknown, options: unknown): Promise<unknown>;
  extractSessionId(req: Req): unknown;
}

const ENV_SESSION_KEY = "rack.session";
const ENV_SESSION_OPTIONS_KEY = "rack.session.options";

export class DisabledSessionError extends Error {
  constructor(
    message = "Your application has sessions disabled. To write to the session you must first configure a session store",
  ) {
    super(message);
    this.name = "DisabledSessionError";
  }
}

export class Options {
  private by: SessionStore | null;
  private delegate: Record<string, unknown>;

  static set(req: Req, options: unknown): void {
    req.setHeader(ENV_SESSION_OPTIONS_KEY, options);
  }

  static find(req: Req): unknown {
    return req.getHeader(ENV_SESSION_OPTIONS_KEY);
  }

  constructor(by: SessionStore | null, defaultOptions: Record<string, unknown>) {
    this.by = by;
    this.delegate = { ...defaultOptions };
  }

  get(key: string): unknown {
    return this.delegate[key];
  }

  id(req: Req): unknown {
    return fetch(
      this.delegate,
      "id",
      block(() => this.by!.extractSessionId(req)),
    );
  }

  set(k: string, v: unknown): void {
    this.delegate[k] = v;
  }

  toHash(): Record<string, unknown> {
    return { ...this.delegate };
  }

  valuesAt(...args: string[]): unknown[] {
    return args.map((key) => this.delegate[key]);
  }
}

const Unspecified: unknown = {};

function classNameOf(value: unknown): string {
  if (value === null || value === undefined) return "NilClass";
  return (value as { constructor?: { name?: string } }).constructor?.name ?? typeof value;
}

export class Session {
  private by: SessionStore | null;
  private req: Req;
  protected delegate: Record<string, unknown>;
  protected loaded: boolean;
  private exists: boolean | null;
  private enabled: boolean;
  private _idWas: unknown;
  private idWasInitialized: boolean;
  private loading: Promise<[unknown, Record<string, unknown> | Map<string, unknown>]> | null = null;

  static async create(
    store: SessionStore,
    req: Req,
    defaultOptions: Record<string, unknown>,
  ): Promise<Session> {
    const sessionWas = Session.find(req);
    const session = new Session(store, req);
    if (sessionWas) await session.mergeBang(sessionWas);

    Session.set(req, session);
    Options.set(req, new Options(store, defaultOptions));
    return session;
  }

  static disabled(req: Req): Session {
    const session = new Session(null, req, { enabled: false });
    Options.set(req, new Options(null, { id: null }));
    return session;
  }

  static find(req: Req): Session | null {
    const session = req.getHeader(ENV_SESSION_KEY);
    if (session instanceof Session) return session;
    return null;
  }

  static set(req: Req, session: unknown): void {
    req.setHeader(ENV_SESSION_KEY, session);
  }

  static delete(req: Req): void {
    req.deleteHeader(ENV_SESSION_KEY);
  }

  static Options = Options;

  constructor(by: SessionStore | null, req: Req, { enabled = true }: { enabled?: boolean } = {}) {
    this.by = by;
    this.req = req;
    this.delegate = {};
    this.loaded = false;
    this.exists = null;
    this.enabled = enabled;
    this._idWas = null;
    this.idWasInitialized = false;
  }

  id(): unknown {
    return this.options()!.id(this.req);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  options(): Options | undefined {
    return Options.find(this.req) as Options | undefined;
  }

  async destroy(): Promise<void> {
    await this.clear();

    if (this.isEnabled()) {
      const options = (this.options() ?? {}) as Options;
      await this.by!.deleteSession(this.req, options.id(this.req), options);

      this.loaded = false;
      this.loading = null;
      await this.loadForWriteBang();
    }
  }

  async get(key: unknown): Promise<unknown> {
    await this.loadForReadBang();
    key = String(key);

    if (key === "session_id") {
      const id = this.id() as { publicId?: unknown } | null | undefined;
      return id == null ? null : id.publicId;
    } else {
      return this.delegate[key as string];
    }
  }

  async dig(...keys: unknown[]): Promise<unknown> {
    await this.loadForReadBang();
    keys = keys.map((key, i) => (i === 0 ? String(key) : key));
    let value: unknown = this.delegate;
    for (const key of keys) {
      if (value == null) return undefined;
      value = (value as Record<string, unknown>)[key as string];
    }
    return value;
  }

  async hasKey(key: unknown): Promise<boolean> {
    await this.loadForReadBang();
    return Object.hasOwn(this.delegate, String(key));
  }

  isKey(key: unknown): Promise<boolean> {
    return this.hasKey(key);
  }

  isInclude(key: unknown): Promise<boolean> {
    return this.hasKey(key);
  }

  async keys(): Promise<string[]> {
    await this.loadForReadBang();
    return Object.keys(this.delegate);
  }

  async values(): Promise<unknown[]> {
    await this.loadForReadBang();
    return Object.values(this.delegate);
  }

  async set(key: unknown, value: unknown): Promise<void> {
    await this.loadForWriteBang();
    this.delegate[String(key)] = value;
  }

  store(key: unknown, value: unknown): Promise<void> {
    return this.set(key, value);
  }

  async clear(): Promise<void> {
    await this.loadForDeleteBang();
    this.delegate = {};
  }

  async toHash(): Promise<Record<string, unknown>> {
    await this.loadForReadBang();
    return deleteIf({ ...this.delegate }, (_, v) => v == null);
  }

  toH(): Promise<Record<string, unknown>> {
    return this.toHash();
  }

  async update(hash: unknown): Promise<Record<string, unknown>> {
    const other = hash as
      | { toHash?: () => Record<string, unknown> | Promise<Record<string, unknown>> }
      | null
      | undefined;
    const respondsToToHash = typeof other?.toHash === "function";
    if (!respondsToToHash && (hash == null || typeof hash !== "object" || Array.isArray(hash))) {
      throw new TypeError(`no implicit conversion of ${classNameOf(hash)} into Hash`);
    }

    await this.loadForWriteBang();
    return Object.assign(
      this.delegate,
      stringifyKeys(respondsToToHash ? await other.toHash!() : (hash as Record<string, unknown>)),
    );
  }

  mergeBang(hash: unknown): Promise<Record<string, unknown>> {
    return this.update(hash);
  }

  async delete(key: unknown): Promise<unknown> {
    await this.loadForDeleteBang();
    const k = String(key);
    const value = this.delegate[k];
    delete this.delegate[k];
    return value;
  }

  async fetch(
    key: unknown,
    defaultValue: unknown = Unspecified,
    block?: (key: string) => unknown,
  ): Promise<unknown> {
    await this.loadForReadBang();
    const k = String(key);
    if (defaultValue === Unspecified) {
      if (Object.hasOwn(this.delegate, k)) return this.delegate[k];
      if (block) return block(k);
      throw new KeyError(`key not found: "${k}"`, { receiver: this.delegate, key: k });
    } else {
      if (Object.hasOwn(this.delegate, k)) return this.delegate[k];
      if (block) return block(k);
      return defaultValue;
    }
  }

  inspect(): string {
    if (this.isLoaded()) {
      return rbObjInspect(this);
    } else {
      return `#<${rbModName(this.constructor)}:0x${(rbObjId(this) * 2).toString(16)} not yet loaded>`;
    }
  }

  isExists(): boolean {
    if (!this.isEnabled()) return false;
    if (this.exists !== null) return this.exists;
    return (this.exists = this.by!.sessionExists(this.req));
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  async isEmpty(): Promise<boolean> {
    await this.loadForReadBang();
    return Object.keys(this.delegate).length === 0;
  }

  async each(block: (key: string, value: unknown) => void): Promise<void> {
    for (const [key, value] of Object.entries(await this.toHash())) {
      block(key, value);
    }
  }

  async idWas(): Promise<unknown> {
    await this.loadForReadBang();
    return this._idWas;
  }

  private async loadForReadBang(): Promise<void> {
    if (!this.isLoaded() && this.isExists()) await this.loadBang();
  }

  private async loadForWriteBang(): Promise<void> {
    if (this.isEnabled()) {
      if (!this.isLoaded()) await this.loadBang();
    } else {
      throw new DisabledSessionError();
    }
  }

  private async loadForDeleteBang(): Promise<void> {
    if (this.isEnabled() && !this.isLoaded()) await this.loadBang();
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  async loadBang(): Promise<void> {
    if (this.isEnabled()) {
      if (!this.isExists()) this.idWasInitialized = true;
      const [id, session] = await (this.loading ??= Promise.resolve(
        this.by!.loadSession(this.req),
      ));
      if (this.isLoaded()) return;
      this.options()!.set("id", id);
      hashReplace(this.delegate, stringifyKeys(session));
      if (!this.idWasInitialized) this._idWas = id;
    }
    this.idWasInitialized = true;
    this.loaded = true;
  }
}

Object.defineProperty(Session, "name", { value: "ActionDispatch::Request::Session" });
