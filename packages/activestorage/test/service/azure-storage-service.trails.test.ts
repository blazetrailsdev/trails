import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  BlobSASPermissions,
  generateBlobSASQueryParameters,
  StorageSharedKeyCredential,
} from "@azure/storage-blob";
import type { TokenCredential } from "@azure/identity";
import { ArgumentError } from "@blazetrails/ruby-compat";
import type { AzureStorageService } from "../../lib/service/azure-storage-service.js";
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

describe("AzureStorageService without storage_access_key (trails)", () => {
  const userDelegationKey = {
    signedObjectId: "23657296-5cd5-45b0-a809-d972a7f4dfe1",
    signedTenantId: "dd0d0df1-06c3-436c-8034-4b9a153097ce",
    signedService: "b",
    signedVersion: "2026-10-06",
    value: btoa("user delegation key"),
  };
  const urlOptions = {
    disposition: "inline",
    filename: new Filename("avatar.png"),
    contentType: "image/png",
  };

  function configure(): AzureStorageService {
    const { storageAccessKey: _storageAccessKey, ...config } = azureConfiguration("container");
    return Service.configure("azure", { azure: config }) as AzureStorageService;
  }

  function stubUserDelegationKey(service: AzureStorageService) {
    return vi.spyOn(service.client, "getUserDelegationKey").mockImplementation((async (
      signedStartsOn: Date,
      signedExpiresOn: Date,
    ) => ({
      ...userDelegationKey,
      signedStartsOn: signedStartsOn,
      signedExpiresOn: signedExpiresOn,
    })) as never);
  }

  beforeAll(async () => {
    await Configurator.load();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock("@azure/identity");
  });

  it("signs a private URL with a user delegation key", async () => {
    const service = configure();
    const getUserDelegationKey = stubUserDelegationKey(service);
    const url = new URL(await service.url("key", { expiresIn: 300, ...urlOptions }));

    expect(url.searchParams.get("skoid")).toBe(userDelegationKey.signedObjectId);
    expect(url.searchParams.get("sktid")).toBe(userDelegationKey.signedTenantId);
    expect(url.searchParams.get("sp")).toBe("r");
    expect(url.searchParams.get("rsct")).toBe("image/png");
    const [signedStartsOn, signedExpiresOn] = getUserDelegationKey.mock.calls[0] as unknown as [
      Date,
      Date,
    ];
    expect(signedExpiresOn.getTime() - signedStartsOn.getTime()).toBe((24 * 60 + 5) * 60 * 1000);
    expect(url.searchParams.get("sig")).toBe(
      generateBlobSASQueryParameters(
        {
          containerName: "container",
          blobName: "key",
          permissions: BlobSASPermissions.parse("r"),
          expiresOn: new Date(url.searchParams.get("se")!),
          contentDisposition: url.searchParams.get("rscd")!,
          contentType: "image/png",
        },
        { ...userDelegationKey, signedStartsOn: signedStartsOn, signedExpiresOn: signedExpiresOn },
        "devstoreaccount1",
      ).signature,
    );
  });

  it("signs a direct upload URL with a user delegation key", async () => {
    const service = configure();
    stubUserDelegationKey(service);
    const url = new URL(
      await service.urlForDirectUpload("key", {
        expiresIn: 300,
        contentType: "text/plain",
        contentLength: 6,
        checksum: "",
      }),
    );

    expect(url.searchParams.get("skoid")).toBe(userDelegationKey.signedObjectId);
    expect(url.searchParams.get("sp")).toBe("rw");
  });

  it("caches the user delegation key and refreshes it before it expires", async () => {
    const service = configure();
    const getUserDelegationKey = stubUserDelegationKey(service);

    await service.url("key", { expiresIn: 300, ...urlOptions });
    await service.url("key", { expiresIn: 300, ...urlOptions });
    await service.url("key", { expiresIn: 24 * 60 * 60 - 60, ...urlOptions });
    expect(getUserDelegationKey).toHaveBeenCalledTimes(1);

    await service.url("key", { expiresIn: 24 * 60 * 60 + 60, ...urlOptions });
    expect(getUserDelegationKey).toHaveBeenCalledTimes(2);
  });

  it("requests a user delegation key that outlives a longer expiry", async () => {
    const service = configure();
    const getUserDelegationKey = stubUserDelegationKey(service);
    const url = new URL(await service.url("key", { expiresIn: 3 * 24 * 60 * 60, ...urlOptions }));

    expect((getUserDelegationKey.mock.calls[0] as unknown as [Date, Date])[1].toISOString()).toBe(
      new Date(url.searchParams.get("se")!).toISOString(),
    );
  });

  it("raises ArgumentError when expires_in is longer than a user delegation key lives", async () => {
    const service = configure();
    const getUserDelegationKey = stubUserDelegationKey(service);

    await expect(
      service.url("key", { expiresIn: 7 * 24 * 60 * 60 + 60, ...urlOptions }),
    ).rejects.toThrow(ArgumentError);
    expect(getUserDelegationKey).not.toHaveBeenCalled();
  });

  it("raises ArgumentError when expires_in is nil", async () => {
    const service = configure();
    const getUserDelegationKey = stubUserDelegationKey(service);

    await expect(service.url("key", { expiresIn: null, ...urlOptions })).rejects.toThrow(
      ArgumentError,
    );
    expect(getUserDelegationKey).not.toHaveBeenCalled();
  });

  it("authenticates object calls with DefaultAzureCredential", async () => {
    const getToken = vi.fn(async () => ({
      token: "token",
      expiresOnTimestamp: Date.now() + 60_000,
    }));
    vi.doMock("@azure/identity", () => ({
      DefaultAzureCredential: class {
        getToken = getToken;
      },
    }));
    const service = configure();
    expect(service.signer).toBeNull();
    expect(getToken).not.toHaveBeenCalled();

    const credential = service.client.credential as TokenCredential;
    expect(await credential.getToken("https://storage.azure.com/.default")).toMatchObject({
      token: "token",
    });
    await credential.getToken("https://storage.azure.com/.default");
    expect(getToken).toHaveBeenCalledTimes(2);
  });
});
