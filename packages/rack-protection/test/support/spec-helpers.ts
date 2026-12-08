import { Builder, Config, Head, Lint, type MockResponse, type RackEnv } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { block as blockArg } from "@blazetrails/ruby-compat/hash";

import { DummyApp } from "./dummy-app.js";

type App = unknown;
type BuilderBlock = (builder: Builder) => void;

export class SpecHelpers {
  private _app: App | null = null;
  private _session: Session | null = null;

  constructor(readonly describedClass: unknown) {}

  get app(): App {
    return this._app ?? this.mockApp(DummyApp);
  }

  set app(app: App) {
    this._app = app;
  }

  mockApp(app: App | null = null, { lint = true } = {}, block?: BuilderBlock): App {
    if (app != null) {
      const klass = this.describedClass;
      return this.mockApp(null, {}, (builder) => {
        builder.use(Head);
        builder.use(
          Config,
          blockArg((e: RackEnv) => {
            e["rack.session"] ||= {};
          }),
        );
        builder.use(klass);
        builder.run(app as never);
      });
    } else if (lint) {
      return (this._app = new Lint(new Builder(null, {}, block).toApp() as never));
    } else {
      return (this._app = new Builder(null, {}, block).toApp());
    }
  }

  withHeaders(headers: Record<string, string>) {
    return () => [200, { "content-type": "text/plain", ...headers }, ["ok"]];
  }

  env(): RackEnv {
    return DummyApp.lastEnv!;
  }

  currentSession(): Session {
    return (this._session ??= new Session(this.app as never));
  }

  lastResponse(): MockResponse {
    return this.currentSession().lastResponse();
  }

  body(): string {
    return this.lastResponse().body;
  }

  headers(): MockResponse["headers"] {
    return this.lastResponse().headers;
  }

  status(): number {
    return this.lastResponse().status;
  }

  get(uri: string, params: unknown = {}, env: RackEnv = {}): Promise<MockResponse> {
    return this.currentSession().get(uri, params, env);
  }

  post(uri: string, params: unknown = {}, env: RackEnv = {}): Promise<MockResponse> {
    return this.currentSession().post(uri, params, env);
  }

  put(uri: string, params: unknown = {}, env: RackEnv = {}): Promise<MockResponse> {
    return this.currentSession().put(uri, params, env);
  }

  delete(uri: string, params: unknown = {}, env: RackEnv = {}): Promise<MockResponse> {
    return this.currentSession().delete(uri, params, env);
  }

  head(uri: string, params: unknown = {}, env: RackEnv = {}): Promise<MockResponse> {
    return this.currentSession().head(uri, params, env);
  }
}
