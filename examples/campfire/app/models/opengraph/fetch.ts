import { seconds } from "@blazetrails/activesupport";
import { StandardError } from "@blazetrails/ruby-compat";
import { Numeric } from "@blazetrails/activesupport/core-ext/numeric/bytes";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { URI } from "@blazetrails/ruby-compat/uri";
import { HTTP as URIHTTP } from "@blazetrails/ruby-compat/uri/http";
import { PrivateNetworkGuard } from "../../../lib/restricted-http/private-network-guard.ts";

type URL = InstanceType<typeof URIHTTP>;
type Response = Awaited<ReturnType<HTTP["request"]>>;
type RequestClass = typeof HTTP.Get | typeof HTTP.Head;

class TooManyRedirectsError extends StandardError {}
class RedirectDeniedError extends StandardError {}

export class Fetch {
  static readonly ALLOWED_DOCUMENT_CONTENT_TYPE = "text/html";
  static readonly MAX_BODY_SIZE = Numeric.megabytes(5);
  static readonly MAX_REDIRECTS = 10;
  static readonly TIMEOUT = seconds(7);

  static TooManyRedirectsError = TooManyRedirectsError;
  static RedirectDeniedError = RedirectDeniedError;

  async fetchDocument(url: URL, { ip }: { ip?: string | null } = {}): Promise<string | null> {
    ip ??= await PrivateNetworkGuard.resolve(url.host!);
    return (await this.request(url, HTTP.Get, { ip }, (response) =>
      this.bodyIfAcceptable(response),
    )) as string | null;
  }

  async fetchContentType(url: URL, { ip }: { ip?: string | null } = {}): Promise<string | null> {
    ip ??= await PrivateNetworkGuard.resolve(url.host!);
    return (await this.request(url, HTTP.Head, { ip }, (response) =>
      response.get("Content-Type"),
    )) as string | null;
  }

  private async request(
    url: URL,
    requestClass: RequestClass,
    { ip }: { ip: string | null },
    block: (response: Response) => unknown,
  ): Promise<unknown> {
    for (let i = 0; i < Fetch.MAX_REDIRECTS; i++) {
      const http = new HTTP(url.host!, url.port, null);
      http.ipaddr = ip;
      http.useSsl = url.scheme === "https";
      Object.assign(http, this.timeouts());
      let redirected = false;
      let result: unknown;
      await http.start(async (http) => {
        await http.request(new requestClass(url), null, async (response) => {
          if (response instanceof Net.HTTPRedirection) {
            [url, ip] = await this.resolveRedirect(response.get("location")!);
            redirected = true;
          } else {
            result = await block(response);
          }
        });
      });
      if (!redirected) return result;
    }

    throw new TooManyRedirectsError();
  }

  private timeouts(): Record<string, number> {
    const timeout = Fetch.TIMEOUT.toI();
    return { openTimeout: timeout, readTimeout: timeout, writeTimeout: timeout, maxRetries: 0 };
  }

  private async resolveRedirect(location: string): Promise<[URL, string]> {
    const url = URI.parse(location);
    if (!(url instanceof URIHTTP)) throw new RedirectDeniedError();
    return [url, await PrivateNetworkGuard.resolve(url.host!)];
  }

  private async bodyIfAcceptable(response: Response): Promise<string | null> {
    return this.isResponseValid(response) ? await this.sizeRestrictedBody(response) : null;
  }

  private async sizeRestrictedBody(response: Response): Promise<string | null> {
    const chunks: Uint8Array[] = [];
    let bytesize = 0;
    let oversize = false;
    await response.readBody(null, (chunk) => {
      if (oversize) return;
      if (bytesize + chunk.length > Fetch.MAX_BODY_SIZE) {
        oversize = true;
        return;
      }
      chunks.push(chunk);
      bytesize += chunk.length;
    });
    if (oversize) return null;
    return Buffer.concat(chunks).toString("utf8");
  }

  private isResponseValid(response: Response): boolean {
    return (
      this.isStatusValid(response) &&
      this.isContentTypeValid(response) &&
      this.isContentLengthValid(response)
    );
  }

  private isStatusValid(response: Response): boolean {
    return response instanceof Net.HTTPOK;
  }

  private isContentTypeValid(response: Response): boolean {
    return response.contentType === Fetch.ALLOWED_DOCUMENT_CONTENT_TYPE;
  }

  private isContentLengthValid(response: Response): boolean {
    return (response.contentLength ?? 0) <= Fetch.MAX_BODY_SIZE;
  }
}
