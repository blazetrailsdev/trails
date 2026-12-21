import { Storage } from "@google-cloud/storage";
import { base58 as secureRandomBase58 } from "@blazetrails/activesupport";
import { env as ENV, File, OpenSSL } from "@blazetrails/ruby-compat";

const s3Endpoint = ENV["ACTIVE_STORAGE_S3_ENDPOINT"];
const gcsEndpoint = ENV["ACTIVE_STORAGE_GCS_ENDPOINT"];
const s3PublicBucket = ENV["ACTIVE_STORAGE_S3_PUBLIC_BUCKET"];

/** @noRailsEquivalent PERMANENT */
const REAL_BACKENDS: Record<string, Record<string, unknown>> = Object.fromEntries(
  ["s3", "s3_public", "gcs", "gcs_public"].flatMap((name) => {
    const configuration = ENV[`ACTIVE_STORAGE_${name.toUpperCase()}_CONFIGURATION`];
    return configuration === undefined ? [] : [[name, JSON.parse(configuration)]];
  }),
);

/** @noRailsEquivalent PERMANENT */
export function isRealBackend(name: string): boolean {
  return Object.hasOwn(REAL_BACKENDS, name);
}

/** @noRailsEquivalent PERMANENT */
export const REAL_BACKEND_NAMES = Object.keys(REAL_BACKENDS);

/** @noRailsEquivalent PERMANENT */
export const KEY_PREFIX =
  REAL_BACKEND_NAMES.length === 0
    ? ""
    : `${ENV["ACTIVE_STORAGE_KEY_PREFIX"] ?? "trails-test-"}${secureRandomBase58(8)}-`;

export function base58(n: number | null = 16): string {
  return `${KEY_PREFIX}${secureRandomBase58(n)}`;
}

export function s3Configuration(bucket: string, endpoint?: string): Record<string, unknown> {
  return {
    service: "S3",
    accessKeyId: "trails",
    secretAccessKey: "trails-secret",
    region: "us-east-1",
    bucket: bucket,
    ...(endpoint === undefined ? {} : { endpoint: endpoint, forcePathStyle: true }),
  };
}

type GcsJwt = { credentials: object };
type GcsGoogleAuth = new (options: object) => { fromJSON(json: object): GcsJwt };

export function gcsConfiguration(bucket: string, endpoint?: string): Record<string, unknown> {
  const credentials = {
    type: "service_account",
    project_id: "trails",
    private_key_id: "trails",
    private_key: new OpenSSL.PKey.RSA(2048).toPem(),
    client_email: "trails@trails.iam.gserviceaccount.com",
    client_id: "",
  };
  return {
    service: "GCS",
    credentials: credentials,
    ...(endpoint === undefined ? {} : { authClient: emulatorAuthClient(credentials) }),
    project: "trails",
    bucket: bucket,
    iam: false,
    ...(endpoint === undefined ? {} : { apiEndpoint: endpoint }),
  };
}

function emulatorAuthClient(credentials: object): object {
  const GoogleAuth = new Storage().storageTransport.authClient.constructor as GcsGoogleAuth;
  const jwt = new GoogleAuth({}).fromJSON(credentials);
  jwt.credentials = { access_token: "trails", expiry_date: Date.now() + 24 * 60 * 60 * 1000 };
  return new GoogleAuth({ credentials: credentials, authClient: jwt });
}

export const SERVICE_CONFIGURATIONS: Record<string, Record<string, unknown>> = {
  local: { service: "Disk", root: File.join(import.meta.dirname, "../../tmp/storage") },
  ...(s3Endpoint === undefined
    ? {}
    : {
        s3: s3Configuration("trails-private", s3Endpoint),
        s3_public: { ...s3Configuration("trails-public", s3Endpoint), public: true },
      }),
  ...(s3PublicBucket === undefined
    ? {}
    : {
        s3_public: {
          service: "S3",
          region: ENV["ACTIVE_STORAGE_S3_PUBLIC_REGION"],
          bucket: s3PublicBucket,
          public: true,
        },
      }),
  ...(gcsEndpoint === undefined
    ? {}
    : {
        gcs: gcsConfiguration("trails-private", gcsEndpoint.replace("localhost", "127.0.0.1")),
        gcs_public: {
          ...gcsConfiguration("trails-public", gcsEndpoint.replace("localhost", "127.0.0.1")),
          public: true,
        },
      }),
  ...REAL_BACKENDS,
};
