import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionController, ActionDispatch, MimeType, type RouteSet } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionpack/testing";
import { MissingTemplate } from "@blazetrails/actionview";
import { ActiveSupportJSON, toXml } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { block } from "@blazetrails/ruby-compat/hash";
import { rbInspect, rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ApplicationController, Address, Routes } from "../test-helper.js";
import { Customer, Quiz } from "../support/models.js";
import { Responder } from "../../lib/action-controller/responder.js";

type Format = Record<string, (block?: () => unknown) => void>;
type Options = Record<string, unknown>;

const stubbed: [object, string, PropertyDescriptor | undefined][] = [];

function anyInstanceStubs(klass: { prototype: object }, name: string, value: unknown): void {
  stubbed.push([klass.prototype, name, Object.getOwnPropertyDescriptor(klass.prototype, name)]);
  Object.defineProperty(klass.prototype, name, {
    get: () => value,
    configurable: true,
  });
}

function anyInstanceStubsMethod(klass: { prototype: object }, name: string, value: unknown): void {
  anyInstanceStubs(klass, name, () => value);
}

afterEach(() => {
  for (const [proto, name, descriptor] of stubbed.splice(0).reverse()) {
    if (descriptor) Object.defineProperty(proto, name, descriptor);
    else delete (proto as Options)[name];
  }
});

class RespondWithController extends ApplicationController {
  static CustomerWithJson = class extends Customer {
    override toJSON(...args: unknown[]): string {
      return super.toJSON(...args);
    }
  };

  static {
    this.respondTo("html", "json", "touch");
    this.respondTo("xml", { except: "usingResourceWithBlock" });
    this.respondTo("js", {
      only: [
        "usingResourceWithBlock",
        "usingResource",
        "usingHashResource",
        "usingResourceWithStatus",
      ],
    });
  }

  async usingResource() {
    await this.respondWith(this.resource());
  }

  async usingHashResource() {
    await this.respondWith({ result: this.resource() });
  }

  async usingResourceWithStatus() {
    await this.respondWith(this.resource(), {
      status: 418,
      template: "respond-with/using-resource",
    });
  }

  async usingResourceWithBlock() {
    await this.respondWith(
      this.resource(),
      block((format: Format) => {
        format.csv(() => this.render({ body: "CSV", contentType: "text/csv" }));
      }),
    );
  }

  async usingResourceWithOverwriteBlock() {
    await this.respondWith(
      this.resource(),
      block((format: Format) => {
        format.html(() => this.render({ html: "HTML" }));
      }),
    );
  }

  async usingResourceWithCollection() {
    await this.respondWith([this.resource(), new Customer("jamis", 9)]);
  }

  async usingResourceWithParent() {
    await this.respondWith(new Quiz.Store("developer?", 11), new Customer("david", 13));
  }

  async usingResourceWithStatusAndLocation() {
    await this.respondWith(this.resource(), { location: "http://test.host/", status: ":created" });
  }

  async usingResourceWithJson() {
    await this.respondWith(
      new RespondWithController.CustomerWithJson("david", this.request.isDelete() ? null : 13),
    );
  }

  async usingInvalidResourceWithTemplate() {
    await this.respondWith(this.resource());
  }

  async usingOptionsWithTemplate() {
    (this as Options).customer = this.resource();
    await this.respondWith((this as Options).customer, {
      status: 123,
      location: "http://test.host/",
    });
  }

  async usingResourceWithAllowOtherHost() {
    await this.respondWith(this.resource(), {
      location: "http://example.com/",
      allowOtherHost: true,
    });
  }

  async usingResourceWithResponder() {
    const responder = (c: ActionController.Base, r: Customer[]) =>
      c.render({ body: `Resource name is ${r[0].name}` });
    await this.respondWith(this.resource(), { responder });
  }

  async usingResourceWithAction() {
    await this.respondWith(
      this.resource(),
      { action: "foo" },
      block((format: Format) => {
        format.html(() => {
          throw new MissingTemplate([], "bar", ["foo"], {} as boolean, false);
        });
      }),
    );
  }

  async usingResourceWithRenderingOptions() {
    const renderingOptions = { template: "addresses/edit", status: ":unprocessable_entity" };
    await this.respondWith(
      this.resource(),
      { render: renderingOptions },
      block((format: Format) => {
        format.html(() => {
          throw new MissingTemplate([], "bar", ["foo"], {} as boolean, false);
        });
      }),
    );
  }

  async usingResponderWithRespond() {
    const responder = class extends Responder {
      override respond() {
        return this.controller.render({ body: `respond ${this.format}` });
      }
    };
    await this.respondWith(this.resource(), { responder });
  }

  async respondWithAdditionalParams() {
    (this as Options).params_ = RespondWithController.params();
    await this.respondWith({ result: this.resource() }, (this as Options).params_);
  }

  protected static params(): Options {
    return {
      foo: "bar",
    };
  }

  protected resource(): Customer {
    return new Customer("david", this.request.isDelete() ? null : 13);
  }
}

class InheritedRespondWithController extends RespondWithController {
  static {
    this.clearRespondTo();
    this.respondTo("xml", "json");
  }

  async index() {
    await this.respondWith(
      this.resource(),
      block((format: Format) => {
        format.json(() => this.render({ body: "JSON" }));
      }),
    );
  }
}

class CsvRespondWithController extends ApplicationController {
  static RespondWithCsv = class {
    toCsv() {
      return "c,s,v";
    }
  };

  static {
    this.respondTo("csv");
  }

  async index() {
    await this.respondWith(new CsvRespondWithController.RespondWithCsv());
  }
}

class EmptyRespondWithController extends ApplicationController {
  static {
    this.clearRespondTo();
  }

  async index() {
    await this.respondWith(new Customer("david", 13));
  }
}

class RespondWithControllerTest extends TestCase {
  static {
    this.tests(RespondWithController);
  }
}

describe("RespondWithControllerTest", () => {
  let tc: RespondWithControllerTest;

  beforeEach(async ({ task }) => {
    tc = new RespondWithControllerTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
    tc.request.host = "www.example.com";
    MimeType.registerAlias("text/html", ":iphone");
    MimeType.registerAlias("text/html", ":touch");
    MimeType.register("text/x-mobile", ":mobile");
  });

  afterEach(() => {
    MimeType.unregister(":iphone");
    MimeType.unregister(":touch");
    MimeType.unregister(":mobile");
  });

  const withTestRouteSet = async (block: () => Promise<void>) => {
    await tc.withRouting(async (set: RouteSet) => {
      set.draw(function () {
        this.resources("customers");
        this.resources("quiz_stores", () => {
          this.resources("customers");
        });
        ActionDispatch.deprecator().silence(() => {
          this.get(":controller/:action");
        });
      });
      await block();
    });
  };

  const withErrorStatus = async (status: unknown, block: () => Promise<void>) => {
    const oldStatus = Responder.errorStatus;
    Responder.errorStatus = status as string;
    try {
      await block();
    } finally {
      Responder.errorStatus = oldStatus;
    }
  };

  const withRedirectStatus = async (status: unknown, block: () => Promise<void>) => {
    const oldStatus = Responder.redirectStatus;
    Responder.redirectStatus = status as string;
    try {
      await block();
    } finally {
      Responder.redirectStatus = oldStatus;
    }
  };

  it("respond with shouldnt modify original hash", async () => {
    await tc.get("respondWithAdditionalParams");
    expect(rbObjIvarGet(tc.controller, "@params_")).toEqual(
      (RespondWithController as unknown as { params(): Options }).params(),
    );
  });

  it("using resource", async () => {
    tc.request.accept = "application/xml";
    await tc.get("usingResource");
    expect(tc.response.mediaType).toEqual("application/xml");
    expect(tc.response.body).toEqual("<name>david</name>");

    tc.request.accept = "application/json";
    await tc.get("usingResource");
    expect(tc.response.mediaType).toEqual("application/json");
    expect(tc.response.body).toEqual('{"name":"david","id":13}');
  });

  it("using resource with js simply tries to render the template", async () => {
    tc.request.accept = "text/javascript";
    await tc.get("usingResource");
    expect(tc.response.mediaType).toEqual("text/javascript");
    expect(tc.response.body).toEqual('alert("Hi");');
    expect(tc.response.status).toEqual(200);
  });

  it("using resource for post with js renders the template on failure", async () => {
    tc.request.accept = "text/javascript";
    const errors = { name: "invalid" };
    anyInstanceStubs(Customer, "errors", errors);
    await tc.post("usingResource");
    expect(tc.response.mediaType).toEqual("text/javascript");
    expect(tc.response.body).toEqual('alert("Hi");');
    expect(tc.response.status).toEqual(200);
  });

  it("using resource for post with js renders the template and yields configured error status on failure", async () => {
    tc.request.accept = "text/javascript";
    const errors = { name: "invalid" };
    anyInstanceStubs(Customer, "errors", errors);
    await withErrorStatus(":unprocessable_entity", async () => {
      await tc.post("usingResource");
    });
    expect(tc.response.mediaType).toEqual("text/javascript");
    expect(tc.response.body).toEqual('alert("Hi");');
    expect(tc.response.status).toEqual(422);
  });

  it("using resource for post with js renders the template and yields given status on failure", async () => {
    tc.request.accept = "text/javascript";
    const errors = { name: "invalid" };
    anyInstanceStubs(Customer, "errors", errors);
    await tc.post("usingResourceWithStatus");
    expect(tc.response.mediaType).toEqual("text/javascript");
    expect(tc.response.body).toEqual('alert("Hi");');
    expect(tc.response.status).toEqual(418);
  });

  it("using hash resource with js raises an error if template cant be found", async () => {
    tc.request.accept = "text/javascript";
    await expect(tc.get("usingHashResource")).rejects.toThrow(MissingTemplate);
  });

  it("using hash resource", async () => {
    tc.request.accept = "application/xml";
    await tc.get("usingHashResource");
    expect(tc.response.mediaType).toEqual("application/xml");
    expect(tc.response.body).toEqual(
      '<?xml version="1.0" encoding="UTF-8"?>\n<hash>\n  <name>david</name>\n</hash>\n',
    );

    tc.request.accept = "application/json";
    await tc.get("usingHashResource");
    expect(tc.response.mediaType).toEqual("application/json");
    expect(tc.response.body).toContain("result");
    expect(tc.response.body).toContain('"name":"david"');
    expect(tc.response.body).toContain('"id":13');
  });

  it("using hash resource with post", async () => {
    tc.request.accept = "application/json";
    await expect(tc.post("usingHashResource")).rejects.toThrow(ArgumentError);
  });

  it("using resource with block", async () => {
    tc.request.accept = "*/*";
    await tc.get("usingResourceWithBlock");
    expect(tc.response.mediaType).toEqual("text/html");
    expect(tc.response.body).toEqual("Hello world!");

    tc.request.accept = "text/csv";
    await tc.get("usingResourceWithBlock");
    expect(tc.response.mediaType).toEqual("text/csv");
    expect(tc.response.body).toEqual("CSV");

    tc.request.accept = "application/xml";
    await tc.get("usingResource");
    expect(tc.response.mediaType).toEqual("application/xml");
    expect(tc.response.body).toEqual("<name>david</name>");
  });

  it("using resource with overwrite block", async () => {
    await tc.get("usingResourceWithOverwriteBlock");
    expect(tc.response.mediaType).toEqual("text/html");
    expect(tc.response.body).toEqual("HTML");
  });

  it("not acceptable", async () => {
    tc.request.accept = "application/xml";
    await expect(tc.get("usingResourceWithBlock")).rejects.toThrow(ActionController.UnknownFormat);

    tc.request.accept = "text/javascript";
    await expect(tc.get("usingResourceWithOverwriteBlock")).rejects.toThrow(
      ActionController.UnknownFormat,
    );
  });

  it("using resource for post with html redirects on success", async () => {
    await withTestRouteSet(async () => {
      await tc.post("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(302);
      expect(tc.response.location).toEqual("http://www.example.com/customers/13");
      expect(tc.response.isRedirect).toBeTruthy();
    });
  });

  it("using resource for post with html rerender on failure", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      await tc.post("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(200);
      expect(tc.response.body).toEqual("New world!\n");
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for post with html rerender and yields configured error status on failure", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      await withErrorStatus(":unprocessable_entity", async () => {
        await tc.post("usingResource");
      });
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(422);
      expect(tc.response.body).toEqual("New world!\n");
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for post with xml yields created on success", async () => {
    await withTestRouteSet(async () => {
      tc.request.accept = "application/xml";
      await tc.post("usingResource");
      expect(tc.response.mediaType).toEqual("application/xml");
      expect(tc.response.status).toEqual(201);
      expect(tc.response.body).toEqual("<name>david</name>");
      expect(tc.response.location).toEqual("http://www.example.com/customers/13");
    });
  });

  it("using resource for post with xml yields unprocessable entity on failure", async () => {
    await withTestRouteSet(async () => {
      tc.request.accept = "application/xml";
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      await tc.post("usingResource");
      expect(tc.response.mediaType).toEqual("application/xml");
      expect(tc.response.status).toEqual(422);
      expect(tc.response.body).toEqual(toXml(errors));
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for post with json yields unprocessable entity on failure", async () => {
    await withTestRouteSet(async () => {
      tc.request.accept = "application/json";
      let errors: Options = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      await tc.post("usingResource");
      expect(tc.response.mediaType).toEqual("application/json");
      expect(tc.response.status).toEqual(422);
      errors = { errors: errors };
      expect(tc.response.body).toEqual(ActiveSupportJSON.encode(errors));
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for patch with html redirects on success", async () => {
    await withTestRouteSet(async () => {
      await tc.patch("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(302);
      expect(tc.response.location).toEqual("http://www.example.com/customers/13");
      expect(tc.response.isRedirect).toBeTruthy();
    });
  });

  it("using resource for patch with html rerender on failure", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      await tc.patch("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(200);
      expect(tc.response.body).toEqual("Edit world!\n");
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for patch with html rerender and yields configured error status on failure", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      await withErrorStatus(":unprocessable_entity", async () => {
        await tc.patch("usingResource");
      });
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(422);
      expect(tc.response.body).toEqual("Edit world!\n");
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for patch with html rerender on failure even on method override", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      tc.request.env["rack.methodoverride.original_method"] = "POST";
      await tc.patch("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(200);
      expect(tc.response.body).toEqual("Edit world!\n");
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for patch with html rerender and yields configured error status on failure even on method override", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      tc.request.env["rack.methodoverride.original_method"] = "POST";
      await withErrorStatus(":unprocessable_entity", async () => {
        await tc.patch("usingResource");
      });
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(422);
      expect(tc.response.body).toEqual("Edit world!\n");
      expect(tc.response.location).toBeNil();
    });
  });
  it("using resource for put with html redirects on success", async () => {
    await withTestRouteSet(async () => {
      await tc.put("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(302);
      expect(tc.response.location).toEqual("http://www.example.com/customers/13");
      expect(tc.response.isRedirect).toBeTruthy();
    });
  });

  it("using resource for put with html rerender on failure", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      await tc.put("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(200);
      expect(tc.response.body).toEqual("Edit world!\n");
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for put with html rerender and yields configured error status on failure", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      await withErrorStatus(":unprocessable_entity", async () => {
        await tc.put("usingResource");
      });
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(422);
      expect(tc.response.body).toEqual("Edit world!\n");
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for put with html rerender on failure even on method override", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      tc.request.env["rack.methodoverride.original_method"] = "POST";
      await tc.put("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(200);
      expect(tc.response.body).toEqual("Edit world!\n");
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for put with html rerender and yields configured error status on failure even on method override", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      tc.request.env["rack.methodoverride.original_method"] = "POST";
      await withErrorStatus(":unprocessable_entity", async () => {
        await tc.put("usingResource");
      });
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(422);
      expect(tc.response.body).toEqual("Edit world!\n");
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource for put with xml yields no content on success", async () => {
    tc.request.accept = "application/xml";
    await tc.put("usingResource");
    expect(tc.response.status).toEqual(204);
    expect(tc.response.body).toEqual("");
  });

  it("using resource for put with json yields no content on success", async () => {
    tc.request.accept = "application/json";
    await tc.put("usingResourceWithJson");
    expect(tc.response.status).toEqual(204);
    expect(tc.response.body).toEqual("");
  });

  it("using resource for put with xml yields unprocessable entity on failure", async () => {
    tc.request.accept = "application/xml";
    const errors = { name: "invalid" };
    anyInstanceStubs(Customer, "errors", errors);
    await tc.put("usingResource");
    expect(tc.response.mediaType).toEqual("application/xml");
    expect(tc.response.status).toEqual(422);
    expect(tc.response.body).toEqual(toXml(errors));
    expect(tc.response.location).toBeNil();
  });

  it("using resource for put with json yields unprocessable entity on failure", async () => {
    tc.request.accept = "application/json";
    let errors: Options = { name: "invalid" };
    anyInstanceStubs(Customer, "errors", errors);
    await tc.put("usingResource");
    expect(tc.response.mediaType).toEqual("application/json");
    expect(tc.response.status).toEqual(422);
    errors = { errors: errors };
    expect(tc.response.body).toEqual(ActiveSupportJSON.encode(errors));
    expect(tc.response.location).toBeNil();
  });

  it("using resource for delete with html redirects on success", async () => {
    await withTestRouteSet(async () => {
      anyInstanceStubsMethod(Customer, "isDestroyed", true);
      await tc.delete("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(302);
      expect(tc.response.location).toEqual("http://www.example.com/customers");
    });
  });

  it("using resource for delete with xml yields no content on success", async () => {
    anyInstanceStubsMethod(Customer, "isDestroyed", true);
    tc.request.accept = "application/xml";
    await tc.delete("usingResource");
    expect(tc.response.status).toEqual(204);
    expect(tc.response.body).toEqual("");
  });

  it("using resource for delete with json yields no content on success", async () => {
    anyInstanceStubsMethod(Customer, "isDestroyed", true);
    tc.request.accept = "application/json";
    await tc.delete("usingResourceWithJson");
    expect(tc.response.status).toEqual(204);
    expect(tc.response.body).toEqual("");
  });

  it("using resource for delete with html redirects on failure", async () => {
    await withTestRouteSet(async () => {
      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      anyInstanceStubsMethod(Customer, "isDestroyed", false);
      await tc.delete("usingResource");
      expect(tc.response.mediaType).toEqual("text/html");
      expect(tc.response.status).toEqual(302);
      expect(tc.response.location).toEqual("http://www.example.com/customers");
    });
  });

  it("using resource with parent for get", async () => {
    tc.request.accept = "application/xml";
    await tc.get("usingResourceWithParent");
    expect(tc.response.mediaType).toEqual("application/xml");
    expect(tc.response.status).toEqual(200);
    expect(tc.response.body).toEqual("<name>david</name>");
  });

  it("using resource with parent for post", async () => {
    await withTestRouteSet(async () => {
      tc.request.accept = "application/xml";

      await tc.post("usingResourceWithParent");
      expect(tc.response.mediaType).toEqual("application/xml");
      expect(tc.response.status).toEqual(201);
      expect(tc.response.body).toEqual("<name>david</name>");
      expect(tc.response.location).toEqual("http://www.example.com/quiz_stores/11/customers/13");

      const errors = { name: "invalid" };
      anyInstanceStubs(Customer, "errors", errors);
      await tc.post("usingResource");
      expect(tc.response.mediaType).toEqual("application/xml");
      expect(tc.response.status).toEqual(422);
      expect(tc.response.body).toEqual(toXml(errors));
      expect(tc.response.location).toBeNil();
    });
  });

  it("using resource with collection", async () => {
    tc.request.accept = "application/xml";
    await tc.get("usingResourceWithCollection");
    expect(tc.response.mediaType).toEqual("application/xml");
    expect(tc.response.status).toEqual(200);
    expect(tc.response.body).toMatch(/<name>david<\/name>/);
    expect(tc.response.body).toMatch(/<name>jamis<\/name>/);
  });

  it("using resource with action", async () => {
    Object.defineProperty(tc.controller, "render", {
      value: async function (this: ActionController.Base, params: Options = {}) {
        await this.setResponseBody(`${params.action} - ${rbInspect(this.formats)}`);
      },
    });

    const errors = { name: "invalid" };
    anyInstanceStubs(Customer, "errors", errors);

    await tc.post("usingResourceWithAction");
    expect(tc.controller.response.body).toEqual(`foo - ${rbInspect([":html"])}`);
  });

  it("using resource with rendering options", async () => {
    anyInstanceStubs(Customer, "errors", { name: "invalid" });

    await tc.post("usingResourceWithRenderingOptions");

    tc.assertResponse(":unprocessable_entity");
    expect(tc.controller.response.body).toEqual("edit.html.tse");
  });

  it("respond as responder entry point", async () => {
    tc.request.accept = "text/html";
    await tc.get("usingResponderWithRespond");
    expect(tc.response.body).toEqual("respond html");

    tc.request.accept = "application/xml";
    await tc.get("usingResponderWithRespond");
    expect(tc.response.body).toEqual("respond xml");
  });

  it("clear respond to", async () => {
    tc.controller = new InheritedRespondWithController();
    tc.request.accept = "text/html";
    await expect(tc.get("index")).rejects.toThrow(ActionController.UnknownFormat);
  });

  it("first in respond to has higher priority", async () => {
    tc.controller = new InheritedRespondWithController();
    tc.request.accept = "*/*";
    await tc.get("index");
    expect(tc.response.mediaType).toEqual("application/xml");
    expect(tc.response.body).toEqual("<name>david</name>");
  });

  it("block inside respond with is rendered", async () => {
    tc.controller = new InheritedRespondWithController();
    tc.request.accept = "application/json";
    await tc.get("index");
    expect(tc.response.body).toEqual("JSON");
  });

  it("no double render is raised", async () => {
    tc.request.accept = "text/html";
    await expect(tc.get("usingResource")).rejects.toThrow(MissingTemplate);
  });

  it("using resource with status and location", async () => {
    tc.request.accept = "text/html";
    await tc.post("usingResourceWithStatusAndLocation");
    expect(tc.response.isRedirect).toBeTruthy();
    expect(tc.response.location).toEqual("http://test.host/");

    tc.request.accept = "application/xml";
    await tc.get("usingResourceWithStatusAndLocation");
    expect(tc.response.status).toEqual(201);
  });

  it("using resource with status and location with invalid resource", async () => {
    const errors = { name: "invalid" };
    anyInstanceStubs(Customer, "errors", errors);

    tc.request.accept = "text/xml";

    await tc.post("usingResourceWithStatusAndLocation");
    expect(tc.response.body).toEqual(toXml(errors));
    expect(tc.response.status).toEqual(422);
    expect(tc.response.location).toBeNil();

    await tc.put("usingResourceWithStatusAndLocation");
    expect(tc.response.body).toEqual(toXml(errors));
    expect(tc.response.status).toEqual(422);
    expect(tc.response.location).toBeNil();
  });

  it("using invalid resource with template", async () => {
    const errors = { name: "invalid" };
    anyInstanceStubs(Customer, "errors", errors);

    tc.request.accept = "text/xml";

    await tc.post("usingInvalidResourceWithTemplate");
    expect(tc.response.body).toEqual(toXml(errors));
    expect(tc.response.status).toEqual(422);
    expect(tc.response.location).toBeNil();

    await tc.put("usingInvalidResourceWithTemplate");
    expect(tc.response.body).toEqual(toXml(errors));
    expect(tc.response.status).toEqual(422);
    expect(tc.response.location).toBeNil();
  });

  it("using options with template", async () => {
    tc.request.accept = "text/xml";

    await tc.post("usingOptionsWithTemplate");
    expect(tc.response.body).toEqual("<customer-name>david</customer-name>");
    expect(tc.response.status).toEqual(123);
    expect(tc.response.location).toEqual("http://test.host/");

    await tc.put("usingOptionsWithTemplate");
    expect(tc.response.body).toEqual("<customer-name>david</customer-name>");
    expect(tc.response.status).toEqual(123);
    expect(tc.response.location).toEqual("http://test.host/");
  });

  it("using resource with responder", async () => {
    await tc.get("usingResourceWithResponder");
    expect(tc.response.body).toEqual("Resource name is david");
  });

  it("using resource with set responder", async () => {
    try {
      RespondWithController.responder = (c: ActionController.Base, r: Customer[]) =>
        c.render({ body: `Resource name is ${r[0].name}` });
      await tc.get("usingResource");
      expect(tc.response.body).toEqual("Resource name is david");
    } finally {
      RespondWithController.responder = Responder;
    }
  });

  it("raises missing renderer if an api behavior with no renderer", async () => {
    tc.controller = new CsvRespondWithController();
    await expect(tc.get("index", { format: "csv" })).rejects.toThrow(
      ActionController.MissingRenderer,
    );
  });

  it("api behavior error is not caused by missing template", async () => {
    tc.controller = new CsvRespondWithController();
    const error = await tc.get("index", { format: "csv" }).then(
      () => expect.fail("expected ActionController::MissingRenderer"),
      (e: Error) => e,
    );
    expect(error).toBeInstanceOf(ActionController.MissingRenderer);
    expect(error.cause).toBeNil();
  });

  it("error is raised if no respond to is declared and respond with is called", async () => {
    tc.controller = new EmptyRespondWithController();
    tc.request.accept = "*/*";
    await expect(tc.get("index")).rejects.toThrow(RuntimeError);
  });

  it("redirect status configured as see other", async () => {
    await withTestRouteSet(async () => {
      await withRedirectStatus(":see_other", async () => {
        await tc.post("usingResource");
        expect(tc.response.status).toEqual(303);
      });
    });
  });

  it("redirect status configured as moved permanently", async () => {
    await withTestRouteSet(async () => {
      await withRedirectStatus(":moved_permanently", async () => {
        await tc.patch("usingResource");
        expect(tc.response.status).toEqual(301);
      });
    });
  });

  it("using resource with allow other host", async () => {
    await withTestRouteSet(async () => {
      await tc.post("usingResourceWithAllowOtherHost");
      expect(tc.response.status).toEqual(302);
      expect(tc.response.location).toEqual("http://example.com/");
      expect(tc.response.isRedirect).toBeTruthy();
    });
  });
});

class LocationsController extends ApplicationController {
  static {
    this.respondTo("html");
    this.beforeAction(":setResource");
  }

  declare resource: Address;

  async create() {
    await this.respondWith(this.resource, { location: () => "given_location" });
  }

  async update() {
    await this.respondWith(this.resource, { location: "given_location" });
  }

  setResource() {
    this.resource = new Address();
    if (this.params.get("fail")) this.resource.errors.add("fail", "FAIL");
  }
}

class LocationResponderTest extends TestCase {
  static {
    this.tests(LocationsController);
  }
}

describe("LocationResponderTest", () => {
  let tc: LocationResponderTest;

  beforeEach(async ({ task }) => {
    tc = new LocationResponderTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
  });

  it("redirects to block location on success", async () => {
    await tc.post("create");
    tc.assertRedirectedTo("given_location");
  });

  it("renders page on fail", async () => {
    await tc.post("create", { params: { fail: true } });
    expect(tc.response.body).toContain("new.html.tse");
  });

  it("redirects to plain string", async () => {
    await tc.post("update");
    tc.assertRedirectedTo("given_location");
  });
});
