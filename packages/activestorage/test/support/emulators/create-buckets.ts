import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { BlobServiceClient, StorageSharedKeyCredential } from "@azure/storage-blob";
import { env as ENV } from "@blazetrails/ruby-compat";
import { azureConfiguration } from "../service-configurations.ts";
import { Storage } from "@google-cloud/storage";

const s3 = new S3Client({
  endpoint: "http://localhost:8333",
  forcePathStyle: true,
  region: "us-east-1",
  credentials: { accessKeyId: "trails", secretAccessKey: "trails-secret" },
});
const { storageAccountName, storageAccessKey } = azureConfiguration("trails-private") as {
  storageAccountName: string;
  storageAccessKey: string;
};
const azure = new BlobServiceClient(
  `${ENV["ACTIVE_STORAGE_AZURE_ENDPOINT"] ?? "http://127.0.0.1:10000"}/${storageAccountName}`,
  new StorageSharedKeyCredential(storageAccountName, storageAccessKey),
);
const gcs = new Storage({ apiEndpoint: "http://localhost:4443", projectId: "trails" });

for (const bucket of ["trails-private", "trails-public"]) {
  await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  await gcs.createBucket(bucket);
}
await azure.createContainer("trails-private");
await azure.createContainer("trails-public", { access: "blob" });

const probe = azure.getContainerClient("trails-private").getAppendBlobClient("append-probe");
await probe.create();
try {
  await probe.appendBlock(new Uint8Array(5 * 1024 * 1024), 5 * 1024 * 1024);
} finally {
  await probe.delete();
}
