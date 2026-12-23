import "../test-helper.js";
import { describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { MissingTemplate } from "@blazetrails/actionview";
import { TopLevel } from "@blazetrails/activesupport";
import { Responder } from "../../lib/index.js";

type Call = [string, ...unknown[]];

function controller(verb: string, format: string, missingTemplate = false) {
  const calls: Call[] = [];
  return {
    calls,
    formats: [format],
    request: {
      requestMethodSymbol: verb,
      isGet: () => verb === "get",
      isPost: () => verb === "post",
      isPatch: () => verb === "patch",
      isPut: () => verb === "put",
      isDelete: () => verb === "delete",
    },
    head(...args: unknown[]) {
      calls.push(["head", ...args]);
    },
    render(...args: unknown[]) {
      const options = (args[0] ?? {}) as Record<string, unknown>;
      if (missingTemplate && !("action" in options)) {
        throw new MissingTemplate([], "show", [], false, {});
      }
      calls.push(["render", ...args]);
    },
    redirectTo(...args: unknown[]) {
      calls.push(["redirectTo", ...args]);
    },
  };
}

const valid = { errors: [] };
const invalid = { errors: ["name is blank"] };

describe("ActionController::Responder", () => {
  it("is seated on ActionController with the gem's default statuses", () => {
    expect((TopLevel.ActionController as unknown as { Responder: unknown }).Responder).toBe(
      Responder,
    );
    expect(Responder.errorStatus).toBe(":ok");
    expect(Responder.redirectStatus).toBe(":found");
    expect(Responder.DEFAULT_ACTIONS_FOR_VERBS).toEqual({
      post: "new",
      patch: "edit",
      put: "edit",
    });
  });

  it("renders the default template for a navigational GET and re-raises when it is missing", async () => {
    const found = controller("get", "html");
    await Responder.call(found, [valid]);
    expect(found.calls).toEqual([["render", {}]]);

    await expect(Responder.call(controller("get", "html", true), [valid])).rejects.toBeInstanceOf(
      MissingTemplate,
    );
  });

  it("redirects a navigational POST without errors, and renders the default action with them", async () => {
    const created = controller("post", "html", true);
    await Responder.call(created, [valid], { allowOtherHost: true });
    expect(created.calls).toEqual([
      ["redirectTo", [valid], { status: ":found", allowOtherHost: true }],
    ]);

    const located = controller("post", "html", true);
    await Responder.call(located, [valid], { location: () => "/there" });
    expect(located.calls).toEqual([["redirectTo", "/there", { status: ":found" }]]);

    const failed = controller("post", "html", true);
    await Responder.call(failed, [invalid], { location: () => "/never" });
    expect(failed.calls).toEqual([["render", { action: "new", status: ":ok" }]]);

    const falseAction = controller("post", "html", true);
    await Responder.call(falseAction, [invalid], { action: false });
    expect(falseAction.calls).toEqual([["render", { action: "new", status: ":ok" }]]);
  });

  it("answers an API format through the renderer", async () => {
    const shown = controller("get", "json");
    await Responder.call(shown, [valid]);
    expect(shown.calls).toEqual([["render", { json: valid }]]);

    const created = controller("post", "json");
    await Responder.call(created, ["scope", valid]);
    expect(created.calls).toEqual([
      ["render", { status: ":created", location: ["scope", valid], json: valid }],
    ]);

    const updated = controller("put", "json");
    await Responder.call(updated, [valid]);
    expect(updated.calls).toEqual([["head", ":no_content"]]);

    const failed = controller("post", "json");
    await Responder.call(failed, [invalid]);
    expect(failed.calls).toEqual([
      ["render", { json: { errors: invalid.errors }, status: ":unprocessable_entity" }],
    ]);
  });

  it("sends a yaml or json request to to_format, as the gem undefines to_yaml and to_json", async () => {
    for (const format of ["yaml", "json"]) {
      const shown = controller("get", format);
      ActionController.Renderers.RENDERERS.add(format);
      try {
        await Responder.call(shown, [valid]);
      } finally {
        if (format === "yaml") ActionController.Renderers.RENDERERS.delete(format);
      }
      expect(shown.calls).toEqual([["render", { [format]: valid }]]);
    }
  });

  it("raises MissingRenderer for a format with no renderer, and uses a default response block", async () => {
    await expect(Responder.call(controller("get", "papaya"), [valid])).rejects.toBeInstanceOf(
      ActionController.MissingRenderer,
    );

    const overridden = controller("get", "papaya");
    const seen: unknown[] = [];
    await Responder.call(overridden, [valid], {
      defaultResponse: (options: unknown) => seen.push(options),
    });
    expect(seen).toEqual([{}]);
    expect(overridden.calls).toEqual([]);
  });
});
