import { describe, expect, it } from "vitest";
import { minutes } from "@blazetrails/activesupport";
import { base58, isRealBackend } from "../support/service-configurations.js";
import { OpenSSL } from "@blazetrails/ruby-compat";
import "../support/database/setup.js";
import { Filename } from "../../lib/app/models/active-storage/filename.js";
import { Service } from "../../lib/service.js";
import "../../lib/service/configurator.js";
import type { AzureStorageService } from "../../lib/service/azure-storage-service.js";
import { SERVICE_CONFIGURATIONS } from "../support/test-helper.js";
import { azureConfiguration } from "../support/service-configurations.js";
import { SharedServiceTests } from "./shared-service-tests.js";

const SERVICE = SERVICE_CONFIGURATIONS.azure_public
  ? (Service.configure("azure_public", SERVICE_CONFIGURATIONS) as AzureStorageService)
  : null;

describe.skipIf(!SERVICE_CONFIGURATIONS.azure_public)(
  "ActiveStorage::Service::AzureStoragePublicServiceTest",
  () => {
    // PERMANENT-SKIP: "uploading without integrity" — Azurite answers a Content-MD5 mismatch with code InvalidOperation where Azure answers Md5Mismatch, so handle_errors cannot map it to IntegrityError.
    const ctx = SharedServiceTests(SERVICE!, {
      emulatorGaps: isRealBackend("azure_public") ? [] : ["uploading without integrity"],
    });

    it("public URL generation", async () => {
      const offlineUrl = await Service.configure("azure_public", {
        azure_public: { ...azureConfiguration("trails-public"), public: true },
      }).url(ctx.key, { filename: new Filename("avatar.png") });

      expect(offlineUrl).toMatch(new RegExp(`.*\\.blob\\.core\\.windows\\.net\\/.*\\/${ctx.key}`));

      const url = await ctx.service.url(ctx.key, { filename: new Filename("avatar.png") });
      const response = await fetch(url);
      expect(String(response.status)).toBe("200");
    });

    it("direct upload", async () => {
      const key = base58(24);
      const data = "Something else entirely!";
      const checksum = OpenSSL.Digest.MD5.base64digest(data);
      const contentType = "text/xml";
      try {
        const url = await ctx.service.urlForDirectUpload(key, {
          expiresIn: minutes(5),
          contentType: contentType,
          contentLength: data.length,
          checksum: checksum,
        });

        await fetch(url, {
          method: "PUT",
          body: data,
          headers: ctx.service.headersForDirectUpload(key, {
            checksum: checksum,
            contentType: contentType,
            filename: new Filename("test.txt"),
          }),
        });

        const response = await fetch(await ctx.service.url(key));
        expect(String(response.status)).toBe("200");
        expect(await response.text()).toBe(data);
      } finally {
        await ctx.service.delete(key);
      }
    });
  },
);
