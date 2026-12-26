import { describe, expect, it, vi } from "vitest";
import { DoublePrecognitionError } from "../../lib/index.js";
import { integrationSession } from "../test-helper.js";
import { withInertiaConfig, varyHeaderWithoutTrailsAdditions } from "../support/helper-module.js";
import { stubConst } from "../support/stub-const.js";

function stubActiveRecordBase() {
  const Base = class {
    static whilePreventingWrites = vi.fn((block: () => unknown) => block());
  };
  stubConst("ActiveRecord", { Base, Railties: {} });
  return Base;
}

describe("Precognition", () => {
  const precognitionHeaders = { Precognition: "true" };

  function validateOnlyHeaders(...fields: string[]) {
    return { ...precognitionHeaders, "Precognition-Validate-Only": fields.join(", ") };
  }

  describe("precognition_request?", () => {
    it("returns true when Precognition header is present", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionBasicPath(), {
        params: validUserParams,
        headers: precognitionHeaders,
      });
      expect(t.response.status).toBe(204);
    });

    it("returns false when Precognition header is absent", async () => {
      const t = integrationSession();

      await t.post(t.precognitionWithoutPath());
      expect(t.response.status).toBe(200);
      expect(JSON.parse(t.response.body)).toEqual({ message: "hello" });
    });
  });

  describe("precognition!", () => {
    describe("when validation passes", () => {
      it("returns 204 No Content", async () => {
        const t = integrationSession();
        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: validUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.status).toBe(204);
      });

      it("sets Precognition header in response", async () => {
        const t = integrationSession();
        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: validUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.headers.get("Precognition")).toBe("true");
      });

      it("sets Precognition-Success header in response", async () => {
        const t = integrationSession();
        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: validUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.headers.get("Precognition-Success")).toBe("true");
      });

      it("adds Precognition to the Vary header", async () => {
        const t = integrationSession();
        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: validUserParams,
          headers: precognitionHeaders,
        });
        expect(varyHeaderWithoutTrailsAdditions(t)).toBe("Precognition");
      });

      it("returns empty body", async () => {
        const t = integrationSession();
        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: validUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.body).toBeEmpty();
      });
    });

    describe("when validation fails", () => {
      it("returns 422 Unprocessable Content", async () => {
        const t = integrationSession();
        const blankUserParams = { user: { name: "", email: "" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: blankUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.status).toBe(422);
      });

      it("sets Precognition header in response", async () => {
        const t = integrationSession();
        const blankUserParams = { user: { name: "", email: "" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: blankUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.headers.get("Precognition")).toBe("true");
      });

      it("does not set Precognition-Success header", async () => {
        const t = integrationSession();
        const blankUserParams = { user: { name: "", email: "" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: blankUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.headers.get("Precognition-Success")).toBeNil();
      });

      it("returns errors as JSON", async () => {
        const t = integrationSession();
        const blankUserParams = { user: { name: "", email: "" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: blankUserParams,
          headers: precognitionHeaders,
        });
        const body = JSON.parse(t.response.body);
        expect(body.errors).toInclude("name", "email");
        expect(body.errors.name).toContain("can't be blank");
        expect(body.errors.email).toContain("can't be blank");
      });
    });

    it("returns format validation errors", async () => {
      const t = integrationSession();

      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionBasicPath(), {
        params: { user: { name: "Jane Doe", email: "not-an-email" } },
        headers: precognitionHeaders,
      });
      const body = JSON.parse(t.response.body);
      expect(body.errors).toInclude("email");
      expect(body.errors.email).toContain("is invalid");
    });

    describe("with Precognition-Validate-Only header", () => {
      it("returns only specified field errors", async () => {
        const t = integrationSession();

        const blankUserParams = { user: { name: "", email: "" } };
        await t.post(t.precognitionBasicPath(), {
          params: blankUserParams,
          headers: validateOnlyHeaders("name"),
        });
        const body = JSON.parse(t.response.body);
        expect(Object.keys(body.errors)).toEqual(["name"]);
      });

      it("returns multiple specified field errors", async () => {
        const t = integrationSession();

        await t.post(t.precognitionBasicPath(), {
          params: { user: { name: "", email: "not-an-email" } },
          headers: validateOnlyHeaders("name", "email"),
        });
        const body = JSON.parse(t.response.body);
        expect(Object.keys(body.errors)).toContainExactly("name", "email");
      });

      it("returns 204 when specified fields are valid even if others are not", async () => {
        const t = integrationSession();

        await t.post(t.precognitionBasicPath(), {
          params: { user: { name: "Jane Doe", email: "" } },
          headers: validateOnlyHeaders("name"),
        });
        expect(t.response.status).toBe(204);
      });
    });

    describe("when not a precognition request", () => {
      it("does not intercept the request", async () => {
        const t = integrationSession();

        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        await t.post(t.precognitionBasicPath(), { params: validUserParams });
        expect(t.response.status).toBe(200);
        expect(JSON.parse(t.response.body)).toEqual({ success: true });
      });

      it("allows action to handle invalid data", async () => {
        const t = integrationSession();

        const blankUserParams = { user: { name: "", email: "" } };
        await t.post(t.precognitionBasicPath(), { params: blankUserParams });
        expect(t.response.status).toBe(200);
      });

      it("appends Precognition to the Vary header", async () => {
        const t = integrationSession();

        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        await t.post(t.precognitionBasicPath(), {
          params: validUserParams,
          headers: { Accept: "application/json" },
        });
        expect(t.response.headers.get("Vary")).toSatisfy(
          (vary: string) => vary.startsWith("Accept, ") && vary.endsWith(", Precognition"),
        );
      });
    });

    describe("when the action does not call precognition", () => {
      it("does not add Precognition to the Vary header", async () => {
        const t = integrationSession();

        await t.post(t.precognitionWithoutPath());
        expect(String(t.response.headers.get("Vary"))).not.toContain("Precognition");
      });
    });

    describe("with before_action pattern", () => {
      it("works with validator built in before_action", async () => {
        const t = integrationSession();

        const blankUserParams = { user: { name: "", email: "" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionWithBeforeActionPath(), {
          params: blankUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.status).toBe(422);
        const body = JSON.parse(t.response.body);
        expect(body.errors).toInclude("name", "email");
      });

      it("returns 204 when valid", async () => {
        const t = integrationSession();

        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionWithBeforeActionPath(), {
          params: validUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.status).toBe(204);
      });
    });
  });

  describe("precognition (non-bang)", () => {
    describe("when validation passes", () => {
      it("returns 204 No Content with success headers", async () => {
        const t = integrationSession();

        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionNonBangPath(), {
          params: validUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.status).toBe(204);
        expect(t.response.headers.get("Precognition")).toBe("true");
        expect(t.response.headers.get("Precognition-Success")).toBe("true");
      });
    });

    describe("when validation fails", () => {
      it("returns 422 with errors", async () => {
        const t = integrationSession();

        const blankUserParams = { user: { name: "", email: "" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionNonBangPath(), {
          params: blankUserParams,
          headers: precognitionHeaders,
        });
        expect(t.response.status).toBe(422);
        expect(t.response.headers.get("Precognition")).toBe("true");
        const body = JSON.parse(t.response.body);
        expect(body.errors).toInclude("name", "email");
      });
    });

    describe("when not a precognition request", () => {
      it("does not intercept the request", async () => {
        const t = integrationSession();

        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        await t.post(t.precognitionNonBangPath(), { params: validUserParams });
        expect(t.response.status).toBe(200);
        expect(JSON.parse(t.response.body)).toEqual({ success: true });
      });
    });
  });

  describe("InertiaRails.precognition! (module-level)", () => {
    it("returns 422 with errors when invalid", async () => {
      const t = integrationSession();

      const blankUserParams = { user: { name: "", email: "" } };
      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionWithModuleLevelPath(), {
        params: blankUserParams,
        headers: precognitionHeaders,
      });
      expect(t.response.status).toBe(422);
      expect(t.response.headers.get("Precognition")).toBe("true");
      const body = JSON.parse(t.response.body);
      expect(body.errors).toInclude("name", "email");
    });

    it("returns 204 when valid", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionWithModuleLevelPath(), {
        params: validUserParams,
        headers: precognitionHeaders,
      });
      expect(t.response.status).toBe(204);
      expect(t.response.headers.get("Precognition-Success")).toBe("true");
    });

    it("does not intercept normal requests", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      await t.post(t.precognitionWithModuleLevelPath(), { params: validUserParams });
      expect(t.response.status).toBe(200);
      expect(JSON.parse(t.response.body)).toEqual({ success: true });
    });
  });

  describe("custom validators", () => {
    it("works with validators that return a hash", async () => {
      const t = integrationSession();

      const blankUserParams = { user: { name: "", email: "" } };
      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionWithCustomValidatorPath(), {
        params: blankUserParams,
        headers: precognitionHeaders,
      });
      expect(t.response.status).toBe(422);
      const body = JSON.parse(t.response.body);
      expect(body.errors.name).toContain("is required");
    });

    it("returns 204 when custom validator passes", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionWithCustomValidatorPath(), {
        params: validUserParams,
        headers: precognitionHeaders,
      });
      expect(t.response.status).toBe(204);
    });
  });

  describe("string-keyed error hashes", () => {
    it("returns errors when hash has string keys", async () => {
      const t = integrationSession();

      const blankUserParams = { user: { name: "", email: "" } };
      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionWithStringKeyedErrorsPath(), {
        params: blankUserParams,
        headers: precognitionHeaders,
      });
      expect(t.response.status).toBe(422);
      const body = JSON.parse(t.response.body);
      expect(body.errors.name).toContain("is required");
    });

    describe("with Precognition-Validate-Only header", () => {
      it("filters correctly with string-keyed errors", async () => {
        const t = integrationSession();

        const blankUserParams = { user: { name: "", email: "" } };
        await t.post(t.precognitionWithStringKeyedErrorsPath(), {
          params: blankUserParams,
          headers: validateOnlyHeaders("name"),
        });
        const body = JSON.parse(t.response.body);
        expect(Object.keys(body.errors)).toEqual(["name"]);
      });

      it("returns 204 when filtered string-keyed fields are valid", async () => {
        const t = integrationSession();

        await t.post(t.precognitionWithStringKeyedErrorsPath(), {
          params: { user: { name: "Jane Doe", email: "" } },
          headers: validateOnlyHeaders("name"),
        });
        expect(t.response.status).toBe(204);
      });
    });
  });

  describe("double precognition call", () => {
    it("raises DoublePrecognitionError for double precognition! calls", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      await expect(async () => {
        await t.post(t.precognitionDoubleBangPath(), { params: validUserParams });
      }).rejects.toThrow(DoublePrecognitionError);
    });

    it("raises DoublePrecognitionError for double precognition calls", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      await expect(async () => {
        await t.post(t.precognitionDoubleNonBangPath(), { params: validUserParams });
      }).rejects.toThrow(DoublePrecognitionError);
    });

    it("raises DoublePrecognitionError for double InertiaRails.precognition! calls", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      await expect(async () => {
        await t.post(t.precognitionDoubleModuleLevelPath(), { params: validUserParams });
      }).rejects.toThrow(DoublePrecognitionError);
    });

    it("raises DoublePrecognitionError when mixing precognition then precognition!", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      await expect(async () => {
        await t.post(t.precognitionMixedNonBangThenBangPath(), { params: validUserParams });
      }).rejects.toThrow(DoublePrecognitionError);
    });

    it("raises DoublePrecognitionError when mixing precognition! then InertiaRails.precognition!", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      await expect(async () => {
        await t.post(t.precognitionMixedBangThenModuleLevelPath(), { params: validUserParams });
      }).rejects.toThrow(DoublePrecognitionError);
    });
  });

  describe("with an app-level rescue_from StandardError", () => {
    it("returns 422 with errors when validation fails", async () => {
      const t = integrationSession();

      const blankUserParams = { user: { name: "", email: "" } };
      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionWithRescueFromPath(), {
        params: blankUserParams,
        headers: precognitionHeaders,
      });
      expect(t.response.status).toBe(422);
      expect(Object.keys(JSON.parse(t.response.body).errors)).toContainExactly("name", "email");
    });
  });

  describe("precognition_prevent_writes", () => {
    withInertiaConfig({ precognitionPreventWrites: true });
    it("wraps precognition requests with while_preventing_writes", async () => {
      const t = integrationSession();
      const Base = stubActiveRecordBase();
      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionBasicPath(), {
        params: validUserParams,
        headers: precognitionHeaders,
      });
      expect(t.response.status).toBe(204);
      expect(Base.whilePreventingWrites).toHaveBeenCalled();
    });

    it("does not wrap normal requests", async () => {
      const t = integrationSession();
      const Base = stubActiveRecordBase();
      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      await t.post(t.precognitionBasicPath(), { params: validUserParams });
      expect(Base.whilePreventingWrites).not.toHaveBeenCalled();
    });

    describe("when config is disabled", () => {
      withInertiaConfig({ precognitionPreventWrites: false });
      it("does not wrap precognition requests", async () => {
        const t = integrationSession();
        const Base = stubActiveRecordBase();
        const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
        const precognitionHeaders = { Precognition: "true" };
        await t.post(t.precognitionBasicPath(), {
          params: validUserParams,
          headers: precognitionHeaders,
        });
        expect(Base.whilePreventingWrites).not.toHaveBeenCalled();
      });
    });
  });

  describe("request helpers", () => {
    it("inertia_precognitive? returns true for precognition requests", async () => {
      const t = integrationSession();

      const validUserParams = { user: { name: "Jane Doe", email: "jane@example.com" } };
      const precognitionHeaders = { Precognition: "true" };
      await t.post(t.precognitionBasicPath(), {
        params: validUserParams,
        headers: precognitionHeaders,
      });
      expect(t.response.status).toBe(204);
    });

    it("inertia_precognitive? returns false for normal requests", async () => {
      const t = integrationSession();

      await t.post(t.precognitionWithoutPath());
      expect(t.response.status).toBe(200);
    });
  });
});
