import { beforeEach, describe, expect, it, vi } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import { include } from "@blazetrails/ruby-compat/include";
import { CollectionResponder as CollectionResponderModule, Responder } from "../../lib/index.js";
import { Address, ApplicationController, MyEngine, News, Routes, User } from "../test-helper.js";

class CollectionResponder extends Responder {
  static {
    include(this, CollectionResponderModule);
  }
}

class CollectionController extends ApplicationController {
  static {
    this.responder = CollectionResponder;
  }

  async single() {
    await this.respondWith(new Address());
  }

  async namespaced() {
    await this.respondWith(Symbol.for("admin"), new Address());
  }

  async nested() {
    await this.respondWith(new User(), new Address());
  }

  async onlySymbols() {
    await this.respondWith(Symbol.for("admin"), Symbol.for("addresses"));
  }

  async withLocation() {
    await this.respondWith(new Address(), { location: "given_location" });
  }

  async isolatedNamespace() {
    await this.respondWith(MyEngine.Business);
  }

  async uncountable() {
    await this.respondWith(new News());
  }
}

const expects = (controller: object, name: string, value: string) => {
  const helper = vi.fn(() => value);
  Object.defineProperty(controller, name, { value: helper, configurable: true });
  return helper;
};

class CollectionResponderTest extends TestCase {
  static {
    this.tests(CollectionController);
  }
}

describe("CollectionResponderTest", () => {
  let tc: CollectionResponderTest;

  beforeEach(async ({ task }) => {
    tc = new CollectionResponderTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
  });

  it("collection with single resource", async () => {
    const addressesUrl = expects(tc.controller, "addressesUrl", "addresses_url");
    await tc.post("single");
    expect(addressesUrl).toHaveBeenCalled();
    tc.assertRedirectedTo("addresses_url");
  });

  it("collection with namespaced resource", async () => {
    const adminAddressesUrl = expects(tc.controller, "adminAddressesUrl", "admin_addresses_url");
    await tc.put("namespaced");
    expect(adminAddressesUrl).toHaveBeenCalled();
    tc.assertRedirectedTo("admin_addresses_url");
  });

  it("collection with nested resource", async () => {
    const userAddressesUrl = expects(tc.controller, "userAddressesUrl", "user_addresses_url");
    await tc.delete("nested");
    expect(userAddressesUrl).toHaveBeenCalled();
    tc.assertRedirectedTo("user_addresses_url");
  });

  it("collection respects location option", async () => {
    await tc.delete("withLocation");
    tc.assertRedirectedTo("given_location");
  });

  it("collection respects only symbols", async () => {
    const adminAddressesUrl = expects(tc.controller, "adminAddressesUrl", "admin_addresses_url");
    await tc.post("onlySymbols");
    expect(adminAddressesUrl).toHaveBeenCalled();
    tc.assertRedirectedTo("admin_addresses_url");
  });

  it("collection respects isolated namespace", async () => {
    const businessesUrl = expects(tc.controller, "businessesUrl", "businesses_url");
    await tc.post("isolatedNamespace");
    expect(businessesUrl).toHaveBeenCalled();
    tc.assertRedirectedTo("businesses_url");
  });

  it("collection respects uncountable resource", async () => {
    const newsIndexUrl = expects(tc.controller, "newsIndexUrl", "news_index_url");
    await tc.post("uncountable");
    expect(newsIndexUrl).toHaveBeenCalled();
    tc.assertRedirectedTo("news_index_url");
  });
});
