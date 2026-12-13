import { expect } from "vitest";
import { getAllByLabelText, getAllByRole } from "@testing-library/dom";
import { JSDOM } from "jsdom";
import { ActionDispatch } from "@blazetrails/actionpack";
import { IntegrationTest, type TestResponse } from "@blazetrails/actionpack/testing";
import { Notifications } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { Admin } from "../trails-app/app/active-record/admin.js";
import { assertRendered } from "./http-method-compatibility.js";
import { User } from "../trails-app/app/active-record/user.js";

type Options = Record<string, unknown>;
type Rendered = { _templates: string[] };
type Field = HTMLInputElement;
type SignInOptions = Options & { visit?: string | false };
type Block = () => void | Promise<void>;

interface Host extends IntegrationTest {
  _user?: User;
  _admin?: Admin;
  _doc?: { response: TestResponse; document: Document };
}

export type RouteHelpers = Record<`${string}Path` | `${string}Url`, (...args: unknown[]) => string>;

declare module "@blazetrails/actionpack/testing" {
  interface IntegrationTest {
    warden(): unknown;
    createUser(options?: Options): Promise<User>;
    createAdmin(options?: Options): Promise<Admin>;
    signInAsUser(options?: SignInOptions, block?: Block): Promise<User>;
    signInAsAdmin(options?: SignInOptions, block?: Block): Promise<Admin>;
    assertCurrentUrl(expected: string): void;
    assertUrl(expected: string, actual: string): void;
    assertTemplate(options: string): void;
    /** @internal */
    visitWithOption(given: string | false | undefined, dflt: string): Promise<void>;
    /** @internal */
    prependHost(url: string): string;
    readonly doc: Document;
    _recordedUrl?: string;
    customHeaders?: Record<string, unknown>;
    requestHeaders(): Record<string, unknown>;
    findField(name: string): Field;
    findButton(value: string): Field;
    findLink(text: string): HTMLAnchorElement;
    submitForm(button: Field): Promise<void>;
    followRedirects(url: string): Promise<void>;
  }
}

rbModDefineMethod(IntegrationTest, "warden", function (this: Host) {
  return this.request.env["warden"];
});

rbModDefineMethod(
  IntegrationTest,
  "createUser",
  async function (this: Host, options: Options = {}) {
    return (this._user ??= await (async () => {
      const user = await User.createBang({
        username: "usertest",
        email: options.email ?? "user@test.com",
        password: options.password ?? "12345678",
        passwordConfirmation: options.password ?? "12345678",
        created_at: Time.now().utc(),
      });
      if (options.confirmation_sent_at != null && options.confirmation_sent_at !== false) {
        await user.updateAttribute("confirmation_sent_at", options.confirmation_sent_at);
      }
      if (options.confirm !== false) await user.confirm();
      if (options.locked === true) await user.lockAccessBang();
      User.validationsPerformed = false;
      return user;
    })());
  },
);

rbModDefineMethod(
  IntegrationTest,
  "createAdmin",
  async function (this: Host, options: Options = {}) {
    return (this._admin ??= await (async () => {
      const admin = await Admin.createBang({
        email: options.email ?? "admin@test.com",
        password: "123456",
        passwordConfirmation: "123456",
        active: options.active,
      });
      if (options.confirm !== false) await admin.confirm();
      return admin;
    })());
  },
);

rbModDefineMethod(
  IntegrationTest,
  "signInAsUser",
  async function (this: Host, options: SignInOptions = {}, block?: Block) {
    const user = await this.createUser(options);
    await this.visitWithOption(options.visit, (this as Host & RouteHelpers).newUserSessionPath());
    this.findField("email").setAttribute("value", (options.email as string) ?? "user@test.com");
    this.findField("password").value = (options.password as string) ?? "12345678";
    if (options.rememberMe === true) this.findField("remember me").checked = true;
    await block?.();
    await this.submitForm(this.findButton("Log In"));
    return user;
  },
);

rbModDefineMethod(
  IntegrationTest,
  "signInAsAdmin",
  async function (this: Host, options: SignInOptions = {}, block?: Block) {
    const admin = await this.createAdmin(options);
    await this.visitWithOption(options.visit, (this as Host & RouteHelpers).newAdminSessionPath());
    this.findField("email").setAttribute("value", "admin@test.com");
    this.findField("password").value = "123456";
    await block?.();
    await this.submitForm(this.findButton("Log In"));
    return admin;
  },
);

rbModDefineMethod(IntegrationTest, "assertRedirectedTo", function (this: Host, url: string) {
  const session = this.integrationSession;
  expect(
    [301, 302, 303],
    `Expected status to be 301, 302, or 303, got ${session.status}`,
  ).toContain(session.status);
  this.assertUrl(url, session.headers!.get("Location") as string);
});

rbModDefineMethod(IntegrationTest, "assertCurrentUrl", function (this: Host, expected: string) {
  this.assertUrl(expected, this._recordedUrl!);
});

rbModDefineMethod(
  IntegrationTest,
  "assertUrl",
  function (this: Host, expected: string, actual: string) {
    expect(this.prependHost(actual)).toEqual(this.prependHost(expected));
  },
);

rbModDefineMethod(
  IntegrationTest,
  "visitWithOption",
  async function (this: Host, given: string | false | undefined, dflt: string) {
    if (typeof given === "string") {
      await this.get(given, { headers: this.requestHeaders() });
      await this.followRedirects(given);
    } else if (given !== false) {
      await this.get(dflt, { headers: this.requestHeaders() });
      await this.followRedirects(dflt);
    }
  },
);

rbModDefineMethod(IntegrationTest, "prependHost", function (this: Host, url: string) {
  if (url[0] === "/") url = `http://${this.request.host}${url}`;
  return url;
});

prepend(ActionDispatch.Integration.Session, {
  process(this: Rendered, ...args: unknown[]): Promise<unknown> {
    this._templates = [];
    const record = (...event: unknown[]) => {
      const { virtual_path } = event.at(-1) as { virtual_path: string | null };
      if (virtual_path != null) this._templates.push(virtual_path);
    };
    return Notifications.subscribed(record, "!render_template.action_view", () =>
      rbCallSuper(this, ActionDispatch.Integration.Session.prototype.process, ...args),
    );
  },
});
rbModDefineMethod(IntegrationTest, "assertTemplate", function (this: Host, options: string) {
  assertRendered((this.integrationSession as unknown as Rendered)._templates, options);
});

rbModDefineMethod(IntegrationTest, "doc", {
  get(this: Host): Document {
    if (this._doc?.response !== this.response) {
      const { document } = new JSDOM(this.response.body).window;
      this._doc = { response: this.response, document };
    }
    return this._doc.document;
  },
});

rbModDefineMethod(IntegrationTest, "requestHeaders", function (this: Host): Record<
  string,
  unknown
> {
  return this._recordedUrl == null
    ? { ...this.customHeaders }
    : { ...this.customHeaders, HTTP_REFERER: this._recordedUrl };
});

rbModDefineMethod(IntegrationTest, "findField", function (this: Host, name: string): Field {
  const field = this.doc.getElementById(name) ?? this.doc.getElementsByName(name)[0];
  if (field != null) return field as Field;
  const pattern = new RegExp(`^\\W*${regexpEscape(name)}(\\b|$)`, "i");
  const length = (field: Field) => field.labels![0].textContent.length;
  return getAllByLabelText<Field>(this.doc.body, pattern).sort((a, b) => length(a) - length(b))[0];
});

rbModDefineMethod(IntegrationTest, "findButton", function (this: Host, value: string): Field {
  const pattern = regexpEscape(value);
  return getAllByRole<Field>(this.doc.body, "button").find(
    (button) =>
      new RegExp(`^\\W*${pattern}`, "i").test(button.value) ||
      button.id === value ||
      new RegExp(pattern, "i").test(button.innerHTML),
  )!;
});

rbModDefineMethod(
  IntegrationTest,
  "findLink",
  function (this: Host, text: string): HTMLAnchorElement {
    const pattern = new RegExp(regexpEscape(text), "i");
    const length = (link: HTMLAnchorElement) => link.textContent.length;
    return getAllByRole<HTMLAnchorElement>(this.doc.body, "link")
      .filter((l) => pattern.test(l.textContent) || pattern.test(l.title) || l.id === text)
      .sort((a, b) => length(a) - length(b))[0];
  },
);

rbModDefineMethod(IntegrationTest, "submitForm", async function (this: Host, button: Field) {
  const form = button.form!;
  const data = new this.doc.defaultView!.FormData(form, button);
  for (const field of form.querySelectorAll<Field>("input[type=email][name]")) {
    data.set(field.name, field.getAttribute("value") ?? "");
  }
  const params = new URLSearchParams([...data] as [string, string][]).toString();
  const url = form.getAttribute("action") || this._recordedUrl!;
  const method = form.getAttribute("method")?.toLowerCase() === "post" ? "post" : "get";
  await this[method](url, { params, headers: this.requestHeaders() });
  await this.followRedirects(url);
});

rbModDefineMethod(IntegrationTest, "followRedirects", async function (this: Host, url: string) {
  const domain = (host: string) => host.split(".").slice(-2).join(".");
  for (;;) {
    const { status, location } = this.response;
    if (status < 200 || status > 499) throw new Error(`${url} answered ${status}`);
    this._recordedUrl = url;
    const host = URL.parse(url)?.hostname ?? "www.example.com";
    if (![301, 302, 303, 307].includes(status)) return;
    if (domain(host) !== domain(URL.parse(location!)?.hostname ?? host)) return;
    url = location!;
    await this.get(url, { headers: this.requestHeaders() });
  }
});
