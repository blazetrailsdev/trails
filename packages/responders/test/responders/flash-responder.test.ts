import { beforeEach, describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { TestCase } from "@blazetrails/actionpack/testing";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { FlashResponder as FlashResponderModule, Responder } from "../../lib/index.js";
import { Address, ApplicationController, Routes, User } from "../test-helper.js";

const flashResponder = FlashResponderModule as unknown as {
  flashKeys: string[];
  namespaceLookup: boolean;
};

class FlashResponder extends Responder {
  static {
    include(this, FlashResponderModule);
  }
}

class AddressesController extends ApplicationController {
  static {
    constSet(TopLevel, "AddressesController", this);
    this.beforeAction(":_setResource");
    this.responder = FlashResponder;

    this.respondTo("js", { only: "create" });
  }

  declare resource: Address;

  static readonly FLASH_PARAM_VALUES: Record<string, boolean> = {
    true: true,
    false: false,
  };

  static readonly FLASH_NOW_PARAM_VALUES: Record<string, boolean | string> = {
    true: true,
    false: false,
    on_success: "onSuccess",
    on_failure: "onFailure",
  };

  async action() {
    const setFlash =
      AddressesController.FLASH_PARAM_VALUES[String(this.params.get("flash") ?? "")] ?? null;
    const setFlashNow =
      AddressesController.FLASH_NOW_PARAM_VALUES[String(this.params.get("flash_now") ?? "")] ??
      null;

    if (this.params.get("set_flash") != null) (await this.flash).set("success", "Flash is set");
    await this.respondWith(this.resource, { flash: setFlash, flashNow: setFlashNow });
  }

  async new() {
    await this.action();
  }

  async create() {
    await this.action();
  }

  async update() {
    await this.action();
  }

  async destroy() {
    await this.action();
  }

  async withBlock() {
    await this.respondWith(this.resource, (format: { html(block: () => unknown): void }) => {
      format.html(() => this.render({ html: "Success!" }));
    });
  }

  async another() {
    await this.respondWith(this.resource, {
      notice: "Yes, notice this!",
      alert: "Warning, warning!",
    });
  }

  async withHtml() {
    await this.respondWith(this.resource);
  }

  async flexible() {
    const options = (this.params.get("responder_options") ?? {}) as {
      get?(key: string): unknown;
    };
    const [flashNow, alert] = ["flash_now", "alert"].map((key) => options.get?.(key) ?? null);

    await this.respondWith(this.resource, { flashNow, alert });
  }

  protected flashInterpolationOptions() {
    return { reference: "Ocean Avenue", xss: "<script>alert(1)</script>" };
  }

  protected _setResource() {
    this.resource = new Address();
    if (this.params.get("fail") != null) this.resource.errors.add("fail", "FAIL");
  }
}

class PolymorphicAddesssController extends AddressesController {
  static {
    constSet(TopLevel, "PolymorphicAddesssController", this);
  }

  override async create() {
    await this.respondWith(new User(), new Address());
  }
}

const Admin = constSet(TopLevel, "Admin", { name: "Admin" }) as Record<string, unknown>;

class AdminAddressesController extends AddressesController {
  static {
    constSet(Admin, "AddressesController", this);
  }
}

const stubPolymorphicUrl = (controller: object) => {
  Object.defineProperty(controller, "polymorphicUrl", { value: () => "/", configurable: true });
};

class FlashResponderTest extends TestCase {
  declare controller: AddressesController;

  static {
    this.tests(AddressesController);
  }
}

describe("FlashResponderTest", () => {
  let tc: FlashResponderTest;

  beforeEach(async ({ task }) => {
    tc = new FlashResponderTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
    flashResponder.flashKeys = ["success", "failure"];
    stubPolymorphicUrl(tc.controller);
  });

  const assertFlashNow = async (k: string) => {
    expect(
      (await tc.flash()).usedKeys(),
      `Expected ${k} to be in flash.now, but it's not.`,
    ).toContain(k);
  };

  const assertNotFlashNow = async (k: string) => {
    expect((await tc.flash()).get(k), `Expected ${k} to be set`).toBeTruthy();
    expect(
      (await tc.flash()).usedKeys(),
      `Expected ${k} to not be in flash.now, but it is.`,
    ).not.toContain(k);
  };

  it("sets success flash message on non get requests", async () => {
    await tc.post("create");
    expect((await tc.flash()).get("success")).toBe("Resource created with success");
  });

  it("sets failure flash message on not get requests", async () => {
    await tc.post("create", { params: { fail: true } });
    expect((await tc.flash()).get("failure")).toBe("Resource could not be created");
  });

  it("does not set flash message on get requests", async () => {
    await tc.get("new");
    expect((await tc.flash()).isEmpty()).toBeTruthy();
  });

  it("sets flash message for the current controller", async () => {
    await tc.put("update", { params: { fail: true } });
    expect((await tc.flash()).get("failure")).toBe("Oh no! We could not update your address!");
  });

  it("sets flash message with resource name", async () => {
    await tc.put("update");
    expect((await tc.flash()).get("success")).toBe("Nice! Address was updated with success!");
  });

  it("sets flash message with interpolation options", async () => {
    await tc.delete("destroy");
    expect((await tc.flash()).get("success")).toBe(
      "Successfully deleted the address at Ocean Avenue",
    );
  });

  it("does not set flash if flash false is given", async () => {
    await tc.post("create", { params: { flash: false } });
    expect((await tc.flash()).isEmpty()).toBeTruthy();
  });

  it("does not overwrite the flash if already set", async () => {
    await tc.post("create", { params: { set_flash: true } });
    expect((await tc.flash()).get("success")).toBe("Flash is set");
  });

  it("sets flash message even if block is given", async () => {
    await tc.post("withBlock");
    expect((await tc.flash()).get("success")).toBe("Resource with block created with success");
  });

  it("sets now flash message on javascript requests", async () => {
    await tc.post("create", { format: "js" });
    expect((await tc.flash()).get("success")).toBe("Resource created with success");
    await assertFlashNow("success");
  });

  it("sets flash message can be set to now", async () => {
    await tc.post("create", { params: { flash_now: true } });
    expect((await tc.controller.flash).now.get("success")).toBe("Resource created with success");
    await assertFlashNow("success");
  });

  it("sets flash message can be set to now only on success", async () => {
    await tc.post("create", { params: { flash_now: "on_success" } });
    expect((await tc.controller.flash).now.get("success")).toBe("Resource created with success");
  });

  it("sets flash message can be set to now only on failure", async () => {
    await tc.post("create", { params: { flash_now: "on_failure" } });
    await assertNotFlashNow("success");
  });

  it("sets message based on notice key with custom keys", async () => {
    await tc.post("another");
    expect((await tc.flash()).get("success")).toBe("Yes, notice this!");
  });

  it("sets message based on alert key with custom keys", async () => {
    await tc.post("another", { params: { fail: true } });
    expect((await tc.flash()).get("failure")).toBe("Warning, warning!");
  });

  it("sets message based on notice key", async () => {
    flashResponder.flashKeys = ["notice", "alert"];
    await tc.post("another");
    expect((await tc.flash()).get("notice")).toBe("Yes, notice this!");
  });

  it("sets message based on alert key", async () => {
    flashResponder.flashKeys = ["notice", "alert"];
    await tc.post("another", { params: { fail: true } });
    expect((await tc.flash()).get("alert")).toBe("Warning, warning!");
  });

  it("sets html using controller scope", async () => {
    await tc.post("withHtml");
    expect(String((await tc.flash()).get("success"))).toBe("<strong>Yay!</strong> You did it!");
  });

  it("sets html using actions scope", async () => {
    await tc.post("withHtml", { params: { fail: true } });
    expect(String((await tc.flash()).get("failure"))).toBe(
      "<strong>OH NOES!</strong> You did it wrong!",
    );
  });

  it("escapes html interpolations", async () => {
    flashResponder.flashKeys = ["xss", "xss"];
    await tc.post("withHtml");
    expect(String((await tc.flash()).get("xss"))).toBe(
      "<strong>Yay!</strong> &lt;script&gt;alert(1)&lt;/script&gt;",
    );
  });

  it("sets flash now on failure by default", async () => {
    await tc.post("another", { params: { fail: true } });
    await assertFlashNow("failure");
  });

  it("does not set flash message to now with errors and redirect", async () => {
    await tc.delete("withHtml", { params: { fail: true } });
    await assertNotFlashNow("failure");
    expect(String((await tc.flash()).get("failure"))).toBe(
      "<strong>OH NOES!</strong> You did it wrong!",
    );
  });

  it("never set flash now", async () => {
    await tc.post("flexible", {
      params: { fail: true, responder_options: { flash_now: false, alert: "Warning" } },
    });
    await assertNotFlashNow("failure");
  });
});

class NamespacedFlashResponderTest extends TestCase {
  static {
    this.tests(AdminAddressesController);
  }
}

describe("NamespacedFlashResponderTest", () => {
  let tc: NamespacedFlashResponderTest;

  beforeEach(async ({ task }) => {
    tc = new NamespacedFlashResponderTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
    flashResponder.flashKeys = ["notice", "alert"];
    stubPolymorphicUrl(tc.controller);
  });

  it("sets the flash message based on the current controller", async () => {
    await tc.put("update");
    expect((await tc.flash()).get("notice")).toBe("Admin updated address with success");
  });

  it("sets the flash message based on namespace actions", async () => {
    flashResponder.namespaceLookup = true;
    try {
      await tc.post("create");
      expect((await tc.flash()).get("notice")).toBe("Admin created address with success");
    } finally {
      flashResponder.namespaceLookup = false;
    }
  });

  it("fallbacks to non namespaced controller flash message", async () => {
    flashResponder.namespaceLookup = true;
    try {
      await tc.delete("destroy");
      expect((await tc.flash()).get("notice")).toBe(
        "Successfully deleted the chosen address at Ocean Avenue",
      );
    } finally {
      flashResponder.namespaceLookup = false;
    }
  });

  it("does not fallbacks to namespaced actions if disabled", async () => {
    await tc.post("create");
    expect((await tc.flash()).get("notice")).toBe("Address was successfully created.");
  });

  it("does not fallbacks to non namespaced controller flash message if disabled", async () => {
    await tc.post("new");
    expect((await tc.flash()).get("notice")).toBeNil();
  });
});

class PolymorhicFlashResponderTest extends TestCase {
  static {
    this.tests(PolymorphicAddesssController);
  }
}

describe("PolymorhicFlashResponderTest", () => {
  let tc: PolymorhicFlashResponderTest;

  beforeEach(async ({ task }) => {
    tc = new PolymorhicFlashResponderTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
    flashResponder.flashKeys = ["notice", "alert"];
    stubPolymorphicUrl(tc.controller);
  });

  it("polymorhic respond with", async () => {
    await tc.post("create");
    expect((await tc.flash()).get("notice")).toBe("Address was successfully created.");
  });
});
