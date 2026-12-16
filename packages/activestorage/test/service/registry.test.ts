import { describe, expect, it } from "vitest";
import { Registry } from "../../lib/service/registry.js";

describe("ActiveStorage::Service::RegistryTest", () => {
  it("inspect attributes", () => {
    const registry = new Registry({});
    expect(registry.inspect()).toMatch(/#<ActiveStorage::Service::Registry>/);
  });

  it("inspect attributes with config", () => {
    const config = {
      local: { service: "Disk", root: "/tmp/active_storage_registry_test" },
      tmp: { service: "Disk", root: "/tmp/active_storage_registry_test_tmp" },
    };

    const registry = new Registry(config);
    expect(registry.inspect()).toMatch(
      /#<ActiveStorage::Service::Registry configurations=\["local", "tmp"\]>/,
    );
  });
});
