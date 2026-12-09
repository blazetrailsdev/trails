import { InvalidURIError, URI } from "@blazetrails/ruby-compat/uri/common";
import { Devise } from "../namespaces.js";

type Uri = ReturnType<typeof URI.parse>;

interface Session {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<unknown>;
}

interface Host {
  session: Session;
  isNavigationalFormat(): boolean;
  parseUri(location: string | null): Uri | null;
  storedLocationKeyFor(resourceOrScope: unknown): string;
  extractPathFromLocation(location: string | null): string | null | undefined;
  removeDomainFromUri(uri: Uri): string;
  addFragmentBackToPath(uri: Uri, path: string): string;
}

export const StoreLocation = {
  async storedLocationFor(this: Host, resourceOrScope: unknown): Promise<unknown> {
    const sessionKey = this.storedLocationKeyFor(resourceOrScope);

    if (this.isNavigationalFormat()) {
      return await this.session.delete(sessionKey);
    } else {
      return await this.session.get(sessionKey);
    }
  },

  async storeLocationFor(
    this: Host,
    resourceOrScope: unknown,
    location: string | null,
  ): Promise<void> {
    const sessionKey = this.storedLocationKeyFor(resourceOrScope);

    const path = this.extractPathFromLocation(location);
    if (path != null) await this.session.set(sessionKey, path);
  },

  /** @internal */
  parseUri(this: Host, location: string | null): Uri | null {
    try {
      return location != null ? URI.parse(location) : null;
    } catch (e) {
      if (e instanceof InvalidURIError) return null;
      throw e;
    }
  },

  /** @internal */
  storedLocationKeyFor(this: Host, resourceOrScope: unknown): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    return `${scope}_return_to`;
  },

  /** @internal */
  extractPathFromLocation(this: Host, location: string | null): string | null | undefined {
    const uri = this.parseUri(location);

    if (uri != null && uri.path != null) {
      let path = this.removeDomainFromUri(uri);
      path = this.addFragmentBackToPath(uri, path);

      return path;
    }
  },

  /** @internal */
  removeDomainFromUri(this: Host, uri: Uri): string {
    return [uri.path!.replace(/^\/+/, "/"), uri.query].filter((part) => part != null).join("?");
  },

  /** @internal */
  addFragmentBackToPath(this: Host, uri: Uri, path: string): string {
    return [path, uri.fragment].filter((part) => part != null).join("#");
  },
};

Devise.Controllers.StoreLocation = StoreLocation;
