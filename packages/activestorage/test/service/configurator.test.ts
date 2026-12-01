import { describe, expect, it } from "vitest";
import { squish } from "@blazetrails/activesupport";
import { assertDeprecated } from "@blazetrails/activesupport/testing/deprecation";
import { RuntimeError } from "@blazetrails/ruby-compat";
import { ActiveStorage } from "../../lib/active-storage.js";
import "../../lib/deprecator.js";
import "../../lib/service/azure-storage-service.js";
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

  it("azure service is deprecated", async () => {
    const msg = squish(`
      \`ActiveStorage::Service::AzureStorageService\` is deprecated and will be
      removed in Rails 8.1.
      Please try the \`azure-blob\` gem instead.
      This gem is not maintained by the Rails team, so please test your applications before deploying to production.
    `);

    await assertDeprecated(msg, ActiveStorage.deprecator(), () => {
      Configurator.build("azure", {
        azure: {
          service: "AzureStorage",
          storageAccountName: "test_account",
          storageAccessKey: btoa("test_access_key"),
          container: "container",
        },
      });
    });
  });
});
