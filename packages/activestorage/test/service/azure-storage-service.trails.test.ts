import { beforeAll, describe, expect, it } from "vitest";
import { StorageSharedKeyCredential } from "@azure/storage-blob";
import { Service } from "../../lib/service.js";
import { Configurator } from "../../lib/service/configurator.js";
import { Filename } from "../../lib/app/models/active-storage/filename.js";
import { azureConfiguration } from "../support/service-configurations.js";

describe("AzureStorageService (trails)", () => {
  beforeAll(async () => {
    await Configurator.load();
  });

  it("signs a private URL with no se parameter when expires_in is nil", async () => {
    const service = Service.configure("azure", { azure: azureConfiguration("container") });
    const url = new URL(
      await service.url("key", {
        expiresIn: null,
        disposition: "inline",
        filename: new Filename("avatar.png"),
        contentType: "image/png",
      }),
    );

    expect(url.searchParams.has("se")).toBe(false);
    expect(url.searchParams.get("sp")).toBe("r");
    expect(url.searchParams.get("sr")).toBe("b");
    const config = azureConfiguration("container");
    const stringToSign = [
      "r",
      "",
      "",
      "/blob/devstoreaccount1/container/key",
      "",
      "",
      "",
      "2020-12-06",
      "b",
      "",
      "",
      "",
      url.searchParams.get("rscd"),
      "",
      "",
      "image/png",
    ].join("\n");
    expect(url.searchParams.get("sv")).toBe("2020-12-06");
    expect(url.searchParams.get("sig")).toBe(
      new StorageSharedKeyCredential(
        String(config.storageAccountName),
        String(config.storageAccessKey),
      ).computeHMACSHA256(stringToSign),
    );
  });

  it("signs a private URL with an iso8601 se parameter when expires_in is given", async () => {
    const service = Service.configure("azure", { azure: azureConfiguration("container") });
    const url = new URL(
      await service.url("key", {
        expiresIn: 300,
        disposition: "inline",
        filename: new Filename("avatar.png"),
        contentType: "image/png",
      }),
    );

    const se = url.searchParams.get("se")!;
    expect(se).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(Math.abs(Date.parse(se) - (Date.now() + 300_000))).toBeLessThan(5_000);
  });
});
