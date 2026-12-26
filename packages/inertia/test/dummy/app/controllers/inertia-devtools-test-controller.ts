import { InertiaRails } from "@blazetrails/inertia";
import { Pagy } from "@blazetrails/pagy";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ApplicationController, type UrlHelpers } from "./application-controller.js";

export class InertiaDevtoolsTestController extends ApplicationController {
  static {
    this.inertiaShare({ app_name: "Dummy" });
  }

  async props(): Promise<void> {
    await this.render({
      inertia: "DevtoolsComponent",
      props: {
        name: "Brandon",
        password: "hunter2",
        ssn: "123-45-6789",
        optional: InertiaRails.optional(() => "optional param"),
        deferred: InertiaRails.defer(() => "deferred param"),
        items: InertiaRails.merge(() => [1, 2]),
        nested: { first: "first nested param" },
        secrets: { token: InertiaRails.always(() => "nested secret") },
      },
    });
  }

  async nestedShare(): Promise<void> {
    this.inertiaShare({
      auth: {
        badge: InertiaRails.always(() => "A"),
        user: { id: 1, profile: { city: "Portland" } },
      },
    });

    await this.render({
      inertia: "DevtoolsComponent",
      props: { plain_nested: { a: { b: { c: 1 } } } },
    });
  }

  async collection(): Promise<void> {
    await this.render({
      inertia: "DevtoolsComponent",
      props: {
        rows: [
          { hidden: InertiaRails.optional(() => "never on a first load") },
          { name: "first", tag: InertiaRails.always(() => "A") },
          { name: "second", tag: InertiaRails.always(() => "B") },
        ],
      },
    });
  }

  async oversized(): Promise<void> {
    await this.render({ inertia: "DevtoolsComponent", props: { blob: "x".repeat(300_000) } });
  }

  async cached(): Promise<void> {
    await this.render({
      inertia: "DevtoolsComponent",
      props: {
        stats: InertiaRails.cache("devtools_stats", () => ({ count: 42, password: "secret" })),
      },
    });
  }

  async rescued(): Promise<void> {
    await this.render({
      inertia: "DevtoolsComponent",
      props: {
        failing: InertiaRails.defer({ rescue: true }, () => {
          throw new RuntimeError("rescued");
        }),
      },
    });
  }

  async kinds(): Promise<void> {
    const pagy = new Pagy.Offset({ next: 2, page: 1, count: 100 });

    await this.render({
      inertia: "DevtoolsComponent",
      props: {
        plain: "p",
        always: InertiaRails.always(() => "a"),
        items: InertiaRails.merge(() => [1]),
        prepended: InertiaRails.merge({ prepend: true }, () => [0]),
        matched: InertiaRails.merge({ matchOn: "id" }, () => [{ id: 1 }]),
        deep: InertiaRails.deepMerge(() => ({ count: 1 })),
        settings: InertiaRails.once(() => "s"),
        users: InertiaRails.scroll(pagy, () => [{ id: 1 }]),
        ticker: InertiaRails.live("ticker", () => 1),
        more_users: InertiaRails.scroll(pagy, { defer: true, group: "custom" }, () => [{ id: 2 }]),
      },
    });
  }

  async plain(): Promise<void> {
    await this.render({ json: { ok: true, token: "secret-value" } });
  }

  async invalidJson(): Promise<void> {
    await this.render({
      body: Uint8Array.from('{"caf\xE9":1}', (char) => char.charCodeAt(0)),
      contentType: "application/json",
    });
  }

  async create(): Promise<void> {
    await this.redirectTo((this as unknown as UrlHelpers).devtoolsPropsPath({ token: "leaked" }));
  }

  async fragmentRedirect(): Promise<void> {
    await this.inertiaLocation(
      "http://external-website.com/callback#access_token=fragment-secret&state=public",
    );
  }

  boom(): void {
    throw new RuntimeError("devtools boom");
  }
}
