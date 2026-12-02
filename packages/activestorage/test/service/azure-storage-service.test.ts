import { describe, expect, it } from "vitest";
import { minutes } from "@blazetrails/activesupport";
import { base58, isRealBackend } from "../support/service-configurations.js";
import { OpenSSL, StringIO, Tempfile } from "@blazetrails/ruby-compat";
import "../support/database/setup.js";
import { Filename } from "../../lib/app/models/active-storage/filename.js";
import { Service } from "../../lib/service.js";
import "../../lib/service/configurator.js";
import type { AzureStorageService } from "../../lib/service/azure-storage-service.js";
import { SERVICE_CONFIGURATIONS } from "../support/test-helper.js";
import { azureConfiguration } from "../support/service-configurations.js";
import { SharedServiceTests } from "./shared-service-tests.js";

const SERVICE = SERVICE_CONFIGURATIONS.azure
  ? (Service.configure("azure", SERVICE_CONFIGURATIONS) as AzureStorageService)
  : null;

async function putDirectUpload(url: string, data: string, headers: Record<string, string>) {
  return await fetch(url, {
    method: "PUT",
    body: data,
    headers: Object.fromEntries(Object.entries(headers).filter(([, v]) => v != null)),
  });
}

describe.skipIf(!SERVICE_CONFIGURATIONS.azure)(
  "ActiveStorage::Service::AzureStorageServiceTest",
  () => {
    // PERMANENT-SKIP: "uploading without integrity" — Azurite answers a Content-MD5 mismatch with code InvalidOperation where Azure answers Md5Mismatch, so handle_errors cannot map it to IntegrityError.
    const ctx = SharedServiceTests(SERVICE!, {
      emulatorGaps: isRealBackend("azure") ? [] : ["uploading without integrity"],
    });

    it("direct upload with content type", async () => {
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

        await putDirectUpload(
          url,
          data,
          ctx.service.headersForDirectUpload(key, {
            checksum: checksum,
            contentType: contentType,
            filename: new Filename("test.txt"),
          }),
        );

        expect(
          (
            await ctx.service.client
              .getContainerClient(ctx.service.container)
              .getBlobClient(key)
              .getProperties()
          ).contentType,
        ).toBe(contentType);
      } finally {
        await ctx.service.delete(key);
      }
    });

    it("direct upload with content disposition", async () => {
      const key = base58(24);
      const data = "Something else entirely!";
      const checksum = OpenSSL.Digest.MD5.base64digest(data);
      try {
        const url = await ctx.service.urlForDirectUpload(key, {
          expiresIn: minutes(5),
          contentType: "text/plain",
          contentLength: data.length,
          checksum: checksum,
        });

        await putDirectUpload(
          url,
          data,
          ctx.service.headersForDirectUpload(key, {
            checksum: checksum,
            contentType: "text/plain",
            filename: new Filename("test.txt"),
            disposition: "attachment",
          }),
        );

        expect(
          (
            await ctx.service.client
              .getContainerClient(ctx.service.container)
              .getBlobClient(key)
              .getProperties()
          ).contentDisposition,
        ).toBe("attachment; filename=\"test.txt\"; filename*=UTF-8''test.txt");
      } finally {
        await ctx.service.delete(key);
      }
    });

    it("upload with content_type", async () => {
      const key = base58(24);
      const data = "Foobar";
      try {
        await ctx.service.upload(key, new StringIO(data), {
          checksum: OpenSSL.Digest.MD5.base64digest(data),
          filename: new Filename("test.txt"),
          contentType: "text/plain",
        });

        const url = await ctx.service.url(key, {
          expiresIn: minutes(2),
          disposition: "attachment",
          contentType: null,
          filename: new Filename("test.html"),
        });
        const response = await fetch(url);
        expect(response.headers.get("Content-Type")?.split(";")[0]).toBe("text/plain");
        expect(response.headers.get("Content-Disposition")).toMatch(/attachment;.*test\.html/);
      } finally {
        await ctx.service.delete(key);
      }
    });

    it("upload with content disposition", async () => {
      const key = base58(24);
      const data = "Foobar";
      try {
        await ctx.service.upload(key, new StringIO(data), {
          checksum: OpenSSL.Digest.MD5.base64digest(data),
          filename: new Filename("test.txt"),
          disposition: "inline",
        });

        expect(
          (
            await ctx.service.client
              .getContainerClient(ctx.service.container)
              .getBlobClient(key)
              .getProperties()
          ).contentDisposition,
        ).toBe("inline; filename=\"test.txt\"; filename*=UTF-8''test.txt");

        const url = await ctx.service.url(key, {
          expiresIn: minutes(2),
          disposition: "attachment",
          contentType: null,
          filename: new Filename("test.html"),
        });
        const response = await fetch(url);
        expect(response.headers.get("Content-Disposition")).toMatch(/attachment;.*test\.html/);
      } finally {
        await ctx.service.delete(key);
      }
    });

    it("upload with custom_metadata", async () => {
      const key = base58(24);
      const data = "Foobar";
      try {
        await ctx.service.upload(key, new StringIO(data), {
          checksum: OpenSSL.Digest.MD5.base64digest(data),
          filename: new Filename("test.txt"),
          customMetadata: { foo: "baz" },
        });
        const url = await ctx.service.url(key, {
          expiresIn: minutes(2),
          disposition: "inline",
          contentType: "text/html",
          filename: new Filename("test.html"),
        });

        const response = await fetch(url);
        expect(response.headers.get("x-ms-meta-foo")).toBe("baz");
      } finally {
        await ctx.service.delete(key);
      }
    });

    it("signed URL generation", async () => {
      const service = Service.configure("azure", {
        azure: azureConfiguration("trails-private"),
      }) as AzureStorageService;
      const url = await service.url(ctx.key, {
        expiresIn: minutes(5),
        disposition: "inline",
        filename: new Filename("avatar.png"),
        contentType: "image/png",
      });

      expect(url).toMatch(
        /(\S+)&rscd=inline%3B\+filename%3D%22avatar\.png%22%3B\+filename\*%3DUTF-8%27%27avatar\.png&rsct=image%2Fpng/,
      );
      expect(url).toMatch(String(SERVICE_CONFIGURATIONS.azure.container));
    });

    it("uploading a tempfile", async () => {
      const key = base58(24);
      const data = "Something else entirely!";
      try {
        const file = Tempfile.open();
        try {
          file.write(data);
          file.rewind();
          await ctx.service.upload(key, file);
        } finally {
          file.closeBang();
        }

        expect(new TextDecoder().decode(await ctx.service.download(key))).toBe(data);
      } finally {
        await ctx.service.delete(key);
      }
    });
  },
);
