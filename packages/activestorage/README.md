# @blazetrails/activestorage

The port of Rails' `activestorage` gem (`vendor/rails/v8.1.4.1/activestorage/`).

## Running the cloud service tests

The S3 and GCS suites run against emulators. Start them, create the
buckets and point the suites at them:

```sh
docker compose -f packages/activestorage/test/support/emulators/compose.yml up -d --wait
node packages/activestorage/test/support/emulators/create-buckets.ts
ACTIVE_STORAGE_S3_ENDPOINT=http://localhost:8333 \
ACTIVE_STORAGE_GCS_ENDPOINT=http://localhost:4443 \
  pnpm vitest run packages/activestorage/test/service/ packages/activestorage/test/controllers/ --project '!system'
```

With none of these set, the cloud suites are skipped.

### Against a real backend

Each entry of `SERVICE_CONFIGURATIONS` can be replaced from the environment
with a JSON object, the service's configuration as `config/storage.yml` would
hold it, keys in camelCase:

| Variable                                  | Replaces     |
| ----------------------------------------- | ------------ |
| `ACTIVE_STORAGE_S3_CONFIGURATION`         | `s3`         |
| `ACTIVE_STORAGE_S3_PUBLIC_CONFIGURATION`  | `s3_public`  |
| `ACTIVE_STORAGE_GCS_CONFIGURATION`        | `gcs`        |
| `ACTIVE_STORAGE_GCS_PUBLIC_CONFIGURATION` | `gcs_public` |

A variable wins over the emulator endpoint for its entry, and only the entries
that are set run against a real backend. For example:

```sh
ACTIVE_STORAGE_S3_CONFIGURATION='{"service":"S3","region":"us-east-1","bucket":"my-private-bucket"}' \
  pnpm vitest run packages/activestorage/test/service/ packages/activestorage/test/controllers/ --project '!system'
```

The `_public` entries need `"public": true` and a bucket that
serves anonymous reads. S3 takes its credentials from the AWS SDK's default
chain unless `accessKeyId` and `secretAccessKey` are given, but
`ActiveStorage::S3DirectUploadsControllerTest` runs only when `accessKeyId` is
in the configuration, so give both for a full run.

Set `ACTIVE_STORAGE_KEY_PREFIX` once for the run (it defaults to
`trails-test-`), so every object the run writes is under it:

```sh
ACTIVE_STORAGE_KEY_PREFIX="trails-test-$(date +%s)-" ACTIVE_STORAGE_S3_CONFIGURATION='…' pnpm vitest run …
```

On such a run:

- `isRealBackend(name)` (`test/support/service-configurations.ts`) is true for
  the entry, so a test skipped for an emulator gap runs.
- Every key the tests generate starts with the run's prefix, then a random
  part per test file. Test files run in parallel, so each deletes only what is
  under its own part (and under `variants/` plus it) from every real backend
  when it finishes. The credentials therefore need list and delete permission.

No CI job runs this; the results of the by-hand runs are recorded in RFC 0265
§ "Real backends".
