import { afterEach, describe, expect, it } from "vitest";
import { Configuration, InertiaRails } from "../../lib/index.js";
import { integrationSession, parsedBody } from "../test-helper.js";
import { withEnv } from "../support/helper-module.js";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import { rbObjClone } from "@blazetrails/ruby-compat/include";
import { Thread } from "@blazetrails/ruby-compat/thread";

function resetConfigBang(): void {
  InertiaRails.configure((config) => {
    config.version = null;
    config.layout = "application";
    config.xsrfCookieRefresh = "always";
  });
}

describe("Inertia configuration", () => {
  afterEach(() => {
    resetConfigBang();
  });
  describe("InertiaRails::Configuration", () => {
    it("does not allow to modify options after frozen", () => {
      const config = Configuration.default();
      config.ssrEnabled = true;
      expect(config.ssrEnabled).toBe(true);
      config.freeze();
      expect(() => {
        config.ssrEnabled = false;
      }).toThrow(FrozenError);
      expect(() => {
        config.mergeBang(Configuration.default());
      }).toThrow(FrozenError);
      expect(() => {
        rbObjClone(config).ssrEnabled = false;
      }).toThrow(FrozenError);
      expect(() => {
        const mergedConfig = config.merge(Configuration.default());
        expect(mergedConfig.ssrEnabled).toBe(false);
      }).not.toThrow();
    });

    describe("#bind_controller", () => {
      it("evaluates callables in the controller and keeps its options apart from the source", () => {
        const controller = { currentVersion: "from-controller" } as never;
        const config = new Configuration({
          version(this: { currentVersion: string }) {
            return this.currentVersion;
          },
          ssrEnabled: false,
        });
        const bound = config.bindController(controller);
        bound.ssrEnabled = true;
        expect(bound.version).toBe("from-controller");
        expect(config.ssrEnabled).toBe(false);
        config.freeze();
        const frozenBound = config.bindController(controller);
        frozenBound.ssrEnabled = true;
        expect(frozenBound.ssrEnabled).toBe(true);
        expect(config.ssrEnabled).toBe(false);
      });
    });

    describe("with environment variables", () => {
      it("always prioritizes initialized variables", async () => {
        await withEnv(
          {
            INERTIA_SSR_ENABLED: "true",
            INERTIA_SSR_URL: "http://env-ssr-url:1234",
            INERTIA_DEEP_MERGE_SHARED_DATA: "true",
            INERTIA_XSRF_COOKIE_REFRESH: "lazy",
            INERTIA_SSR_TIMEOUT: "2.5",
          },
          () => {
            const config = Configuration.default();
            config.ssrEnabled = false;
            expect(config.ssrEnabled).toBe(false);
            expect(config.ssrUrl).toBe("http://env-ssr-url:1234");
            expect(config.deepMergeSharedData).toBe(true);
            expect(config.xsrfCookieRefresh).toBe(":lazy");
            return expect(config.ssrTimeout).toEqual(2.5);
          },
        );
      });

      it("respects environment variables when merging defaults", async () => {
        await withEnv({ INERTIA_SSR_ENABLED: "true" }, () => {
          const config = Configuration.default();
          config.deepMergeSharedData = true;
          const controllerConfig = new Configuration({ ssrUrl: "http://ssr-url:1234" });
          controllerConfig.withDefaults(config);
          expect(controllerConfig.ssrEnabled).toBe(true);
          expect(controllerConfig.ssrUrl).toBe("http://ssr-url:1234");
          return expect(controllerConfig.deepMergeSharedData).toBe(true);
        });
      });

      it("raises for invalid xsrf_cookie_refresh values when read", () => {
        const config = new Configuration({ xsrfCookieRefresh: "sometimes" });
        expect(() => {
          // eslint-disable-next-line @typescript-eslint/no-unused-expressions
          config.xsrfCookieRefresh;
        }).toThrow(/Invalid xsrf_cookie_refresh/);
      });

      it("raises for invalid INERTIA_XSRF_COOKIE_REFRESH env values when read", async () => {
        await withEnv({ INERTIA_XSRF_COOKIE_REFRESH: "garbage" }, () => {
          const config = Configuration.default();
          return expect(() => {
            // eslint-disable-next-line @typescript-eslint/no-unused-expressions
            config.xsrfCookieRefresh;
          }).toThrow(/Invalid xsrf_cookie_refresh/);
        });
      });
    });

    describe("#head_attribute", () => {
      it("defaults to :inertia", () => {
        expect(Configuration.default().headAttribute).toBe("inertia");
      });

      it('returns :"data-inertia" when use_data_inertia_head_attribute is enabled', () => {
        const config = Configuration.default();
        config.useDataInertiaHeadAttribute = true;
        expect(config.headAttribute).toBe("data-inertia");
      });

      it('returns :"data-inertia" when server_head is enabled, regardless of use_data_inertia_head_attribute', () => {
        const config = Configuration.default();
        config.serverHead = true;
        config.useDataInertiaHeadAttribute = false;
        expect(config.headAttribute).toBe("data-inertia");
      });
    });

    describe("#meta_prop", () => {
      it("is :_inertia_meta when server_head is disabled", () => {
        expect(Configuration.default().metaProp).toBe("_inertia_meta");
      });

      it("is :head when server_head is true", () => {
        const config = Configuration.default();
        config.serverHead = true;
        expect(config.metaProp).toBe("head");
      });

      it("is the configured name when server_head is a string", () => {
        const config = Configuration.default();
        config.serverHead = "custom_meta";
        expect(config.metaProp).toBe("custom_meta");
      });
    });
  });

  describe("inertia_config", () => {
    it("overrides the global values and ENV", async () => {
      const t = integrationSession();

      await withEnv({ INERTIA_SSR_URL: "http://env-ssr-url:1234" }, async () => {
        await t.get(t.configurationPath());
        return expect(parsedBody(t)).toInclude({
          deepMergeSharedData: true,
          defaultRender: false,
          layout: "test",
          ssrEnabled: true,
          ssrUrl: "http://localhost:7777",
          version: "2.0",
          encryptHistory: false,
        });
      });
    });
  });

  describe(".version", () => {
    describe("base case", () => {
      it("is expected to be_nil", async () => {
        const t = integrationSession();
        await t.get(t.emptyTestPath(), { headers: { "X-Inertia": true } });
        expect(JSON.parse(t.response.body).version).toBeNull();
      });
    });

    describe("version is a string", () => {
      it("is expected to eq '1.0'", async () => {
        const t = integrationSession();
        InertiaRails.configure((c) => (c.version = "1.0"));
        await t.get(t.emptyTestPath(), {
          headers: { "X-Inertia": true, HTTP_X_INERTIA_VERSION: "1.0" },
        });
        expect(JSON.parse(t.response.body).version).toBe("1.0");
      });
    });

    describe("version is a callable", () => {
      it("is expected to eq '1.0'", async () => {
        const t = integrationSession();
        InertiaRails.configure((c) => (c.version = () => "1.0"));
        await t.get(t.emptyTestPath(), {
          headers: { "X-Inertia": true, "X-Inertia-Version": "1.0" },
        });
        expect(JSON.parse(t.response.body).version).toBe("1.0");
      });
    });

    describe("string vs float mismatches", () => {
      it("is expected to eq 1.0", async () => {
        const t = integrationSession();
        InertiaRails.configure((c) => (c.version = 1.0));
        await t.get(t.emptyTestPath(), {
          headers: { "X-Inertia": true, "X-Inertia-Version": "1.0" },
        });
        expect(JSON.parse(t.response.body).version).toEqual(1.0);
      });
    });

    describe("with a new version", () => {
      describe("request in same thread", () => {
        it("is expected to eq '1.0'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.version = "1.0"));
          await t.get(t.emptyTestPath(), {
            headers: { "X-Inertia": true, "X-Inertia-Version": "1.0" },
          });
          expect(JSON.parse(t.response.body).version).toBe("1.0");
        });
      });

      describe("request in other thread", () => {
        it("is expected to eq '1.0'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.version = "1.0"));
          await new Thread(() =>
            t.get(t.emptyTestPath(), {
              headers: { "X-Inertia": true, "X-Inertia-Version": "1.0" },
            }),
          ).join();
          expect(JSON.parse(t.response.body).version).toBe("1.0");
        });
      });
    });
  });

  describe(".layout", () => {
    describe("base case", () => {
      it("is expected to render_template 'inertia'", async () => {
        const t = integrationSession();
        await t.get(t.emptyTestPath());
        t.assertTemplate("inertia");
      });

      it("is expected to render_template 'application'", async () => {
        const t = integrationSession();
        await t.get(t.emptyTestPath());
        t.assertTemplate("application");
      });
    });

    describe("with a new layout", () => {
      describe("request in same thread", () => {
        it("is expected to render_template 'inertia'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await t.get(t.emptyTestPath());
          t.assertTemplate("inertia");
        });

        it("is expected to render_template 'testing'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await t.get(t.emptyTestPath());
          t.assertTemplate("testing");
        });

        it("is expected not to render_template 'application'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await t.get(t.emptyTestPath());
          t.refuteTemplate("application");
        });
      });

      describe("request in other thread", () => {
        it("is expected to render_template 'inertia'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await new Thread(() => t.get(t.emptyTestPath())).join();
          t.assertTemplate("inertia");
        });

        it("is expected to render_template 'testing'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await new Thread(() => t.get(t.emptyTestPath())).join();
          t.assertTemplate("testing");
        });

        it("is expected not to render_template 'application'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await new Thread(() => t.get(t.emptyTestPath())).join();
          t.refuteTemplate("application");
        });
      });

      describe("with an inline layout option", () => {
        it("is expected to render_template 'inertia'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await t.get(t.withInlineLayoutPath());
          t.assertTemplate("inertia");
        });

        it("is expected to render_template 'testing'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await t.get(t.withInlineLayoutPath());
          t.assertTemplate("testing");
        });

        it("is expected not to render_template 'application'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await t.get(t.withInlineLayoutPath());
          t.refuteTemplate("application");
        });
      });

      describe("with layout: false", () => {
        it("is expected to render_template 'inertia'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await t.get(t.withoutLayoutPath());
          t.assertTemplate("inertia");
        });

        it("is expected not to render_template 'testing'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await t.get(t.withoutLayoutPath());
          t.refuteTemplate("testing");
        });

        it("is expected not to render_template 'application'", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          await t.get(t.withoutLayoutPath());
          t.refuteTemplate("application");
        });
      });

      describe("opting out of a different layout for Inertia", () => {
        it("uses default layout for controller", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          InertiaRails.configure((c) => (c.layout = true));
          await t.get(t.emptyTestPath());
          t.assertTemplate("inertia");
          t.assertTemplate("application");
          t.refuteTemplate("testing");
        });

        it("applies conditional layouts as needed", async () => {
          const t = integrationSession();
          InertiaRails.configure((c) => (c.layout = "testing"));
          InertiaRails.configure((c) => (c.layout = true));
          await t.get(t.withDifferentLayoutPath());
          t.assertTemplate("inertia");
          t.assertTemplate("conditional");
          t.refuteTemplate("application");
          t.refuteTemplate("testing");
        });
      });
    });
  });
});
