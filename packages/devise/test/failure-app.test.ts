import { describe, expect, it } from "vitest";
import { ActionDispatch, Mime } from "@blazetrails/actionpack";
import { Responder } from "@blazetrails/responders";
import { TopLevel, humanize, include } from "@blazetrails/activesupport";
import "./test-helper.js";
import { Devise } from "../lib/index.js";
import { FailureApp } from "../lib/failure-app.js";
import "@blazetrails/vitest-matchers";
import { useDeviseSchema } from "./orm/active-record.js";
import { swap } from "./support/helpers.js";

type Env = Record<string, unknown>;
type RackResponse = [number, { get(key: string): string | undefined }, { body: string }];

class RootFailureApp extends FailureApp {
  fakeApp(): object {
    return {};
  }
}

const subdomainRoutes = new ActionDispatch.Routing.RouteSet();
subdomainRoutes.draw(function () {
  this.scope({ subdomain: "sub" }, () => {
    this.root({ to: "foo#bar" });
  });
});

class FailureWithSubdomain extends RootFailureApp {
  static {
    include(this, subdomainRoutes.urlHelpers());
  }
}

class FailureWithI18nOptions extends FailureApp {
  protected override i18nOptions(options: Env): Env {
    return { ...options, name: "Steve" };
  }
}

class FakeURLHelpers {}

class FakeRoutesWithoutRoot {
  urlHelpers(): FakeURLHelpers {
    return new FakeURLHelpers();
  }
}

class FakeAppWithoutRootPath {
  routes(): FakeRoutesWithoutRoot {
    return new FakeRoutesWithoutRoot();
  }
}

class FailureWithoutRootPath extends FailureApp {
  get mainApp(): unknown {
    return new FakeAppWithoutRootPath();
  }
}

class FakeEngine {
  newUserOnEngineSessionUrl(_: unknown): string {
    return "/user_on_engines/sign-in";
  }
}

class FakeEngineApp extends FailureApp {
  private _fakeEngine?: FakeEngine;

  get mainApp(): unknown {
    throw new Error("main_app router called instead of fake_engine");
  }

  fakeEngine(): FakeEngine {
    return (this._fakeEngine ??= new FakeEngine());
  }
}

class RequestWithoutFlashSupport extends ActionDispatch.Request {}
Object.defineProperty(RequestWithoutFlashSupport.prototype, "flash", { value: undefined });

function stubEverything(): object {
  return new Proxy({}, { get: (_target, name) => (name === "then" ? undefined : () => null) });
}

let response: RackResponse;
let request: InstanceType<typeof ActionDispatch.Request>;

async function callFailure(envParams: Env = {}): Promise<void> {
  const formats = envParams.formats;
  delete envParams.formats;
  const env: Env = {
    REQUEST_URI: "http://test.host/",
    HTTP_HOST: "test.host",
    REQUEST_METHOD: "GET",
    "warden.options": { scope: "user" },
    "action_dispatch.request.formats": Array.isArray(formats)
      ? formats
      : [formats ?? Mime.get("html")],
    "rack.input": "",
    warden: { message: () => null },
  };
  Object.assign(env, envParams);

  if ("action_dispatch.request.formats" in env && env["action_dispatch.request.formats"] == null) {
    delete env["action_dispatch.request.formats"];
  }

  const app = (env.app ?? FailureApp) as typeof FailureApp;
  delete env.app;
  response = (await app.call(env)) as RackResponse;
  const requestKlass = (env.requestKlass ??
    ActionDispatch.Request) as typeof ActionDispatch.Request;
  delete env.requestKlass;
  request = new requestKlass(env);
}

function actionControllerConfig(): object {
  return (TopLevel.Trails!.application!.config as unknown as { actionController: object })
    .actionController;
}

async function flashAlert(): Promise<unknown> {
  return (await request.flash).get("alert");
}

describe("FailureTest", () => {
  useDeviseSchema();

  describe("When redirecting", () => {
    it("returns to the default redirect location", async () => {
      await callFailure();
      expect(response[0]).toBe(302);
      expect(await flashAlert()).toBe("You need to sign in or sign up before continuing.");
      expect(response[1].get("Location")).toBe("http://test.host/users/sign-in");
    });

    it("returns to the default redirect location considering subdomain", async () => {
      await callFailure({ "warden.options": { scope: "subdomain_user" } });
      expect(response[0]).toBe(302);
      expect(await flashAlert()).toBe("You need to sign in or sign up before continuing.");
      expect(response[1].get("Location")).toBe("http://sub.test.host/subdomain_users/sign-in");
    });

    it("returns to the default redirect location for wildcard requests", async () => {
      await callFailure({ "action_dispatch.request.formats": null, HTTP_ACCEPT: "*/*" });
      expect(response[0]).toBe(302);
      expect(response[1].get("Location")).toBe("http://test.host/users/sign-in");
    });

    it("returns to the root path if no session path is available", async () => {
      await swap(Devise, { routerName: "fakeApp" }, async () => {
        await callFailure({ app: RootFailureApp });
        expect(response[0]).toBe(302);
        expect(await flashAlert()).toBe("You need to sign in or sign up before continuing.");
        expect(response[1].get("Location")).toBe("http://test.host/");
      });
    });

    it("returns to the root path even when it's not defined", async () => {
      await callFailure({ app: FailureWithoutRootPath });
      expect(response[0]).toBe(302);
      expect(await flashAlert()).toBe("You need to sign in or sign up before continuing.");
      expect(response[1].get("Location")).toBe("http://test.host/");
    });

    it("returns to the root path considering subdomain if no session path is available", async () => {
      await swap(Devise, { routerName: "fakeApp" }, async () => {
        await callFailure({ app: FailureWithSubdomain });
        expect(response[0]).toBe(302);
        expect(await flashAlert()).toBe("You need to sign in or sign up before continuing.");
        expect(response[1].get("Location")).toBe("http://sub.test.host/");
      });
    });

    it("returns to the default redirect location considering the router for supplied scope", async () => {
      await callFailure({ app: FakeEngineApp, "warden.options": { scope: "user_on_engine" } });
      expect(response[0]).toBe(302);
      expect(await flashAlert()).toBe("You need to sign in or sign up before continuing.");
      expect(response[1].get("Location")).toBe("http://test.host/user_on_engines/sign-in");
    });

    it("returns to the default redirect location considering the relative url root", async () => {
      await swap(TopLevel.Trails!.application!.config, { relativeUrlRoot: "/sample" }, async () => {
        await callFailure();
        expect(response[0]).toBe(302);
        expect(response[1].get("Location")).toBe("http://test.host/sample/users/sign-in");
      });
    });

    it("returns to the default redirect location considering the relative url root and subdomain", async () => {
      await swap(TopLevel.Trails!.application!.config, { relativeUrlRoot: "/sample" }, async () => {
        await callFailure({ "warden.options": { scope: "subdomain_user" } });
        expect(response[0]).toBe(302);
        expect(response[1].get("Location")).toBe(
          "http://sub.test.host/sample/subdomain_users/sign-in",
        );
      });
    });

    it("returns to the default redirect location considering action_controller's relative url root", async () => {
      await swap(actionControllerConfig(), { relativeUrlRoot: "/sample" }, async () => {
        await callFailure();
        expect(response[0]).toBe(302);
        expect(response[1].get("Location")).toBe("http://test.host/sample/users/sign-in");
      });
    });

    it("returns to the default redirect location considering action_controller's relative url root and subdomain", async () => {
      await swap(actionControllerConfig(), { relativeUrlRoot: "/sample" }, async () => {
        await callFailure({ "warden.options": { scope: "subdomain_user" } });
        expect(response[0]).toBe(302);
        expect(response[1].get("Location")).toBe(
          "http://sub.test.host/sample/subdomain_users/sign-in",
        );
      });
    });

    it("uses the proxy failure message as symbol", async () => {
      await callFailure({ warden: { message: () => ":invalid" } });
      expect(await flashAlert()).toBe("Invalid email or password.");
      expect(response[1].get("Location")).toBe("http://test.host/users/sign-in");
    });

    it("supports authentication_keys as a Hash for the flash message", async () => {
      await swap(Devise, { authenticationKeys: { email: true, login: true } }, async () => {
        await callFailure({ warden: { message: () => ":invalid" } });
        expect(await flashAlert()).toBe("Invalid email, login or password.");
      });
    });

    it("downcases authentication_keys for the flash message", async () => {
      await callFailure({ warden: { message: () => ":invalid" } });
      expect(await flashAlert()).toBe("Invalid email or password.");
    });

    it("humanizes the flash message", async () => {
      await callFailure({ warden: { message: () => ":invalid" } });
      expect(await flashAlert()).toBe(humanize((await flashAlert()) as string));
    });

    it("uses custom i18n options", async () => {
      await callFailure({
        warden: { message: () => ":does_not_exist" },
        app: FailureWithI18nOptions,
      });
      expect(await flashAlert()).toBe("User Steve does not exist");
    });

    it("respects the i18n locale passed via warden options when redirecting", async () => {
      await callFailure({
        warden: { message: () => ":invalid" },
        "warden.options": { locale: "pt-BR" },
      });

      expect(await flashAlert()).toBe("Email ou senha inválidos.");
      expect(response[1].get("Location")).toBe("http://test.host/users/sign-in");

      await callFailure({
        warden: { message: () => ":invalid" },
        "warden.options": { locale: "de" },
      });

      expect(await flashAlert()).toBe("E-Mail oder Passwort ist ungültig.");
      expect(response[1].get("Location")).toBe("http://test.host/users/sign-in");
    });

    it("uses the proxy failure message as string", async () => {
      await callFailure({ warden: { message: () => "Hello world" } });
      expect(await flashAlert()).toBe("Hello world");
      expect(response[1].get("Location")).toBe("http://test.host/users/sign-in");
    });

    it("set content type to default text/html", async () => {
      await callFailure();
      expect(response[1].get("Content-Type")).toBe("text/html; charset=utf-8");
    });

    it("set up a default message", async () => {
      await callFailure();
      expect(response[2].body).toBeEmpty();
    });

    it("works for any navigational format", async () => {
      await swap(Devise, { navigationalFormats: [":json"] }, async () => {
        await callFailure({ formats: Mime.get("json") });
        expect(response[0]).toBe(302);
      });
    });

    it("redirects the correct format if it is a non-html format request", async () => {
      await swap(Devise, { navigationalFormats: [":js"] }, async () => {
        await callFailure({ formats: Mime.get("js") });
        expect(response[1].get("Location")).toBe("http://test.host/users/sign-in.js");
      });
    });
  });

  describe("For HTTP request", () => {
    it("return 401 status", async () => {
      await callFailure({ formats: Mime.get("json") });
      expect(response[0]).toBe(401);
    });

    it("return appropriate body for xml", async () => {
      await callFailure({ formats: Mime.get("xml") });
      const result = `<?xml version="1.0" encoding="UTF-8"?>\n<errors>\n  <error>You need to sign in or sign up before continuing.</error>\n</errors>\n`;
      expect(response[2].body).toBe(result);
    });

    it("return appropriate body for json", async () => {
      await callFailure({ formats: Mime.get("json") });
      const result = `{"error":"You need to sign in or sign up before continuing."}`;
      expect(response[2].body).toBe(result);
    });

    it("return 401 status for unknown formats", async () => {
      await callFailure({ formats: [] });
      expect(response[0]).toBe(401);
    });

    it("return WWW-authenticate headers if model allows", async () => {
      await callFailure({ formats: Mime.get("json") });
      expect(response[1].get("WWW-Authenticate")).toBe('Basic realm="Application"');
    });

    it("does not return WWW-authenticate headers if model does not allow", async () => {
      await swap(Devise, { httpAuthenticatable: false }, async () => {
        await callFailure({ formats: Mime.get("json") });
        expect(response[1].get("WWW-Authenticate")).toBeUndefined();
      });
    });

    it("works for any non navigational format", async () => {
      await swap(Devise, { navigationalFormats: [] }, async () => {
        await callFailure({ formats: Mime.get("html") });
        expect(response[0]).toBe(401);
      });
    });

    it("uses the failure message as response body", async () => {
      await callFailure({ formats: Mime.get("xml"), warden: { message: () => ":invalid" } });
      expect(response[2].body).toMatch("<error>Invalid email or password.</error>");
    });

    it("respects the i18n locale passed via warden options when responding to HTTP request", async () => {
      await callFailure({
        formats: Mime.get("json"),
        warden: { message: () => ":invalid" },
        "warden.options": { locale: "pt-BR" },
      });

      expect(response[2].body).toBe(`{"error":"Email ou senha inválidos."}`);
    });

    describe("on ajax call", () => {
      describe("when http_authenticatable_on_xhr is false", () => {
        it("dont return 401 with navigational formats", async () => {
          await swap(Devise, { httpAuthenticatableOnXhr: false }, async () => {
            await callFailure({
              formats: Mime.get("html"),
              HTTP_X_REQUESTED_WITH: "XMLHttpRequest",
            });
            expect(response[0]).toBe(302);
            expect(response[1].get("Location")).toBe("http://test.host/users/sign-in");
          });
        });

        it("dont return 401 with non navigational formats", async () => {
          await swap(Devise, { httpAuthenticatableOnXhr: false }, async () => {
            await callFailure({
              formats: Mime.get("json"),
              HTTP_X_REQUESTED_WITH: "XMLHttpRequest",
            });
            expect(response[0]).toBe(302);
            expect(response[1].get("Location")).toBe("http://test.host/users/sign-in.json");
          });
        });
      });

      describe("when http_authenticatable_on_xhr is true", () => {
        it("return 401", async () => {
          await swap(Devise, { httpAuthenticatableOnXhr: true }, async () => {
            await callFailure({
              formats: Mime.get("html"),
              HTTP_X_REQUESTED_WITH: "XMLHttpRequest",
            });
            expect(response[0]).toBe(401);
          });
        });

        it("skip WWW-Authenticate header", async () => {
          await swap(Devise, { httpAuthenticatableOnXhr: true }, async () => {
            await callFailure({
              formats: Mime.get("html"),
              HTTP_X_REQUESTED_WITH: "XMLHttpRequest",
            });
            expect(response[1].get("WWW-Authenticate")).toBeUndefined();
          });
        });
      });
    });
  });

  describe("With recall", () => {
    it("calls the original controller if invalid email or password", async () => {
      const env = {
        "warden.options": { recall: "devise/sessions#new", attemptedPath: "/users/sign-in" },
        "devise.mapping": Devise.mappings["user"],
        warden: stubEverything(),
      };
      await callFailure(env);
      expect(response[2].body).toContain("<h2>Log in</h2>");
      expect(response[2].body).toContain("Invalid email or password.");
    });

    it("calls the original controller if not confirmed email", async () => {
      const env = {
        "warden.options": {
          recall: "devise/sessions#new",
          attemptedPath: "/users/sign-in",
          message: ":unconfirmed",
        },
        "devise.mapping": Devise.mappings["user"],
        warden: stubEverything(),
      };
      await callFailure(env);
      expect(response[2].body).toContain("<h2>Log in</h2>");
      expect(response[2].body).toContain(
        "You have to confirm your email address before continuing.",
      );
    });

    it("calls the original controller if inactive account", async () => {
      const env = {
        "warden.options": {
          recall: "devise/sessions#new",
          attemptedPath: "/users/sign-in",
          message: ":inactive",
        },
        "devise.mapping": Devise.mappings["user"],
        warden: stubEverything(),
      };
      await callFailure(env);
      expect(response[2].body).toContain("<h2>Log in</h2>");
      expect(response[2].body).toContain("Your account is not activated yet.");
    });

    it("calls the original controller with the proper environment considering the relative url root", async () => {
      await swap(TopLevel.Trails!.application!.config, { relativeUrlRoot: "/sample" }, async () => {
        const env = {
          "warden.options": {
            recall: "devise/sessions#new",
            attemptedPath: "/sample/users/sign-in",
          },
          "devise.mapping": Devise.mappings["user"],
          warden: stubEverything(),
        };
        await callFailure(env);
        expect(response[2].body).toContain("<h2>Log in</h2>");
        expect(response[2].body).toContain("Invalid email or password.");
        expect(request.env["SCRIPT_NAME"]).toBe("/sample");
        expect(request.env["PATH_INFO"]).toBe("/users/sign-in");
      });
    });

    it("respects the i18n locale passed via warden options when recalling original controller", async () => {
      const env = {
        "warden.options": {
          recall: "devise/sessions#new",
          attemptedPath: "/users/sign-in",
          locale: "pt-BR",
        },
        "devise.mapping": Devise.mappings["user"],
        warden: stubEverything(),
      };
      await callFailure(env);

      expect(response[2].body).toContain("<h2>Log in</h2>");
      expect(response[2].body).toContain("Email ou senha inválidos.");
    });

    it.runIf("errorStatus" in Responder)(
      "respects the configured responder `error_status` for the status code",
      async () => {
        await swap(Devise.responder, { errorStatus: ":unprocessable_entity" }, async () => {
          const env = {
            "warden.options": { recall: "devise/sessions#new", attemptedPath: "/users/sign-in" },
            "devise.mapping": Devise.mappings["user"],
            warden: stubEverything(),
          };
          await callFailure(env);

          expect(response[0]).toBe(422);
          expect(response[2].body).toContain("Invalid email or password.");
        });
      },
    );

    it.runIf("errorStatus" in Responder)(
      "respects the configured responder `redirect_status` if the recall app returns a redirect status code",
      async () => {
        await swap(Devise.responder, { redirectStatus: ":see_other" }, async () => {
          const env = {
            "warden.options": {
              recall: "devise/registrations#cancel",
              attemptedPath: "/users/cancel",
            },
            "devise.mapping": Devise.mappings["user"],
            warden: stubEverything(),
          };
          await callFailure(env);

          expect(response[0]).toBe(303);
        });
      },
    );

    it.skipIf("errorStatus" in Responder)(
      "uses default hardcoded responder `error_status` for the status code since responders version does not support configuring it",
      async () => {
        const env = {
          "warden.options": { recall: "devise/sessions#new", attemptedPath: "/users/sign-in" },
          "devise.mapping": Devise.mappings["user"],
          warden: stubEverything(),
        };
        await callFailure(env);

        expect(response[0]).toBe(200);
        expect(response[2].body).toContain("Invalid email or password.");
      },
    );

    it.skipIf("errorStatus" in Responder)(
      "users default hardcoded responder `redirect_status` for the status code since responders version does not support configuring it",
      async () => {
        const env = {
          "warden.options": {
            recall: "devise/registrations#cancel",
            attemptedPath: "/users/cancel",
          },
          "devise.mapping": Devise.mappings["user"],
          warden: stubEverything(),
        };
        await callFailure(env);

        expect(response[0]).toBe(302);
      },
    );
  });

  describe("Lazy loading", () => {
    it("loads", () => {
      expect(
        (new FailureApp() as unknown as { isLazyLoadingWorks(): string }).isLazyLoadingWorks(),
      ).toBe("yes it does");
    });
  });

  describe("Without Flash Support", () => {
    it("returns to the default redirect location without a flash message", async () => {
      await callFailure({ requestKlass: RequestWithoutFlashSupport });
      expect(response[0]).toBe(302);
      expect(response[1].get("Location")).toBe("http://test.host/users/sign-in");
    });
  });
});
