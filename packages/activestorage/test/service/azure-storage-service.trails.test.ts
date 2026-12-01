import { beforeAll, describe, expect, it } from "vitest";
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
    expect(url.searchParams.get("sig")).toBeTruthy();
  });
});
