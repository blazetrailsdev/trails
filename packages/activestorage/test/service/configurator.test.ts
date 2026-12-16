import { describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat";
import { Configurator } from "../../lib/service/configurator.js";
import { DiskService } from "../../lib/service/disk-service.js";

describe("ActiveStorage::Service::ConfiguratorTest", () => {
  it("builds correct service instance based on service name", () => {
    const service = Configurator.build("foo", { foo: { service: "Disk", root: "path" } });
    expect(service).toBeInstanceOf(DiskService);
    expect((service as DiskService).root).toBe("path");
  });

  it("builds correct service instance based on lowercase service name", () => {
    const service = Configurator.build("foo", { foo: { service: "disk", root: "path" } });
    expect(service).toBeInstanceOf(DiskService);
    expect((service as DiskService).root).toBe("path");
  });

  it("raises error when passing non-existent service name", () => {
    expect(() => Configurator.build("bigfoot", {})).toThrow(RuntimeError);
  });

  it("inspect attributes", () => {
    const config = {
      local: { service: "Disk", root: "/tmp/active_storage_configurator_test" },
      tmp: { service: "Disk", root: "/tmp/active_storage_configurator_test_tmp" },
    };

    let configurator = new Configurator(config);
    expect(configurator.inspect()).toMatch(
      /#<ActiveStorage::Service::Configurator configurations=\["local", "tmp"\]>/,
    );

    configurator = new Configurator({});
    expect(configurator.inspect()).toMatch(/#<ActiveStorage::Service::Configurator>/);
  });
});
