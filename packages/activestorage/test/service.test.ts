import { describe, expect, it } from "vitest";
import { Service } from "../lib/service.js";
import "../lib/service/configurator.js";
import "../lib/service/disk-service.js";

describe("ActiveStorage::ServiceTest", () => {
  it("inspect attributes", () => {
    const config = {
      local: { service: "Disk", root: "/tmp/active_storage_service_test" },
      tmp: { service: "Disk", root: "/tmp/active_storage_service_test_tmp" },
    };

    let service = Service.configure("local", config);
    expect(service.inspect()).toMatch(/#<ActiveStorage::Service::DiskService name="local">/);

    service = new Service();
    expect(service.inspect()).toMatch(/#<ActiveStorage::Service>/);
  });
});
