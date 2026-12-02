import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { vi } from "vitest";

type HTTPRequest = InstanceType<typeof HTTP.Post>;
type HTTPResponse = InstanceType<typeof Net.HTTPResponse>;

interface RequestPattern {
  body?: string | null;
  headers?: Record<string, string>;
}

interface ResponseSpec {
  status: number | [number, string];
  body?: string;
  headers?: Record<string, string>;
}

interface RequestStub {
  with(pattern: RequestPattern): RequestStub;
  toReturn(response: ResponseSpec): RequestStub;
  toRaise(exception: new () => Error): RequestStub;
}

function bodyText(body: string | Uint8Array | null): string {
  return body instanceof Uint8Array ? new TextDecoder().decode(body) : (body ?? "");
}

export function stubRequest(method: "post", uri: string): RequestStub {
  let pattern: RequestPattern = {};
  let answer: (() => HTTPResponse) | null = null;

  vi.spyOn(HTTP.prototype, "request").mockImplementation(async function (
    this: InstanceType<typeof HTTP>,
    req: HTTPRequest,
  ) {
    const requested = `https://${this.address}${req.path}`;
    const matches =
      req.method === method.toUpperCase() &&
      requested === uri &&
      (pattern.body == null || bodyText(req.body) === pattern.body) &&
      Object.entries(pattern.headers ?? {}).every(([key, value]) => req.get(key) === value);
    if (!matches || answer == null) {
      throw new Error(`Real HTTP connections are disabled. Unregistered request: ${requested}`);
    }
    return answer();
  });

  const stub: RequestStub = {
    with(requestPattern) {
      pattern = requestPattern;
      return stub;
    },
    toReturn({ status, body = "" }) {
      const [code, message] = Array.isArray(status) ? status : [status, ""];
      answer = () => {
        const klass = Net.HTTPResponse.responseClass(String(code));
        const response = new klass("1.1", String(code), message);
        Object.assign(response, { _body: new TextEncoder().encode(body), _read: true });
        return response;
      };
      return stub;
    },
    toRaise(exception) {
      answer = () => {
        throw new exception();
      };
      return stub;
    },
  };
  return stub;
}

export function vapidOptions(): { subject: string; publicKey: string; privateKey: string } {
  return {
    subject: "mailto:sender@example.com",
    publicKey: vapidPublicKey(),
    privateKey: vapidPrivateKey(),
  };
}

export function vapidPublicKey(): string {
  return "BB37UCyc8LLX4PNQSe-04vSFvpUWGrENubUaslVFM_l5TxcGVMY0C3RXPeUJAQHKYlcOM2P4vTYmkoo0VZGZTM4=";
}

export function vapidPrivateKey(): string {
  return "OPrw1Sum3gRoL4-DXfSCC266r-qfFSRZrnj8MgIhRHg=";
}
