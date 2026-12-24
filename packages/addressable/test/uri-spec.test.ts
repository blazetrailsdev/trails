import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { rbInspect, rbObjClassname, rbObjId } from "@blazetrails/ruby-compat/object";
import { sprintf } from "@blazetrails/ruby-compat/kernel-format";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { Psych } from "@blazetrails/ruby-compat/psych";
import { beforeEach, describe, expect, it } from "vitest";
import { URI } from "../lib/uri.js";

let uri: URI;

function invalidURIError(message: RegExp): Error {
  return expect.objectContaining({
    constructor: URI.InvalidURIError,
    message: expect.stringMatching(message),
  });
}

class SuperString {
  private string: string;

  constructor(string: unknown) {
    this.string = String(string);
  }

  toStr(): string {
    return this.string;
  }
}

describe("when created with a non-numeric port number", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ port: "bogus" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with a invalid encoded port number", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ port: "%eb" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with a port number with a line break", () => {
  it('should raise an error for "8080\\n"', () => {
    expect(() => {
      new URI({ host: "example.com", port: "8080\n" });
    }).toThrow(URI.InvalidURIError);
  });

  it('should raise an error for "\\n8080"', () => {
    expect(() => {
      new URI({ host: "example.com", port: "\n8080" });
    }).toThrow(URI.InvalidURIError);
  });

  it('should raise an error for "80\\nx"', () => {
    expect(() => {
      new URI({ host: "example.com", port: "80\nx" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when assigned a port number with a line break", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com:8080/")!;
  });

  it("should still accept a port number without one", () => {
    uri.port = "81";
    expect(uri.port).toBe(81);
  });

  it('should raise an error for "81\\n"', () => {
    expect(() => {
      uri.port = "81\n";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "\\n81"', () => {
    expect(() => {
      uri.port = "\n81";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "81\\nx"', () => {
    expect(() => {
      uri.port = "81\nx";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "x\\n81"', () => {
    expect(() => {
      uri.port = "x\n81";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for ":\\n81"', () => {
    expect(() => {
      uri.port = ":\n81";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "81\\r\\n"', () => {
    expect(() => {
      uri.port = "81\r\n";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "%0A81"', () => {
    expect(() => {
      uri.port = "%0A81";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });
});

describe("when created with a scheme but no hierarchical segment", () => {
  it("should raise an error", () => {
    expect(() => {
      URI.parse("http:");
    }).toThrow(URI.InvalidURIError);
  });
});

describe("quote handling", () => {
  describe("in host name", () => {
    it("should raise an error for single quote", () => {
      expect(() => {
        URI.parse('http://local"host/');
      }).toThrow(URI.InvalidURIError);
    });
  });
});

describe("newline normalization", () => {
  it("should not accept newlines in scheme", () => {
    expect(() => {
      URI.parse("ht%0atp://localhost/");
    }).toThrow(URI.InvalidURIError);
  });

  it("should not accept newline in hostname", () => {
    uri = URI.parse("http://localhost/")!;
    expect(() => {
      uri.host = "local\nhost";
    }).toThrow(URI.InvalidURIError);
  });

  it("should not unescape newline in path", () => {
    const uri = URI.parse("http://localhost/%0a")!.normalize();
    expect(uri.toString()).toBe("http://localhost/%0A");
  });

  it("should not unescape newline in hostname", () => {
    const uri = URI.parse("http://local%0ahost/")!.normalize();
    expect(uri.toString()).toBe("http://local%0Ahost/");
  });

  it("should not unescape newline in username", () => {
    const uri = URI.parse("http://foo%0abar@localhost/")!.normalize();
    expect(uri.toString()).toBe("http://foo%0Abar@localhost/");
  });

  it("should not unescape newline in username", () => {
    const uri = URI.parse("http://example:foo%0abar@example/")!.normalize();
    expect(uri.toString()).toBe("http://example:foo%0Abar@example/");
  });
});

describe("when created with ambiguous path", () => {
  it("should raise an error", () => {
    expect(() => {
      URI.parse("::http");
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with an invalid host", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ host: "<invalid>" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with a host consisting of sub-delims characters", () => {
  it("should not raise an error", () => {
    expect(() => {
      new URI({ host: URI.CharacterClasses.SUB_DELIMS.replace(/\\/g, "") });
    }).not.toThrow();
  });
});

describe("when created with a host consisting of unreserved characters", () => {
  it("should not raise an error", () => {
    expect(() => {
      new URI({ host: URI.CharacterClasses.UNRESERVED.replace(/\\/g, "") });
    }).not.toThrow();
  });
});

describe("when created from nil components", () => {
  beforeEach(() => {
    uri = new URI();
  });

  it("should have an empty path", () => {
    expect(uri.path).toBe("");
  });

  it("should be an empty uri", () => {
    expect(uri.toString()).toBe("");
  });

  it("should raise an error if the scheme is set to whitespace", () => {
    expect(() => {
      uri.scheme = "\t \n";
    }).toThrow(invalidURIError(/'\t \n'/));
  });

  it("should raise an error if the scheme is set to all digits", () => {
    expect(() => {
      uri.scheme = "123";
    }).toThrow(invalidURIError(/'123'/));
  });

  it("should raise an error if the scheme begins with a digit", () => {
    expect(() => {
      uri.scheme = "1scheme";
    }).toThrow(invalidURIError(/'1scheme'/));
  });

  it("should raise an error if the scheme begins with a plus", () => {
    expect(() => {
      uri.scheme = "+scheme";
    }).toThrow(invalidURIError(/'\+scheme'/));
  });

  it("should raise an error if the scheme begins with a dot", () => {
    expect(() => {
      uri.scheme = ".scheme";
    }).toThrow(invalidURIError(/'\.scheme'/));
  });

  it("should raise an error if the scheme begins with a dash", () => {
    expect(() => {
      uri.scheme = "-scheme";
    }).toThrow(invalidURIError(/'-scheme'/));
  });

  it("should raise an error if the scheme contains an illegal character", () => {
    expect(() => {
      uri.scheme = "scheme!";
    }).toThrow(invalidURIError(/'scheme!'/));
  });

  it("should raise an error if the scheme contains whitespace", () => {
    expect(() => {
      uri.scheme = "sch eme";
    }).toThrow(invalidURIError(/'sch eme'/));
  });

  it("should raise an error if the scheme contains a newline", () => {
    expect(() => {
      uri.scheme = "sch\neme";
    }).toThrow(URI.InvalidURIError);
  });

  for (const value of [true, false]) {
    for (const uri of ["", "/path", "http://example.com/path?q#f"]) {
      it(`should raise a TypeError when the scheme of '${uri}' is set to ${value}`, () => {
        const target = URI.parse(uri)!;
        expect(() => {
          target.scheme = value as unknown as string;
        }).toThrow(
          expect.objectContaining({
            constructor: TypeError,
            message: `Can't convert ${rbObjClassname(value)} into String.`,
          }),
        );
        expect(target.toString()).toBe(uri);
      });
    }
  }

  it("should raise an error if set into an invalid state", () => {
    expect(() => {
      uri.user = "user";
    }).toThrow(URI.InvalidURIError);
  });

  it("should raise an error if set into an invalid state", () => {
    expect(() => {
      uri.password = "pass";
    }).toThrow(URI.InvalidURIError);
  });

  it("should raise an error if set into an invalid state", () => {
    expect(() => {
      uri.scheme = "http";
      uri.fragment = "fragment";
    }).toThrow(URI.InvalidURIError);
  });

  it("should raise an error if set into an invalid state", () => {
    expect(() => {
      uri.fragment = "fragment";
      uri.scheme = "http";
    }).toThrow(URI.InvalidURIError);
  });

  it("should have a nil site value", () => {
    expect(uri.site).toBe(null);
  });
});

describe("when initialized from individual components", () => {
  beforeEach(() => {
    uri = new URI({
      scheme: "http",
      user: "user",
      password: "password",
      host: "example.com",
      port: 8080,
      path: "/path",
      query: "query=value",
      fragment: "fragment",
    });
  });

  it("returns 'http' for #scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("returns 'http' for #normalized_scheme", () => {
    expect(uri.normalizedScheme()).toBe("http");
  });

  it("returns 'user' for #user", () => {
    expect(uri.user).toBe("user");
  });

  it("returns 'password' for #password", () => {
    expect(uri.password).toBe("password");
  });

  it("returns 'user:password' for #userinfo", () => {
    expect(uri.userinfo).toBe("user:password");
  });

  it("returns 'example.com' for #host", () => {
    expect(uri.host).toBe("example.com");
  });

  it("returns 'user:password@example.com:8080' for #authority", () => {
    expect(uri.authority).toBe("user:password@example.com:8080");
  });

  it("returns 8080 for #port", () => {
    expect(uri.port).toBe(8080);
  });

  it("returns '/path' for #path", () => {
    expect(uri.path).toBe("/path");
  });

  it("returns 'query=value' for #query", () => {
    expect(uri.query).toBe("query=value");
  });

  it("returns 'fragment' for #fragment", () => {
    expect(uri.fragment).toBe("fragment");
  });

  it("returns #hash", () => {
    expect(uri.hash()).not.toBeNull();
  });

  it("returns #to_s", () => {
    expect(uri.toString()).toBe("http://user:password@example.com:8080/path?query=value#fragment");
  });

  it("returns 'user' for #normalized_user", () => {
    expect(uri.normalizedUser()).toBe("user");
  });

  it("returns 'password' for #normalized_password", () => {
    expect(uri.normalizedPassword()).toBe("password");
  });

  it("returns 'user:password' for #normalized_userinfo", () => {
    expect(uri.normalizedUserinfo()).toBe("user:password");
  });

  it("returns 'example.com' for #normalized_host", () => {
    expect(uri.normalizedHost()).toBe("example.com");
  });

  it("returns 'user:password@example.com:8080' for #normalized_authority", () => {
    expect(uri.normalizedAuthority()).toBe("user:password@example.com:8080");
  });

  it("returns 8080 for #normalized_port", () => {
    expect(uri.normalizedPort()).toBe(8080);
  });

  it("returns 'http://user:password@example.com:8080' for #normalized_site", () => {
    expect(uri.normalizedSite()).toBe("http://user:password@example.com:8080");
  });

  it("returns '/path' for #normalized_path", () => {
    expect(uri.normalizedPath()).toBe("/path");
  });

  it("returns 'query=value' for #normalized_query", () => {
    expect(uri.normalizedQuery()).toBe("query=value");
  });

  it("returns 'fragment' for #normalized_fragment", () => {
    expect(uri.normalizedFragment()).toBe("fragment");
  });

  it("should allow destructive operations", () => {
    expect(() => uri.normalizeBang()).not.toThrow();
  });

  it("returns 'http://user:password@example.com:8080' for #site", () => {
    expect(uri.site).toBe("http://user:password@example.com:8080");
  });
});

describe("when initialized from frozen individual components", () => {
  beforeEach(() => {
    uri = new URI({
      scheme: "http",
      user: "user",
      password: "password",
      host: "example.com",
      port: "8080",
      path: "/path",
      query: "query=value",
      fragment: "fragment",
    });
  });

  it("returns 'http' for #scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("returns 'http' for #normalized_scheme", () => {
    expect(uri.normalizedScheme()).toBe("http");
  });

  it("returns 'user' for #user", () => {
    expect(uri.user).toBe("user");
  });

  it("returns 'password' for #password", () => {
    expect(uri.password).toBe("password");
  });

  it("returns 'user:password' for #userinfo", () => {
    expect(uri.userinfo).toBe("user:password");
  });

  it("returns 'example.com' for #host", () => {
    expect(uri.host).toBe("example.com");
  });

  it("returns 'user:password@example.com:8080' for #authority", () => {
    expect(uri.authority).toBe("user:password@example.com:8080");
  });

  it("returns 8080 for #port", () => {
    expect(uri.port).toBe(8080);
  });

  it("returns '/path' for #path", () => {
    expect(uri.path).toBe("/path");
  });

  it("returns 'query=value' for #query", () => {
    expect(uri.query).toBe("query=value");
  });

  it("returns 'fragment' for #fragment", () => {
    expect(uri.fragment).toBe("fragment");
  });

  it("returns #hash", () => {
    expect(uri.hash()).not.toBeNull();
  });

  it("returns #to_s", () => {
    expect(uri.toString()).toBe("http://user:password@example.com:8080/path?query=value#fragment");
  });

  it("returns 'user' for #normalized_user", () => {
    expect(uri.normalizedUser()).toBe("user");
  });

  it("returns 'password' for #normalized_password", () => {
    expect(uri.normalizedPassword()).toBe("password");
  });

  it("returns 'user:password' for #normalized_userinfo", () => {
    expect(uri.normalizedUserinfo()).toBe("user:password");
  });

  it("returns 'example.com' for #normalized_host", () => {
    expect(uri.normalizedHost()).toBe("example.com");
  });

  it("returns 'user:password@example.com:8080' for #normalized_authority", () => {
    expect(uri.normalizedAuthority()).toBe("user:password@example.com:8080");
  });

  it("returns 8080 for #normalized_port", () => {
    expect(uri.normalizedPort()).toBe(8080);
  });

  it("returns 'http://user:password@example.com:8080' for #site", () => {
    expect(uri.site).toBe("http://user:password@example.com:8080");
  });

  it("returns 'http://user:password@example.com:8080' for #normalized_site", () => {
    expect(uri.normalizedSite()).toBe("http://user:password@example.com:8080");
  });

  it("returns '/path' for #normalized_path", () => {
    expect(uri.normalizedPath()).toBe("/path");
  });

  it("returns 'query=value' for #normalized_query", () => {
    expect(uri.normalizedQuery()).toBe("query=value");
  });

  it("returns 'fragment' for #normalized_fragment", () => {
    expect(uri.normalizedFragment()).toBe("fragment");
  });

  it("should allow destructive operations", () => {
    expect(() => uri.normalizeBang()).not.toThrow();
  });
});

describe("when parsed from a frozen string", () => {
  beforeEach(() => {
    uri = URI.parse("http://user:password@example.com:8080/path?query=value#fragment")!;
  });

  it("returns 'http' for #scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("returns 'http' for #normalized_scheme", () => {
    expect(uri.normalizedScheme()).toBe("http");
  });

  it("returns 'user' for #user", () => {
    expect(uri.user).toBe("user");
  });

  it("returns 'password' for #password", () => {
    expect(uri.password).toBe("password");
  });

  it("returns 'user:password' for #userinfo", () => {
    expect(uri.userinfo).toBe("user:password");
  });

  it("returns 'example.com' for #host", () => {
    expect(uri.host).toBe("example.com");
  });

  it("returns 'user:password@example.com:8080' for #authority", () => {
    expect(uri.authority).toBe("user:password@example.com:8080");
  });

  it("returns 8080 for #port", () => {
    expect(uri.port).toBe(8080);
  });

  it("returns '/path' for #path", () => {
    expect(uri.path).toBe("/path");
  });

  it("returns 'query=value' for #query", () => {
    expect(uri.query).toBe("query=value");
  });

  it("returns 'fragment' for #fragment", () => {
    expect(uri.fragment).toBe("fragment");
  });

  it("returns #hash", () => {
    expect(uri.hash()).not.toBeNull();
  });

  it("returns #to_s", () => {
    expect(uri.toString()).toBe("http://user:password@example.com:8080/path?query=value#fragment");
  });

  it("returns 'user' for #normalized_user", () => {
    expect(uri.normalizedUser()).toBe("user");
  });

  it("returns 'password' for #normalized_password", () => {
    expect(uri.normalizedPassword()).toBe("password");
  });

  it("returns 'user:password' for #normalized_userinfo", () => {
    expect(uri.normalizedUserinfo()).toBe("user:password");
  });

  it("returns 'example.com' for #normalized_host", () => {
    expect(uri.normalizedHost()).toBe("example.com");
  });

  it("returns 'user:password@example.com:8080' for #normalized_authority", () => {
    expect(uri.normalizedAuthority()).toBe("user:password@example.com:8080");
  });

  it("returns 8080 for #normalized_port", () => {
    expect(uri.normalizedPort()).toBe(8080);
  });

  it("returns 'http://user:password@example.com:8080' for #site", () => {
    expect(uri.site).toBe("http://user:password@example.com:8080");
  });

  it("returns 'http://user:password@example.com:8080' for #normalized_site", () => {
    expect(uri.normalizedSite()).toBe("http://user:password@example.com:8080");
  });

  it("returns '/path' for #normalized_path", () => {
    expect(uri.normalizedPath()).toBe("/path");
  });

  it("returns 'query=value' for #normalized_query", () => {
    expect(uri.normalizedQuery()).toBe("query=value");
  });

  it("returns 'fragment' for #normalized_fragment", () => {
    expect(uri.normalizedFragment()).toBe("fragment");
  });

  it("should allow destructive operations", () => {
    expect(() => uri.normalizeBang()).not.toThrow();
  });
});

describe("when created from string components", () => {
  beforeEach(() => {
    uri = new URI({ scheme: "http", host: "example.com" });
  });

  it("should have a site value of 'http://example.com'", () => {
    expect(uri.site).toBe("http://example.com");
  });

  it("should be equal to the equivalent parsed URI", () => {
    expect(uri.equals(URI.parse("http://example.com"))).toBe(true);
  });
});

describe("when created with a nil host but non-nil authority components", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ user: "user", password: "pass", port: 80 });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with both an authority and a user", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ user: "user", authority: "user@example.com:80" });
    }).toThrow(ArgumentError);
  });
});

describe("when created with an authority and no port", () => {
  beforeEach(() => {
    uri = new URI({ authority: "user@example.com" });
  });

  it("should have a site value of '//user@example.com'", () => {
    expect(uri.site).toBe("//user@example.com");
  });
});

describe("when created with a host with trailing dots", () => {
  beforeEach(() => {
    uri = new URI({ authority: "example..." });
  });

  it("should have a stable normalized form", () => {
    expect(uri.normalize().normalize().normalize().host).toBe(uri.normalize().host);
  });
});

describe("when parsed with an internationalized host with trailing dots", () => {
  it("should drop a single trailing dot when normalized", () => {
    const uri = URI.parse("http://bücher.example./")!;
    expect(uri.normalize().toString()).toBe("http://xn--bcher-kva.example/");
  });
});

describe("when parsed with a host with characters nameprep maps to nothing", () => {
  it("should drop them when normalized", () => {
    const uri = URI.parse("http://in%C2%ADter%E2%80%8Bnal.example/")!;
    expect(uri.normalizedHost()).toBe("internal.example");
    expect(uri.equals(URI.parse("http://internal.example/"))).toBe(true);
  });

  for (const input of [
    "http://%E2%80%8B/",
    "http://%E2%80%8B.internal.example/",
    "http://%C2%AD%E2%80%8D/x",
  ]) {
    it(`should not normalize ${input} to an empty label`, () => {
      expect(URI.parse(input)!.normalize().toString()).toBe(input);
    });
  }
});

describe("when parsed with a host IDNA rejects", () => {
  for (const [input, host, inspected] of [
    ["http://%E2%80%8B.example/", "%E2%80%8B.example", '"http://%E2%80%8B.example/"'],
    ["http://​.example/", "%E2%80%8B.example", '"http://​.example/"'],
    [
      "http://b%C3%BCcher.%E2%80%8B.example/",
      "b%C3%BCcher.%E2%80%8B.example",
      '"http://b%C3%BCcher.%E2%80%8B.example/"',
    ],
    ["http://%E2%80%8B.EXAMPLE:8080/", "%E2%80%8B.example", '"http://%E2%80%8B.EXAMPLE:8080/"'],
    ["http://%e2%80%8b.Ä/", "%E2%80%8B.%C3%84", '"http://%e2%80%8b.Ä/"'],
  ]) {
    it(`keeps the host of ${inspected} pct-encoded`, () => {
      const uri = URI.parse(input)!;
      expect(uri.normalizedHost()).toBe(host);
      expect(uri.normalize().host).toBe(host);
    });

    it(`compares ${inspected} without raising`, () => {
      const uri = URI.parse(input)!;
      expect(uri.caseEquals(input)).toBe(true);
      expect(uri.caseEquals("http://example/")).toBe(false);
      expect(URI.parse("http://example/")!.caseEquals(input)).toBe(false);
      expect(uri.equals(URI.parse(uri.normalize().toString()))).toBe(true);
    });
  }
});

describe("when parsed with a host whose pct-encoded bytes aren't valid UTF-8", () => {
  it("still converts a host that is valid UTF-8", () => {
    const uri = URI.parse("http://%C3%A9.example/")!;
    expect(uri.normalizedHost()).toBe("xn--9ca.example");
  });
});

describe("when created with a host with a backslash", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ authority: "example\\example" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with a host with a slash", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ authority: "example/example" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with a host with a space", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ authority: "example example" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with both a userinfo and a user", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ user: "user", userinfo: "user:pass" });
    }).toThrow(ArgumentError);
  });
});

describe("when created with a path that hasn't been prefixed with a '/' but a host specified", () => {
  beforeEach(() => {
    uri = new URI({ scheme: "http", host: "example.com", path: "path" });
  });

  it("should prefix a '/' to the path", () => {
    expect(uri.equals(URI.parse("http://example.com/path"))).toBe(true);
  });

  it("should have a site value of 'http://example.com'", () => {
    expect(uri.site).toBe("http://example.com");
  });
});

describe("when created with a path that hasn't been prefixed with a '/' but no host specified", () => {
  beforeEach(() => {
    uri = new URI({ scheme: "http", path: "path" });
  });

  it("should not prefix a '/' to the path", () => {
    expect(uri.equals(URI.parse("http:path"))).toBe(true);
  });

  it("should have a site value of 'http:'", () => {
    expect(uri.site).toBe("http:");
  });
});

describe("when parsed from an Addressable::URI object", () => {
  it("should not have unexpected side-effects", () => {
    const originalUri = URI.parse("http://example.com/")!;
    const newUri = URI.parse(originalUri)!;
    newUri.host = "www.example.com";
    expect(newUri.host).toBe("www.example.com");
    expect(newUri.toString()).toBe("http://www.example.com/");
    expect(originalUri.host).toBe("example.com");
    expect(originalUri.toString()).toBe("http://example.com/");
  });
});

describe("when parsed from ''", () => {
  beforeEach(() => {
    uri = URI.parse("")!;
  });

  it("should have no scheme", () => {
    expect(uri.scheme).toBe(null);
  });

  it("should not be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should have a path of ''", () => {
    expect(uri.path).toBe("");
  });

  it("should have a request URI of '/'", () => {
    expect(uri.requestUri).toBe("/");
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });

  it("should be considered relative", () => {
    expect(uri.isRelative()).toBeTruthy();
  });
});

describe("when parsed from 'ftp://ftp.is.co.za/rfc/rfc1808.txt'", () => {
  beforeEach(() => {
    uri = URI.parse("ftp://ftp.is.co.za/rfc/rfc1808.txt")!;
  });

  it("should use the 'ftp' scheme", () => {
    expect(uri.scheme).toBe("ftp");
  });

  it("should be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeTruthy();
  });

  it("should have a host of 'ftp.is.co.za'", () => {
    expect(uri.host).toBe("ftp.is.co.za");
  });

  it("should have a path of '/rfc/rfc1808.txt'", () => {
    expect(uri.path).toBe("/rfc/rfc1808.txt");
  });

  it("should not have a request URI", () => {
    expect(uri.requestUri).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'http://www.ietf.org/rfc/rfc2396.txt'", () => {
  beforeEach(() => {
    uri = URI.parse("http://www.ietf.org/rfc/rfc2396.txt")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeTruthy();
  });

  it("should have a host of 'www.ietf.org'", () => {
    expect(uri.host).toBe("www.ietf.org");
  });

  it("should have a path of '/rfc/rfc2396.txt'", () => {
    expect(uri.path).toBe("/rfc/rfc2396.txt");
  });

  it("should have a request URI of '/rfc/rfc2396.txt'", () => {
    expect(uri.requestUri).toBe("/rfc/rfc2396.txt");
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'ldap://[2001:db8::7]/c=GB?objectClass?one'", () => {
  beforeEach(() => {
    uri = URI.parse("ldap://[2001:db8::7]/c=GB?objectClass?one")!;
  });

  it("should use the 'ldap' scheme", () => {
    expect(uri.scheme).toBe("ldap");
  });

  it("should be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeTruthy();
  });

  it("should have a host of '[2001:db8::7]'", () => {
    expect(uri.host).toBe("[2001:db8::7]");
  });

  it("should have a path of '/c=GB'", () => {
    expect(uri.path).toBe("/c=GB");
  });

  it("should have a query of 'objectClass?one'", () => {
    expect(uri.query).toBe("objectClass?one");
  });

  it("should not have a request URI", () => {
    expect(uri.requestUri).toBe(null);
  });

  it("should not allow request URI assignment", () => {
    expect(() => {
      uri.requestUri = "/";
    }).toThrow(URI.InvalidURIError);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'mailto:John.Doe@example.com'", () => {
  beforeEach(() => {
    uri = URI.parse("mailto:John.Doe@example.com")!;
  });

  it("should use the 'mailto' scheme", () => {
    expect(uri.scheme).toBe("mailto");
  });

  it("should not be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should have a path of 'John.Doe@example.com'", () => {
    expect(uri.path).toBe("John.Doe@example.com");
  });

  it("should not have a request URI", () => {
    expect(uri.requestUri).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'mailto:?to=addr1@an.example,addr2@an.example'", () => {
  beforeEach(() => {
    uri = URI.parse("mailto:?to=addr1@an.example,addr2@an.example")!;
  });

  it("should use the 'mailto' scheme", () => {
    expect(uri.scheme).toBe("mailto");
  });

  it("should not be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should have a path of ''", () => {
    expect(uri.path).toBe("");
  });

  it("should not have a request URI", () => {
    expect(uri.requestUri).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'news:comp.infosystems.www.servers.unix'", () => {
  beforeEach(() => {
    uri = URI.parse("news:comp.infosystems.www.servers.unix")!;
  });

  it("should use the 'news' scheme", () => {
    expect(uri.scheme).toBe("news");
  });

  it("should not be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should have a path of 'comp.infosystems.www.servers.unix'", () => {
    expect(uri.path).toBe("comp.infosystems.www.servers.unix");
  });

  it("should not have a request URI", () => {
    expect(uri.requestUri).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'tel:+1-816-555-1212'", () => {
  beforeEach(() => {
    uri = URI.parse("tel:+1-816-555-1212")!;
  });

  it("should use the 'tel' scheme", () => {
    expect(uri.scheme).toBe("tel");
  });

  it("should not be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should have a path of '+1-816-555-1212'", () => {
    expect(uri.path).toBe("+1-816-555-1212");
  });

  it("should not have a request URI", () => {
    expect(uri.requestUri).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'telnet://192.0.2.16:80/'", () => {
  beforeEach(() => {
    uri = URI.parse("telnet://192.0.2.16:80/")!;
  });

  it("should use the 'telnet' scheme", () => {
    expect(uri.scheme).toBe("telnet");
  });

  it("should have a host of '192.0.2.16'", () => {
    expect(uri.host).toBe("192.0.2.16");
  });

  it("should have a port of 80", () => {
    expect(uri.port).toBe(80);
  });

  it("should be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeTruthy();
  });

  it("should have a path of '/'", () => {
    expect(uri.path).toBe("/");
  });

  it("should not have a request URI", () => {
    expect(uri.requestUri).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'urn:oasis:names:specification:docbook:dtd:xml:4.1.2'", () => {
  beforeEach(() => {
    uri = URI.parse("urn:oasis:names:specification:docbook:dtd:xml:4.1.2")!;
  });

  it("should use the 'urn' scheme", () => {
    expect(uri.scheme).toBe("urn");
  });

  it("should not be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should have a path of 'oasis:names:specification:docbook:dtd:xml:4.1.2'", () => {
    expect(uri.path).toBe("oasis:names:specification:docbook:dtd:xml:4.1.2");
  });

  it("should not have a request URI", () => {
    expect(uri.requestUri).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'http://example.com'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com")!;
  });

  it("when inspected, should have the correct URI", () => {
    expect(uri.inspect()).toContain("http://example.com");
  });

  it("when inspected, should have the correct class name", () => {
    expect(uri.inspect()).toContain("Addressable::URI");
  });

  it("when inspected, should have the correct object id", () => {
    expect(uri.inspect()).toContain(sprintf("%#0x", rbObjId(uri)));
  });

  describe("when Addressable::URI has been sub-classed", () => {
    class CustomURIClass extends URI {}

    beforeEach(() => {
      uri = CustomURIClass.parse("http://example.com")!;
    });

    it("when inspected, should have the sub-classes name", () => {
      expect(uri.inspect()).toContain("CustomURIClass");
    });
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeTruthy();
  });

  it("should have an authority segment of 'example.com'", () => {
    expect(uri.authority).toBe("example.com");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should be considered ip-based", () => {
    expect(uri.isIpBased()).toBeTruthy();
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should not have a specified port", () => {
    expect(uri.port).toBe(null);
  });

  it("should have an empty path", () => {
    expect(uri.path).toBe("");
  });

  it("should have no query string", () => {
    expect(uri.query).toBe(null);
    expect(uri.queryValues()).toBe(null);
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });

  it("should have the correct username after assignment", () => {
    uri.user = "newuser";
    expect(uri.user).toBe("newuser");
    expect(uri.password).toBe(null);
    expect(uri.toString()).toBe("http://newuser@example.com");
  });

  it("should have the correct password after assignment", () => {
    uri.password = "newpass";
    expect(uri.password).toBe("newpass");
    expect(uri.user).toBe("");
    expect(uri.toString()).toBe("http://:newpass@example.com");
  });

  it("should have the correct user/pass after repeated assignment", () => {
    uri.user = null;
    expect(uri.user).toBe(null);
    uri.password = "newpass";
    expect(uri.password).toBe("newpass");
    expect(uri.user).toBe("");
    expect(uri.toString()).toBe("http://:newpass@example.com");
    uri.user = "newuser";
    expect(uri.user).toBe("newuser");
    uri.password = null;
    expect(uri.password).toBe(null);
    expect(uri.toString()).toBe("http://newuser@example.com");
    uri.user = "newuser";
    expect(uri.user).toBe("newuser");
    uri.password = "";
    expect(uri.password).toBe("");
    expect(uri.toString()).toBe("http://newuser:@example.com");
    uri.password = "newpass";
    expect(uri.password).toBe("newpass");
    uri.user = null;
    expect(uri.user).toBe("");
    expect(uri.toString()).toBe("http://:newpass@example.com");
  });

  it("should have the correct user/pass after userinfo assignment", () => {
    uri.user = "newuser";
    expect(uri.user).toBe("newuser");
    uri.password = "newpass";
    expect(uri.password).toBe("newpass");
    uri.userinfo = null;
    expect(uri.userinfo).toBe(null);
    expect(uri.user).toBe(null);
    expect(uri.password).toBe(null);
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "http",
      user: null,
      password: null,
      host: "example.com",
      port: null,
      path: "",
      query: null,
      fragment: null,
    });
  });

  it("should have a request URI of '/'", () => {
    expect(uri.requestUri).toBe("/");
  });

  it("should have the same hash as http://example.com", () => {
    expect(uri.hash()).toBe(URI.parse("http://example.com")!.hash());
  });

  it("should have a different hash from http://EXAMPLE.com", () => {
    expect(uri.hash()).not.toBe(URI.parse("http://EXAMPLE.com")!.hash());
  });

  it("should not be exactly equal to 42", () => {
    expect(uri.eql(42)).toBe(false);
  });

  it("should not be equal to 42", () => {
    expect(uri.equals(42)).toBe(false);
  });

  it("should not be roughly equal to 42", () => {
    expect(uri.caseEquals(42)).toBe(false);
  });

  it("should be exactly equal to http://example.com", () => {
    expect(uri.eql(URI.parse("http://example.com"))).toBe(true);
  });

  it("should be roughly equal to http://example.com/", () => {
    expect(uri.caseEquals(URI.parse("http://example.com/"))).toBe(true);
  });

  it("should be roughly equal to the string 'http://example.com/'", () => {
    expect(uri.caseEquals("http://example.com/")).toBe(true);
  });

  it("should not be roughly equal to the string 'http://example.com:bogus/'", () => {
    expect(() => {
      expect(uri.caseEquals("http://example.com:bogus/")).toBe(false);
    }).not.toThrow();
  });

  it("should be equivalent to http://EXAMPLE.com", () => {
    expect(uri.equals(URI.parse("http://EXAMPLE.com"))).toBe(true);
  });

  it("should be equivalent to http://EXAMPLE.com:80/", () => {
    expect(uri.equals(URI.parse("http://EXAMPLE.com:80/"))).toBe(true);
  });

  it("should be equivalent to http://example.com/", () => {
    expect(uri.equals(URI.parse("http://example.com/"))).toBe(true);
  });

  it("should be equivalent to http://example.com:/", () => {
    expect(uri.equals(URI.parse("http://example.com:/"))).toBe(true);
  });

  it("should be equivalent to http://example.com:80/", () => {
    expect(uri.equals(URI.parse("http://example.com:80/"))).toBe(true);
  });

  it("should be equivalent to http://EXAMPLE.COM/", () => {
    expect(uri.equals(URI.parse("http://EXAMPLE.COM/"))).toBe(true);
  });

  it("should have the correct username after assignment", () => {
    uri.user = "user@123!";
    expect(uri.user).toBe("user@123!");
    expect(uri.normalizedUser()).toBe("user%40123%21");
    expect(uri.password).toBe(null);
    expect(uri.normalize().toString()).toBe("http://user%40123%21@example.com/");
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });

  it("should be considered absolute", () => {
    expect(uri.isAbsolute()).toBeTruthy();
  });

  it("should not be considered relative", () => {
    expect(uri.isRelative()).toBeFalsy();
  });
});

describe("when a setter raises an error", () => {
  const snapshot = (uri: URI) => {
    const components = [
      "scheme",
      "user",
      "password",
      "userinfo",
      "host",
      "port",
      "authority",
      "path",
      "query",
      "fragment",
      "site",
    ] as const;
    const state: unknown[] = components.map((component) => uri[component]);
    state.push(uri.toString(), uri.normalize().toString(), uri.hash());
    return state;
  };

  for (const [uri, setter, value] of [
    ["http://example.com/", "host", "evil.example/@"],
    ["http://example.com", "host", null],
    ["http://user@example.com/", "host", null],
    ["http://example.com/", "authority", "exa mple.com"],
    ["http://example.com/", "site", "http://a b"],
    ["http://example.com/a", "scheme", "1http"],
    ["/path", "user", "alice"],
    ["/path", "password", "secret"],
    ["/path", "userinfo", "alice:secret"],
    ["/path", "port", 8080],
    ["/a", "path", "//b"],
    ["http://example.com/?q=1#f", "port", "bogus"],
  ] as const) {
    it(`should leave '${uri}' unchanged when ${setter}= ${rbInspect(value)} raises`, () => {
      const fresh = URI.parse(uri)!;
      const expected = snapshot(fresh);
      for (const warm of [false, true]) {
        const target = URI.parse(uri)!;
        if (warm) snapshot(target);
        expect(() => {
          (target as unknown as Record<string, unknown>)[setter] = value;
        }).toThrow(URI.InvalidURIError);
        expect(snapshot(target)).toEqual(expected);
        expect(target.equals(fresh)).toBe(true);
      }
    });
  }

  it("should keep the changes of setters that succeed", () => {
    const uri = URI.parse("http://example.com/")!;
    uri.host = "other.example";
    expect(() => {
      uri.port = "bogus";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("http://other.example/");
  });
});

describe("#request_uri", () => {
  it("percent-encodes line breaks and spaces", () => {
    const uri = URI.parse("http://example.com/a b?q=x\r\nX-Injected: 1")!;
    expect(uri.requestUri).toBe("/a%20b?q=x%0D%0AX-Injected:%201");
  });

  it("percent-encodes other control characters", () => {
    const uri = URI.parse("http://example.com/a\x00\tb?c\x1Fd\x7F")!;
    expect(uri.requestUri).toBe("/a%00%09b?c%1Fd%7F");
  });

  it("percent-encodes control characters set through the setters", () => {
    const uri = URI.parse("http://example.com/")!;
    uri.path = "/a\nb";
    uri.query = "x y";
    expect(uri.requestUri).toBe("/a%0Ab?x%20y");
  });

  it("leaves the path and query unchanged", () => {
    const uri = URI.parse("http://example.com/a b?q=x\r\ny")!;
    void uri.requestUri;
    expect(uri.path).toBe("/a b");
    expect(uri.query).toBe("q=x\r\ny");
  });

  it("leaves every other character as written", () => {
    const target =
      "/~user/%7euser/a/../b/./caf%C3%A9/caf\u00E9/cafe\u0301/a|b{c}^d" +
      '?ids[]=1&t=01%3A00&a=%2C+b&q=%zz&r="x"';
    const uri = URI.parse(`http://example.com${target}`)!;
    expect(uri.requestUri).toBe(target);
  });
});

describe("when parsed from 'HTTP://www.w3.org/pub/WWW/TheProject.html'", () => {
  beforeEach(() => {
    uri = URI.parse("HTTP://www.w3.org/pub/WWW/TheProject.html")!;
  });

  it("should have the correct request URI", () => {
    expect(uri.requestUri).toBe("/pub/WWW/TheProject.html");
  });

  it("should have the correct request URI after assignment", () => {
    uri.requestUri = "/pub/WWW/TheProject.html?";
    expect(uri.requestUri).toBe("/pub/WWW/TheProject.html?");
    expect(uri.path).toBe("/pub/WWW/TheProject.html");
    expect(uri.query).toBe("");
  });

  it("should have the correct request URI after assignment", () => {
    uri.requestUri = "/some/where/else.html";
    expect(uri.requestUri).toBe("/some/where/else.html");
    expect(uri.path).toBe("/some/where/else.html");
    expect(uri.query).toBe(null);
  });

  it("should have the correct request URI after assignment", () => {
    uri.requestUri = "/some/where/else.html?query?string";
    expect(uri.requestUri).toBe("/some/where/else.html?query?string");
    expect(uri.path).toBe("/some/where/else.html");
    expect(uri.query).toBe("query?string");
  });

  it("should have the correct request URI after assignment", () => {
    uri.requestUri = "?x=y";
    expect(uri.requestUri).toBe("/?x=y");
    expect(uri.path).toBe("/");
    expect(uri.query).toBe("x=y");
  });

  it("should raise an error if the site value is set to something bogus", () => {
    expect(() => {
      uri.site = 42 as never;
    }).toThrow(TypeError);
  });

  it("should raise an error if the request URI is set to something bogus", () => {
    expect(() => {
      uri.requestUri = 42 as never;
    }).toThrow(TypeError);
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "HTTP",
      user: null,
      password: null,
      host: "www.w3.org",
      port: null,
      path: "/pub/WWW/TheProject.html",
      query: null,
      fragment: null,
    });
  });
});

describe("when parsing IPv6 addresses", () => {
  it("should not raise an error for 'http://[3ffe:1900:4545:3:200:f8ff:fe21:67cf]/'", () => {
    URI.parse("http://[3ffe:1900:4545:3:200:f8ff:fe21:67cf]/")!;
  });

  it("should not raise an error for 'http://[fe80:0:0:0:200:f8ff:fe21:67cf]/'", () => {
    URI.parse("http://[fe80:0:0:0:200:f8ff:fe21:67cf]/")!;
  });

  it("should not raise an error for 'http://[fe80::200:f8ff:fe21:67cf]/'", () => {
    URI.parse("http://[fe80::200:f8ff:fe21:67cf]/")!;
  });

  it("should not raise an error for 'http://[::1]/'", () => {
    URI.parse("http://[::1]/")!;
  });

  it("should not raise an error for 'http://[fe80::1]/'", () => {
    URI.parse("http://[fe80::1]/")!;
  });

  it("should raise an error for 'http://[<invalid>]/'", () => {
    expect(() => {
      URI.parse("http://[<invalid>]/")!;
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when assigning IPv6 address", () => {
  it("should not allow to set bare IPv6 address as host", () => {
    const uri = URI.parse("http://[::1]/")!;
    expect(() => {
      uri.host = "3ffe:1900:4545:3:200:f8ff:fe21:67cf";
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when parsing IPvFuture addresses", () => {
  it("should not raise an error for 'http://[v9.3ffe:1900:4545:3:200:f8ff:fe21:67cf]/'", () => {
    URI.parse("http://[v9.3ffe:1900:4545:3:200:f8ff:fe21:67cf]/")!;
  });

  it("should not raise an error for 'http://[vff.fe80:0:0:0:200:f8ff:fe21:67cf]/'", () => {
    URI.parse("http://[vff.fe80:0:0:0:200:f8ff:fe21:67cf]/")!;
  });

  it("should not raise an error for 'http://[v12.fe80::200:f8ff:fe21:67cf]/'", () => {
    URI.parse("http://[v12.fe80::200:f8ff:fe21:67cf]/")!;
  });

  it("should not raise an error for 'http://[va0.::1]/'", () => {
    URI.parse("http://[va0.::1]/")!;
  });

  it("should not raise an error for 'http://[v255.fe80::1]/'", () => {
    URI.parse("http://[v255.fe80::1]/")!;
  });

  it("should raise an error for 'http://[v0.<invalid>]/'", () => {
    expect(() => {
      URI.parse("http://[v0.<invalid>]/")!;
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when parsing a host in brackets", () => {
  it("raises when parsing a URI whose host is a name in brackets", () => {
    expect(() => {
      URI.parse("http://[localhost]:8080/path")!;
    }).toThrow(invalidURIError(/\[localhost\]/));
  });

  it("raises when setting the host to a name in brackets, and leaves the URI unchanged", () => {
    const uri = URI.parse("http://example.com/")!;
    expect(() => {
      uri.host = "[127.0.0.1]";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("http://example.com/");
  });

  it("raises when setting the authority to one with a name in brackets", () => {
    const uri = URI.parse("http://example.com/")!;
    expect(() => {
      uri.authority = "user@[127.0.0.1]:8080";
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [127.0.0.1], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[127.0.0.1]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [localhost], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[localhost]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [example.com], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[example.com]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [127.1], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[127.1]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [2130706433], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[2130706433]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [0x7f.1], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[0x7f.1]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [1:2:3:4:5:6:7], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[1:2:3:4:5:6:7]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [1:2:3:4:5:6:7:8:9], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[1:2:3:4:5:6:7:8:9]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [1:2:3:4:5:6:7:8::], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[1:2:3:4:5:6:7:8::]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [::1:2:3:4:5:6:7:8], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[::1:2:3:4:5:6:7:8]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [1::2::3], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[1::2::3]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [:::], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[:::]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [:1], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[:1]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [1:], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[1:]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [1:::2], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[1:::2]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [12345::], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[12345::]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [::g], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[::g]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [::1.2.3], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[::1.2.3]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [::1.2.3.256], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[::1.2.3.256]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [::01.2.3.4], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[::01.2.3.4]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [1.2.3.4::], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[1.2.3.4::]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [1:2:3:4:5:6:7:1.2.3.4], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[1:2:3:4:5:6:7:1.2.3.4]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [::1.2.3.4:1], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[::1.2.3.4:1]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [v.x], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[v.x]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [v1.], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[v1.]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [v1x], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[v1x]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [vg.x], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[vg.x]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [v1.x/y], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[v1.x/y]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [v1.%41], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[v1.%41]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for [fe80::1%25en0], which isn't an IP literal", () => {
    expect(() => {
      URI.parse("http://[fe80::1%25en0]/");
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for brackets that don't enclose the whole host, as in example[.]com", () => {
    expect(() => {
      new URI({ scheme: "http", host: "example[.]com" });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for brackets that don't enclose the whole host, as in [::1]x", () => {
    expect(() => {
      new URI({ scheme: "http", host: "[::1]x" });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for brackets that don't enclose the whole host, as in x[::1]", () => {
    expect(() => {
      new URI({ scheme: "http", host: "x[::1]" });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for brackets that don't enclose the whole host, as in [::1", () => {
    expect(() => {
      new URI({ scheme: "http", host: "[::1" });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for brackets that don't enclose the whole host, as in ::1]", () => {
    expect(() => {
      new URI({ scheme: "http", host: "::1]" });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for brackets that don't enclose the whole host, as in [[::1]]", () => {
    expect(() => {
      new URI({ scheme: "http", host: "[[::1]]" });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for brackets that don't enclose the whole host, as in [::1][::2]", () => {
    expect(() => {
      new URI({ scheme: "http", host: "[::1][::2]" });
    }).toThrow(URI.InvalidURIError);
  });

  it("still normalizes an IPv6 host", () => {
    const uri = URI.parse("HTTP://[FE80::A]:80/")!;
    expect(uri.normalize().toString()).toBe("http://[fe80::a]/");
  });
});

describe("when parsed from 'http://example.com/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/")!;
  });

  it("should have the correct username after assignment", () => {
    uri.user = null;
    expect(uri.user).toBe(null);
    expect(uri.password).toBe(null);
    expect(uri.toString()).toBe("http://example.com/");
  });

  it("should have the correct password after assignment", () => {
    uri.password = null;
    expect(uri.password).toBe(null);
    expect(uri.user).toBe(null);
    expect(uri.toString()).toBe("http://example.com/");
  });

  it("should have a request URI of '/'", () => {
    expect(uri.requestUri).toBe("/");
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "http",
      user: null,
      password: null,
      host: "example.com",
      port: null,
      path: "/",
      query: null,
      fragment: null,
    });
  });

  it("should have the same hash as its duplicate", () => {
    expect(uri.hash()).toBe(uri.dup().hash());
  });

  it("should have a different hash from its equivalent String value", () => {
    expect(uri.hash()).not.toBe(rbHash(uri.toString()));
  });

  it("should have the same hash as an equal URI", () => {
    expect(uri.hash()).toBe(URI.parse("http://example.com/")!.hash());
  });

  it("should have the same hash as http://example.com/", () => {
    expect(uri.hash()).toBe(URI.parse("http://example.com/")!.hash());
  });

  it("should have the same hash as http://example.com after assignment", () => {
    uri.path = "";
    expect(uri.hash()).toBe(URI.parse("http://example.com")!.hash());
  });

  it("should have the same hash as http://example.com/? after assignment", () => {
    uri.query = "";
    expect(uri.hash()).toBe(URI.parse("http://example.com/?")!.hash());
  });

  it("should have the same hash as http://example.com/? after assignment", () => {
    uri.setQueryValues({});
    expect(uri.hash()).toBe(URI.parse("http://example.com/?")!.hash());
  });

  it("should have the same hash as http://example.com/# after assignment", () => {
    uri.fragment = "";
    expect(uri.hash()).toBe(URI.parse("http://example.com/#")!.hash());
  });

  it("should have a different hash from http://example.com", () => {
    expect(uri.hash()).not.toBe(URI.parse("http://example.com")!.hash());
  });

  it("should be equivalent to http://example.com", () => {
    expect(uri.equals(URI.parse("http://example.com"))).toBe(true);
  });

  it("should be equivalent to HTTP://example.com/", () => {
    expect(uri.equals(URI.parse("HTTP://example.com/"))).toBe(true);
  });

  it("should be equivalent to http://example.com:/", () => {
    expect(uri.equals(URI.parse("http://example.com:/"))).toBe(true);
  });

  it("should be equivalent to http://example.com:80/", () => {
    expect(uri.equals(URI.parse("http://example.com:80/"))).toBe(true);
  });

  it("should be equivalent to http://Example.com/", () => {
    expect(uri.equals(URI.parse("http://Example.com/"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });

  it("should be equivalent to http://EXAMPLE.com", () => {
    expect(uri.equals(URI.parse("http://EXAMPLE.com"))).toBe(true);
  });

  it("should be equivalent to http://EXAMPLE.com:80/", () => {
    expect(uri.equals(URI.parse("http://EXAMPLE.com:80/"))).toBe(true);
  });
});

describe("when parsed from 'http://example.com?#'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com?#")!;
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "http",
      user: null,
      password: null,
      host: "example.com",
      port: null,
      path: "",
      query: "",
      fragment: "",
    });
  });

  it("should have a request URI of '/?'", () => {
    expect(uri.requestUri).toBe("/?");
  });

  it("should normalize to 'http://example.com/'", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/");
  });
});

describe("when parsed from 'http://@example.com/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://@example.com/")!;
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "http",
      user: "",
      password: null,
      host: "example.com",
      port: null,
      path: "/",
      query: null,
      fragment: null,
    });
  });

  it("should be equivalent to http://example.com", () => {
    expect(uri.equals(URI.parse("http://example.com"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });
});

describe("when parsed from 'http://example.com./'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com./")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should be equivalent to http://example.com", () => {
    expect(uri.equals(URI.parse("http://example.com"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });
});

describe("when parsed from 'http://:@example.com/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://:@example.com/")!;
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "http",
      user: "",
      password: "",
      host: "example.com",
      port: null,
      path: "/",
      query: null,
      fragment: null,
    });
  });

  it("should be equivalent to http://example.com", () => {
    expect(uri.equals(URI.parse("http://example.com"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });
});

describe("when parsed from 'HTTP://EXAMPLE.COM/'", () => {
  beforeEach(() => {
    uri = URI.parse("HTTP://EXAMPLE.COM/")!;
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "HTTP",
      user: null,
      password: null,
      host: "EXAMPLE.COM",
      port: null,
      path: "/",
      query: null,
      fragment: null,
    });
  });

  it("should be equivalent to http://example.com", () => {
    expect(uri.equals(URI.parse("http://example.com"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });
});

describe("when parsed from 'http://example.com/~smith/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/~smith/")!;
  });

  it("should be equivalent to http://example.com/%7Esmith/", () => {
    expect(uri.equals(URI.parse("http://example.com/%7Esmith/"))).toBe(true);
  });

  it("should be equivalent to http://example.com/%7esmith/", () => {
    expect(uri.equals(URI.parse("http://example.com/%7esmith/"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });
});

describe("when parsed from 'http://example.com/%E8'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/%E8")!;
  });

  it("should not raise an exception when normalized", () => {
    expect(() => {
      uri.normalize();
    }).not.toThrow();
  });
});

describe("when parsed from 'http://example.com/path%2Fsegment/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/path%2Fsegment/")!;
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });

  it("should be equal to 'http://example.com/path%2Fsegment/'", () => {
    expect(uri.normalize().eql(URI.parse("http://example.com/path%2Fsegment/"))).toBeTruthy();
  });

  it("should not be equal to 'http://example.com/path/segment/'", () => {
    expect(uri.equals(URI.parse("http://example.com/path/segment/"))).not.toBe(true);
  });

  it("should not be equal to 'http://example.com/path/segment/'", () => {
    expect(uri.normalize().eql(URI.parse("http://example.com/path/segment/"))).toBeFalsy();
  });
});

describe("when parsed from 'http://example.com/?%F6'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?%F6")!;
  });

  it("should not raise an exception when normalized", () => {
    expect(() => {
      uri.normalize();
    }).not.toThrow();
  });
});

describe("when parsed from 'http://example.com/#%F6'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/#%F6")!;
  });

  it("should not raise an exception when normalized", () => {
    expect(() => {
      uri.normalize();
    }).not.toThrow();
  });
});

describe("when parsed from 'http://example.com/%C3%87'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/%C3%87")!;
  });

  it("should be equivalent to 'http://example.com/C%CC%A7'", () => {
    expect(uri.equals(URI.parse("http://example.com/C%CC%A7"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });
});

describe("when normalizing pct-encoded reserved characters", () => {
  it("doesn't decode a triplet twice when leaving characters encoded", () => {
    expect(URI.normalizeComponent("a%252Bb%2B", URI.CharacterClasses.QUERY, "+")).toBe(
      "a%252Bb%2B",
    );
  });

  it("leaves U+037E out of NFC with any character class", () => {
    expect(URI.normalizeComponent("a%CD%BEb", "a-z;")).toBe("a%CD%BEb");
    expect(URI.normalizeComponent("a%CD%BEb", "a-z;", "/")).toBe("a%CD%BEb");
    expect(URI.normalizeComponent("a\u037E%41", /[^a-zA-Z;%]/, "%")).toBe("a%CD%BEA");
  });

  it("treats an encoded slash as part of a path segment", () => {
    const uri = URI.parse("http://example.com/a%2Fb/../c")!;
    expect(uri.normalize().toString()).toBe("http://example.com/c");
  });

  it("encodes a literal colon in the first segment of a relative path", () => {
    const uri = new URI();
    uri.path = "a:b:c/d:e";
    expect(() => uri.toString()).toThrow(URI.InvalidURIError);
    expect(uri.normalizedPath()).toBe("a%3Ab%3Ac/d:e");
    expect(uri.normalize().toString()).toBe("a%3Ab%3Ac/d:e");
  });

  for (const input of ["./folder:2/readme.md", "../folder:2/readme.md"]) {
    it(`encodes a colon exposed by removing the dot segment from ${input}`, () => {
      const uri = URI.parse(input)!;
      expect(uri.normalizedPath()).toBe("folder%3A2/readme.md");
      expect(uri.normalize().toString()).toBe("folder%3A2/readme.md");
      expect(uri.normalizeBang().toString()).toBe("folder%3A2/readme.md");
    });
  }

  it("treats a character and its encoding as equal unless it's a delimiter", () => {
    expect(URI.parse("http://example.com/a%3Ab")!.equals(URI.parse("http://example.com/a:b"))).toBe(
      true,
    );
    expect(
      URI.parse("http://example.com/?a=%3D")!.equals(URI.parse("http://example.com/?a==")),
    ).toBe(true);
    expect(
      URI.parse("http://example.com/a%2Fb")!.equals(URI.parse("http://example.com/a/b")),
    ).not.toBe(true);
    expect(
      URI.parse("http://example.com/?a%3D=1")!.equals(URI.parse("http://example.com/?a==1")),
    ).not.toBe(true);
    expect(
      URI.parse("http://example.com/?a=1%262")!.equals(URI.parse("http://example.com/?a=1&2")),
    ).not.toBe(true);
    expect(
      URI.parse("http://example.com/?a=%2B")!.equals(URI.parse("http://example.com/?a=+")),
    ).not.toBe(true);
  });

  it("keeps the normalize character classes", () => {
    expect(URI.NormalizeCharacterClasses.PCHAR).toBeInstanceOf(RegExp);
    expect(URI.NormalizeCharacterClasses.FRAGMENT).toBeInstanceOf(RegExp);
    expect(URI.NormalizeCharacterClasses.QUERY).toBeInstanceOf(RegExp);
  });

  it("makes no reserved character with NFC", () => {
    const reserved = ":/?#[]@!$&'()*+,;=";
    const made: string[] = [];
    for (let c = 0x80; c <= 0x10ffff; c++) {
      if (c >= 0xd800 && c <= 0xdfff) continue;
      const character = String.fromCodePoint(c);
      const nfc = character.normalize("NFC");
      if (nfc === character) continue;
      if (reserved.includes(nfc)) made.push(character);
    }
    expect(made).not.toHaveLength(0);
    for (const c of made) {
      const encoded = Array.from(new TextEncoder().encode(c), (byte) =>
        sprintf("%%%02X", byte),
      ).join("");
      const uri = URI.parse(`http://example.com/a${c}?b${c}#c${c}`)!;
      expect(uri.normalize().toString()).toBe(
        `http://example.com/a${encoded}?b${encoded}#c${encoded}`,
      );
    }
  });
});

describe("when parsed from 'http://example.com/?q=string'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q=string")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have an authority segment of 'example.com'", () => {
    expect(uri.authority).toBe("example.com");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should have a path of '/'", () => {
    expect(uri.path).toBe("/");
  });

  it("should have a query string of 'q=string'", () => {
    expect(uri.query).toBe("q=string");
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });

  it("should be considered absolute", () => {
    expect(uri.isAbsolute()).toBeTruthy();
  });

  it("should not be considered relative", () => {
    expect(uri.isRelative()).toBeFalsy();
  });
});

describe("when parsed from 'http://example.com:80/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com:80/")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have an authority segment of 'example.com:80'", () => {
    expect(uri.authority).toBe("example.com:80");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should have explicit port 80", () => {
    expect(uri.port).toBe(80);
  });

  it("should have a path of '/'", () => {
    expect(uri.path).toBe("/");
  });

  it("should have no query string", () => {
    expect(uri.query).toBe(null);
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "http",
      user: null,
      password: null,
      host: "example.com",
      port: 80,
      path: "/",
      query: null,
      fragment: null,
    });
  });

  it("should be exactly equal to http://example.com:80/", () => {
    expect(uri.eql(URI.parse("http://example.com:80/"))).toBe(true);
  });

  it("should be roughly equal to http://example.com/", () => {
    expect(uri.caseEquals(URI.parse("http://example.com/"))).toBe(true);
  });

  it("should be roughly equal to the string 'http://example.com/'", () => {
    expect(uri.caseEquals("http://example.com/")).toBe(true);
  });

  it("should not be roughly equal to the string 'http://example.com:bogus/'", () => {
    expect(() => {
      expect(uri.caseEquals("http://example.com:bogus/")).toBe(false);
    }).not.toThrow();
  });

  it("should be equal to http://example.com/", () => {
    expect(uri.equals(URI.parse("http://example.com/"))).toBe(true);
  });

  it("should be equal to http://example.com:/", () => {
    expect(uri.equals(URI.parse("http://example.com:/"))).toBe(true);
  });

  it("should be equal to http://example.com:80/", () => {
    expect(uri.equals(URI.parse("http://example.com:80/"))).toBe(true);
  });

  it("should be equal to http://EXAMPLE.COM/", () => {
    expect(uri.equals(URI.parse("http://EXAMPLE.COM/"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });

  it("should be considered absolute", () => {
    expect(uri.isAbsolute()).toBeTruthy();
  });

  it("should not be considered relative", () => {
    expect(uri.isRelative()).toBeFalsy();
  });
});

describe("when parsed from 'http://example.com:8080/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com:8080/")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have an authority segment of 'example.com:8080'", () => {
    expect(uri.authority).toBe("example.com:8080");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should have explicit port 8080", () => {
    expect(uri.port).toBe(8080);
  });

  it("should have a path of '/'", () => {
    expect(uri.path).toBe("/");
  });

  it("should have no query string", () => {
    expect(uri.query).toBe(null);
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "http",
      user: null,
      password: null,
      host: "example.com",
      port: 8080,
      path: "/",
      query: null,
      fragment: null,
    });
  });

  it("should be exactly equal to http://example.com:8080/", () => {
    expect(uri.eql(URI.parse("http://example.com:8080/"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });

  it("should be considered absolute", () => {
    expect(uri.isAbsolute()).toBeTruthy();
  });

  it("should not be considered relative", () => {
    expect(uri.isRelative()).toBeFalsy();
  });
});

describe("when parsed from 'http://example.com:%38%30/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com:%38%30/")!;
  });

  it("should have the correct port", () => {
    expect(uri.port).toBe(80);
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to 'http://example.com/'", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/");
  });
});

describe("when parsed from 'http://example.com/..'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/..")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to 'http://example.com/'", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/");
  });
});

describe("when parsed from 'http://example.com/../..'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/../..")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to 'http://example.com/'", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/");
  });
});

describe("when parsed from 'http://example.com/path(/..'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/path(/..")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to 'http://example.com/'", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/");
  });
});

describe("when parsed from 'http://example.com/(path)/..'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/(path)/..")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to 'http://example.com/'", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/");
  });
});

describe("when parsed from 'http://example.com/path(/../'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/path(/../")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to 'http://example.com/'", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/");
  });
});

describe("when parsed from 'http://example.com/(path)/../'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/(path)/../")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to 'http://example.com/'", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/");
  });
});

describe("when parsed from '/..//example.com'", () => {
  beforeEach(() => {
    uri = URI.parse("/..//example.com")!;
  });

  it("should have a path of '/..//example.com'", () => {
    expect(uri.path).toBe("/..//example.com");
  });

  it("should become invalid when normalized", () => {
    expect(() => {
      uri.normalize();
    }).toThrow(invalidURIError(/authority/));
  });
});

describe("when parsed from '/a/b/c/./../../g'", () => {
  beforeEach(() => {
    uri = URI.parse("/a/b/c/./../../g")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to '/a/g'", () => {
    expect(uri.normalize().toString()).toBe("/a/g");
  });
});

describe("when parsed from 'mid/content=5/../6'", () => {
  beforeEach(() => {
    uri = URI.parse("mid/content=5/../6")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to 'mid/6'", () => {
    expect(uri.normalize().toString()).toBe("mid/6");
  });
});

describe("when parsed from 'http://www.example.com///../'", () => {
  beforeEach(() => {
    uri = URI.parse("http://www.example.com///../")!;
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });

  it("should normalize to 'http://www.example.com//'", () => {
    expect(uri.normalize().toString()).toBe("http://www.example.com//");
  });
});

describe("when parsed from 'http://example.com/path/to/resource/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/path/to/resource/")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have an authority segment of 'example.com'", () => {
    expect(uri.authority).toBe("example.com");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should have a path of '/path/to/resource/'", () => {
    expect(uri.path).toBe("/path/to/resource/");
  });

  it("should have no query string", () => {
    expect(uri.query).toBe(null);
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });

  it("should correctly convert to a hash", () => {
    expect(uri.toHash()).toEqual({
      scheme: "http",
      user: null,
      password: null,
      host: "example.com",
      port: null,
      path: "/path/to/resource/",
      query: null,
      fragment: null,
    });
  });

  it("should be exactly equal to http://example.com:8080/", () => {
    expect(uri.eql(URI.parse("http://example.com/path/to/resource/"))).toBe(true);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });

  it("should be considered absolute", () => {
    expect(uri.isAbsolute()).toBeTruthy();
  });

  it("should not be considered relative", () => {
    expect(uri.isRelative()).toBeFalsy();
  });
});

describe("when parsed from 'relative/path/to/resource'", () => {
  beforeEach(() => {
    uri = URI.parse("relative/path/to/resource")!;
  });

  it("should not have a scheme", () => {
    expect(uri.scheme).toBe(null);
  });

  it("should not be considered ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should not have an authority segment", () => {
    expect(uri.authority).toBe(null);
  });

  it("should not have a host", () => {
    expect(uri.host).toBe(null);
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should not have a port", () => {
    expect(uri.port).toBe(null);
  });

  it("should have a path of 'relative/path/to/resource'", () => {
    expect(uri.path).toBe("relative/path/to/resource");
  });

  it("should have no query string", () => {
    expect(uri.query).toBe(null);
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });

  it("should not be considered absolute", () => {
    expect(uri.isAbsolute()).toBeFalsy();
  });

  it("should be considered relative", () => {
    expect(uri.isRelative()).toBeTruthy();
  });
});

describe("when parsed from 'relative_path_with_no_slashes'", () => {
  beforeEach(() => {
    uri = URI.parse("relative_path_with_no_slashes")!;
  });

  it("should not have a scheme", () => {
    expect(uri.scheme).toBe(null);
  });

  it("should not be considered ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should not have an authority segment", () => {
    expect(uri.authority).toBe(null);
  });

  it("should not have a host", () => {
    expect(uri.host).toBe(null);
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should not have a port", () => {
    expect(uri.port).toBe(null);
  });

  it("should have a path of 'relative_path_with_no_slashes'", () => {
    expect(uri.path).toBe("relative_path_with_no_slashes");
  });

  it("should have no query string", () => {
    expect(uri.query).toBe(null);
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });

  it("should not be considered absolute", () => {
    expect(uri.isAbsolute()).toBeFalsy();
  });

  it("should be considered relative", () => {
    expect(uri.isRelative()).toBeTruthy();
  });
});

describe("when parsed from 'http://example.com/file.txt'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/file.txt")!;
  });

  it("should have a scheme of 'http'", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have an authority segment of 'example.com'", () => {
    expect(uri.authority).toBe("example.com");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should have a path of '/file.txt'", () => {
    expect(uri.path).toBe("/file.txt");
  });

  it("should have no query string", () => {
    expect(uri.query).toBe(null);
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });
});

describe("when parsed from 'http://example.com/file.txt;parameter'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/file.txt;parameter")!;
  });

  it("should have a scheme of 'http'", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have an authority segment of 'example.com'", () => {
    expect(uri.authority).toBe("example.com");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should have a path of '/file.txt;parameter'", () => {
    expect(uri.path).toBe("/file.txt;parameter");
  });

  it("should have no query string", () => {
    expect(uri.query).toBe(null);
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });
});

describe("when parsed from 'http://example.com/file.txt;x=y'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/file.txt;x=y")!;
  });

  it("should have a scheme of 'http'", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have a scheme of 'http'", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have an authority segment of 'example.com'", () => {
    expect(uri.authority).toBe("example.com");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have no username", () => {
    expect(uri.user).toBe(null);
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should have a path of '/file.txt;x=y'", () => {
    expect(uri.path).toBe("/file.txt;x=y");
  });

  it("should have no query string", () => {
    expect(uri.query).toBe(null);
  });

  it("should have no fragment", () => {
    expect(uri.fragment).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'svn+ssh://developername@rubyforge.org/var/svn/project'", () => {
  beforeEach(() => {
    uri = URI.parse("svn+ssh://developername@rubyforge.org/var/svn/project")!;
  });

  it("should have a scheme of 'svn+ssh'", () => {
    expect(uri.scheme).toBe("svn+ssh");
  });

  it("should be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeTruthy();
  });

  it("should have a path of '/var/svn/project'", () => {
    expect(uri.path).toBe("/var/svn/project");
  });

  it("should have a username of 'developername'", () => {
    expect(uri.user).toBe("developername");
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'ssh+svn://developername@RUBYFORGE.ORG/var/svn/project'", () => {
  beforeEach(() => {
    uri = URI.parse("ssh+svn://developername@RUBYFORGE.ORG/var/svn/project")!;
  });

  it("should have a scheme of 'ssh+svn'", () => {
    expect(uri.scheme).toBe("ssh+svn");
  });

  it("should have a normalized scheme of 'svn+ssh'", () => {
    expect(uri.normalizedScheme()).toBe("svn+ssh");
  });

  it("should not be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should have a path of '/var/svn/project'", () => {
    expect(uri.path).toBe("/var/svn/project");
  });

  it("should have a username of 'developername'", () => {
    expect(uri.user).toBe("developername");
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should have a normalized site of 'svn+ssh'", () => {
    expect(uri.normalizedSite()).toBe("svn+ssh://developername@rubyforge.org");
  });

  it("should not be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeFalsy();
  });
});

describe("when parsed from 'mailto:user@example.com'", () => {
  beforeEach(() => {
    uri = URI.parse("mailto:user@example.com")!;
  });

  it("should have a scheme of 'mailto'", () => {
    expect(uri.scheme).toBe("mailto");
  });

  it("should not be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should have a path of 'user@example.com'", () => {
    expect(uri.path).toBe("user@example.com");
  });

  it("should have no user", () => {
    expect(uri.user).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'tag:example.com,2006-08-18:/path/to/something'", () => {
  beforeEach(() => {
    uri = URI.parse("tag:example.com,2006-08-18:/path/to/something")!;
  });

  it("should have a scheme of 'tag'", () => {
    expect(uri.scheme).toBe("tag");
  });

  it("should be considered to be ip-based", () => {
    expect(uri.isIpBased()).toBeFalsy();
  });

  it("should have a path of 'example.com,2006-08-18:/path/to/something'", () => {
    expect(uri.path).toBe("example.com,2006-08-18:/path/to/something");
  });

  it("should have no user", () => {
    expect(uri.user).toBe(null);
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'http://example.com/x;y/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/x;y/")!;
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'http://example.com/?x=1&y=2'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?x=1&y=2")!;
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'view-source:http://example.com/'", () => {
  beforeEach(() => {
    uri = URI.parse("view-source:http://example.com/")!;
  });

  it("should have a scheme of 'view-source'", () => {
    expect(uri.scheme).toBe("view-source");
  });

  it("should have a path of 'http://example.com/'", () => {
    expect(uri.path).toBe("http://example.com/");
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });
});

describe("when parsed from 'http://user:pass@example.com/path/to/resource?query=x#fragment'", () => {
  beforeEach(() => {
    uri = URI.parse("http://user:pass@example.com/path/to/resource?query=x#fragment")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have an authority segment of 'user:pass@example.com'", () => {
    expect(uri.authority).toBe("user:pass@example.com");
  });

  it("should have a username of 'user'", () => {
    expect(uri.user).toBe("user");
  });

  it("should have a password of 'pass'", () => {
    expect(uri.password).toBe("pass");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have a path of '/path/to/resource'", () => {
    expect(uri.path).toBe("/path/to/resource");
  });

  it("should have a query string of 'query=x'", () => {
    expect(uri.query).toBe("query=x");
  });

  it("should have a fragment of 'fragment'", () => {
    expect(uri.fragment).toBe("fragment");
  });

  it("should have the correct scheme after assignment", () => {
    uri.scheme = "ftp";
    expect(uri.scheme).toBe("ftp");
    expect(uri.toString()).toBe("ftp://user:pass@example.com/path/to/resource?query=x#fragment");
    expect(uri.toStr()).toBe("ftp://user:pass@example.com/path/to/resource?query=x#fragment");
  });

  it("should have the correct username after assignment", () => {
    uri.user = "newuser";
    expect(uri.user).toBe("newuser");
    expect(uri.authority).toBe("newuser:pass@example.com");
  });

  it("should have the correct password after assignment", () => {
    uri.password = "newpass";
    expect(uri.password).toBe("newpass");
    expect(uri.authority).toBe("user:newpass@example.com");
  });

  it("should have the correct host after assignment", () => {
    uri.host = "newexample.com";
    expect(uri.host).toBe("newexample.com");
    expect(uri.authority).toBe("user:pass@newexample.com");
  });

  it("should have the correct port after assignment", () => {
    uri.port = 8080;
    expect(uri.port).toBe(8080);
    expect(uri.authority).toBe("user:pass@example.com:8080");
  });

  it("should have the correct path after assignment", () => {
    uri.path = "/newpath/to/resource";
    expect(uri.path).toBe("/newpath/to/resource");
    expect(uri.toString()).toBe(
      "http://user:pass@example.com/newpath/to/resource?query=x#fragment",
    );
  });

  it("should have the correct path after nil assignment", () => {
    uri.path = null;
    expect(uri.path).toBe("");
    expect(uri.toString()).toBe("http://user:pass@example.com?query=x#fragment");
  });

  it("should have the correct query string after assignment", () => {
    uri.query = "newquery=x";
    expect(uri.query).toBe("newquery=x");
    expect(uri.toString()).toBe(
      "http://user:pass@example.com/path/to/resource?newquery=x#fragment",
    );
    uri.query = null;
    expect(uri.query).toBe(null);
    expect(uri.toString()).toBe("http://user:pass@example.com/path/to/resource#fragment");
  });

  it("should have the correct query string after hash assignment", () => {
    uri.setQueryValues({ "?uestion mark": "=sign", hello: "günther" });
    expect(uri.query!.split("&")).toContain("%3Fuestion%20mark=%3Dsign");
    expect(uri.query!.split("&")).toContain("hello=g%C3%BCnther");
    expect(uri.queryValues()).toEqual({ "?uestion mark": "=sign", hello: "günther" });
  });

  it("should have the correct query string after flag hash assignment", () => {
    uri.setQueryValues({ "flag?1": null, "fl=ag2": null, flag3: null });
    expect(uri.query!.split("&")).toContain("flag%3F1");
    expect(uri.query!.split("&")).toContain("fl%3Dag2");
    expect(uri.query!.split("&")).toContain("flag3");
    expect([...uri.queryValues(Array)!].sort()).toEqual([["fl=ag2"], ["flag3"], ["flag?1"]]);
    expect(uri.queryValues(Object)).toEqual({ "flag?1": null, "fl=ag2": null, flag3: null });
  });

  it("should raise an error if query values are set to a bogus type", () => {
    expect(() => {
      uri.setQueryValues("bogus" as never);
    }).toThrow(TypeError);
  });

  it("should have the correct fragment after assignment", () => {
    uri.fragment = "newfragment";
    expect(uri.fragment).toBe("newfragment");
    expect(uri.toString()).toBe(
      "http://user:pass@example.com/path/to/resource?query=x#newfragment",
    );
    uri.fragment = null;
    expect(uri.fragment).toBe(null);
    expect(uri.toString()).toBe("http://user:pass@example.com/path/to/resource?query=x");
  });

  it("should be considered to be in normal form", () => {
    expect(uri.normalize().eql(uri)).toBeTruthy();
  });

  it("should have the correct scheme and authority after assignment", () => {
    uri.site = "file://";
    expect(uri.scheme).toBe("file");
    expect(uri.authority).toBe("");
    expect(uri.toString()).toBe("file:///path/to/resource?query=x#fragment");
  });

  it("should be identical to its duplicate", () => {
    expect(uri.equals(uri.dup())).toBe(true);
  });
});

describe("when assigning userinfo", () => {
  it("should split 'alice:one:two' at its first colon", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "alice:one:two";
    expect([uri.user, uri.password]).toEqual(["alice", "one:two"]);
    expect(uri.userinfo).toBe("alice:one:two");
    expect(uri.toString()).toBe("http://alice:one:two@example.com");
  });

  it("should split 'alice:one:two' as parsing and authority= do", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "alice:one:two";
    const parsed = URI.parse("http://alice:one:two@example.com")!;
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
    uri.authority = "alice:one:two@example.com";
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
  });

  it("should split 'alice' at its first colon", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "alice";
    expect([uri.user, uri.password]).toEqual(["alice", null]);
    expect(uri.userinfo).toBe("alice");
    expect(uri.toString()).toBe("http://alice@example.com");
  });

  it("should split 'alice' as parsing and authority= do", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "alice";
    const parsed = URI.parse("http://alice@example.com")!;
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
    uri.authority = "alice@example.com";
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
  });

  it("should split 'alice:' at its first colon", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "alice:";
    expect([uri.user, uri.password]).toEqual(["alice", ""]);
    expect(uri.userinfo).toBe("alice:");
    expect(uri.toString()).toBe("http://alice:@example.com");
  });

  it("should split 'alice:' as parsing and authority= do", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "alice:";
    const parsed = URI.parse("http://alice:@example.com")!;
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
    uri.authority = "alice:@example.com";
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
  });

  it("should split ':secret' at its first colon", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = ":secret";
    expect([uri.user, uri.password]).toEqual(["", "secret"]);
    expect(uri.userinfo).toBe(":secret");
    expect(uri.toString()).toBe("http://:secret@example.com");
  });

  it("should split ':secret' as parsing and authority= do", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = ":secret";
    const parsed = URI.parse("http://:secret@example.com")!;
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
    uri.authority = ":secret@example.com";
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
  });

  it("should split '' at its first colon", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "";
    expect([uri.user, uri.password]).toEqual(["", null]);
    expect(uri.userinfo).toBe("");
    expect(uri.toString()).toBe("http://@example.com");
  });

  it("should split '' as parsing and authority= do", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "";
    const parsed = URI.parse("http://@example.com")!;
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
    uri.authority = "@example.com";
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
  });

  it("should split '%3A:x:y' at its first colon", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "%3A:x:y";
    expect([uri.user, uri.password]).toEqual(["%3A", "x:y"]);
    expect(uri.userinfo).toBe("%3A:x:y");
    expect(uri.toString()).toBe("http://%3A:x:y@example.com");
  });

  it("should split '%3A:x:y' as parsing and authority= do", () => {
    const uri = URI.parse("http://example.com")!;
    uri.userinfo = "%3A:x:y";
    const parsed = URI.parse("http://%3A:x:y@example.com")!;
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
    uri.authority = "%3A:x:y@example.com";
    expect([uri.user, uri.password]).toEqual([parsed.user, parsed.password]);
  });
});

describe("when parsed from 'http://example.com/search?q=Q%26A'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/search?q=Q%26A")!;
  });

  it("should have a query of 'q=Q%26A'", () => {
    expect(uri.query).toBe("q=Q%26A");
  });

  it("should have query_values of {'q' => 'Q&A'}", () => {
    expect(uri.queryValues()).toEqual({ q: "Q&A" });
  });

  it("should normalize to the original uri (with the ampersand properly percent-encoded)", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/search?q=Q%26A");
  });
});

describe("when parsed from 'http://example.com/?&x=b'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?&x=b")!;
  });

  it("should have a query of '&x=b'", () => {
    expect(uri.query).toBe("&x=b");
  });

  it("should have query_values of {'x' => 'b'}", () => {
    expect(uri.queryValues()).toEqual({ x: "b" });
  });
});

describe("when parsed from 'http://example.com/?q='one;two'&x=1'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q='one;two'&x=1")!;
  });

  it("should have a query of 'q='one;two'&x=1'", () => {
    expect(uri.query).toBe("q='one;two'&x=1");
  });

  it('should have query_values of {"q" => "\'one;two\'", "x" => "1"}', () => {
    expect(uri.queryValues()).toEqual({ q: "'one;two'", x: "1" });
  });

  it("should escape the ';' character when normalizing to avoid ambiguity with the W3C HTML 4.01 specification", () => {
    expect(uri.normalize().query).toBe("q='one%3Btwo'&x=1");
  });
});

describe("when parsed from 'http://example.com/?&&x=b'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?&&x=b")!;
  });

  it("should have a query of '&&x=b'", () => {
    expect(uri.query).toBe("&&x=b");
  });

  it("should have query_values of {'x' => 'b'}", () => {
    expect(uri.queryValues()).toEqual({ x: "b" });
  });
});

describe("when parsed from 'http://example.com/?q=a&&x=b'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q=a&&x=b")!;
  });

  it("should have a query of 'q=a&&x=b'", () => {
    expect(uri.query).toBe("q=a&&x=b");
  });

  it("should have query_values of {'q' => 'a, 'x' => 'b'}", () => {
    expect(uri.queryValues()).toEqual({ q: "a", x: "b" });
  });
});

describe("when parsed from 'http://example.com/?q&&x=b'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q&&x=b")!;
  });

  it("should have a query of 'q&&x=b'", () => {
    expect(uri.query).toBe("q&&x=b");
  });

  it("should have query_values of {'q' => true, 'x' => 'b'}", () => {
    expect(uri.queryValues()).toEqual({ q: null, x: "b" });
  });
});

describe("when parsed from 'http://example.com/?q=a+b'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q=a+b")!;
  });

  it("should have a query of 'q=a+b'", () => {
    expect(uri.query).toBe("q=a+b");
  });

  it("should have query_values of {'q' => 'a b'}", () => {
    expect(uri.queryValues()).toEqual({ q: "a b" });
  });

  it("should have a normalized query of 'q=a+b'", () => {
    expect(uri.normalizedQuery()).toBe("q=a+b");
  });
});

describe("when parsed from 'https://example.com/?q=a+b'", () => {
  beforeEach(() => {
    uri = URI.parse("https://example.com/?q=a+b")!;
  });

  it("should have query_values of {'q' => 'a b'}", () => {
    expect(uri.queryValues()).toEqual({ q: "a b" });
  });
});

describe("when parsed from 'example.com?q=a+b'", () => {
  beforeEach(() => {
    uri = URI.parse("example.com?q=a+b")!;
  });

  it("should have query_values of {'q' => 'a b'}", () => {
    expect(uri.queryValues()).toEqual({ q: "a b" });
  });
});

describe("when parsed from 'mailto:?q=a+b'", () => {
  beforeEach(() => {
    uri = URI.parse("mailto:?q=a+b")!;
  });

  it("should have query_values of {'q' => 'a+b'}", () => {
    expect(uri.queryValues()).toEqual({ q: "a+b" });
  });
});

describe("when reading form-encoded query names", () => {
  for (const [uri, values] of Object.entries({
    "http://example.com/?a+b=c+d": [["a b", "c d"]],
    "https://example.com/?a+b=c+d": [["a b", "c d"]],
    "/path?a+b=c+d": [["a b", "c d"]],
    "HTTP://example.com/?a+b=c+d": [["a b", "c d"]],
    "HttpS://example.com/?a+b=c+d": [["a b", "c d"]],
    "http://example.com/?a%2Bb=c%2Bd": [["a+b", "c+d"]],
    "http://example.com/?a+%2B+b=1&+": [["a + b", "1"], [" "]],
    "mailto:?a+b=c+d": [["a+b", "c+d"]],
    "ftp://example.com/?a+b=c+d": [["a+b", "c+d"]],
  })) {
    it(`should have query_values of ${rbInspect(values)} for '${uri}'`, () => {
      expect(URI.parse(uri)!.queryValues(Array)).toEqual(values);
    });
  }
});

describe("when parsed from 'http://example.com/?q=a%2bb'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q=a%2bb")!;
  });

  it("should have a query of 'q=a+b'", () => {
    expect(uri.query).toBe("q=a%2bb");
  });

  it("should have query_values of {'q' => 'a+b'}", () => {
    expect(uri.queryValues()).toEqual({ q: "a+b" });
  });

  it("should have a normalized query of 'q=a%2Bb'", () => {
    expect(uri.normalizedQuery()).toBe("q=a%2Bb");
  });
});

describe("when parsed from 'http://example.com/?v=%7E&w=%&x=%25&y=%2B&z=C%CC%A7'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?v=%7E&w=%&x=%25&y=%2B&z=C%CC%A7")!;
  });

  it("should have a normalized query of 'v=~&w=%25&x=%25&y=%2B&z=%C3%87'", () => {
    expect(uri.normalizedQuery()).toBe("v=~&w=%25&x=%25&y=%2B&z=%C3%87");
  });
});

describe("when parsed from 'http://example.com/?v=%7E&w=%&x=%25&y=+&z=C%CC%A7'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?v=%7E&w=%&x=%25&y=+&z=C%CC%A7")!;
  });

  it("should have a normalized query of 'v=~&w=%25&x=%25&y=+&z=%C3%87'", () => {
    expect(uri.normalizedQuery()).toBe("v=~&w=%25&x=%25&y=+&z=%C3%87");
  });
});

describe("when parsed from 'http://example/?b=1&a=2&c=3'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example/?b=1&a=2&c=3")!;
  });

  it("should have a sorted normalized query of 'a=2&b=1&c=3'", () => {
    expect(uri.normalizedQuery("sorted")).toBe("a=2&b=1&c=3");
  });
});

describe("when parsed from 'http://example/?&a&&c&'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example/?&a&&c&")!;
  });

  it("should have a compacted normalized query of 'a&c'", () => {
    expect(uri.normalizedQuery("compacted")).toBe("a&c");
  });
});

describe("when parsed from 'http://example.com/?a=1&a=1'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?a=1&a=1")!;
  });

  it("should have a compacted normalized query of 'a=1'", () => {
    expect(uri.normalizedQuery("compacted")).toBe("a=1");
  });
});

describe("when parsed from 'http://example.com/?a=1&a=2'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?a=1&a=2")!;
  });

  it("should have a compacted normalized query of 'a=1&a=2'", () => {
    expect(uri.normalizedQuery("compacted")).toBe("a=1&a=2");
  });
});

describe("when parsed from 'http://example.com/sound%2bvision'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/sound%2bvision")!;
  });

  it("should have a normalized path of '/sound+vision'", () => {
    expect(uri.normalizedPath()).toBe("/sound+vision");
  });
});

describe("when parsed from 'http://example.com/?q='", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q=")!;
  });

  it("should have a query of 'q='", () => {
    expect(uri.query).toBe("q=");
  });

  it("should have query_values of {'q' => ''}", () => {
    expect(uri.queryValues()).toEqual({ q: "" });
  });
});

describe("when parsed from 'http://user@example.com'", () => {
  beforeEach(() => {
    uri = URI.parse("http://user@example.com")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have a username of 'user'", () => {
    expect(uri.user).toBe("user");
  });

  it("should have no password", () => {
    expect(uri.password).toBe(null);
  });

  it("should have a userinfo of 'user'", () => {
    expect(uri.userinfo).toBe("user");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have the correct username after assignment", () => {
    uri.user = "newuser";
    expect(uri.user).toBe("newuser");
    expect(uri.password).toBe(null);
    expect(uri.toString()).toBe("http://newuser@example.com");
  });

  it("should have the correct password after assignment", () => {
    uri.password = "newpass";
    expect(uri.password).toBe("newpass");
    expect(uri.toString()).toBe("http://user:newpass@example.com");
  });

  it("should raise an error after nil assignment of authority segment", () => {
    expect(() => {
      uri.authority = null;
    }).toThrow(URI.InvalidURIError);
  });

  it("should have a normalized userinfo of 'user'", () => {
    expect(uri.normalizedUserinfo()).toBe("user");
  });
});

describe("when parsed from 'http://user:@example.com'", () => {
  beforeEach(() => {
    uri = URI.parse("http://user:@example.com")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have a username of 'user'", () => {
    expect(uri.user).toBe("user");
  });

  it("should have a password of ''", () => {
    expect(uri.password).toBe("");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have the correct username after assignment", () => {
    uri.user = "newuser";
    expect(uri.user).toBe("newuser");
    expect(uri.password).toBe("");
    expect(uri.toString()).toBe("http://newuser:@example.com");
  });

  it("should have the correct password after assignment", () => {
    uri.password = "newpass";
    expect(uri.password).toBe("newpass");
    expect(uri.toString()).toBe("http://user:newpass@example.com");
  });

  it("should have a normalized userinfo of 'user:'", () => {
    expect(uri.normalizedUserinfo()).toBe("user:");
  });
});

describe("when parsed from 'http://:pass@example.com'", () => {
  beforeEach(() => {
    uri = URI.parse("http://:pass@example.com")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have a username of ''", () => {
    expect(uri.user).toBe("");
  });

  it("should have a password of 'pass'", () => {
    expect(uri.password).toBe("pass");
  });

  it("should have a userinfo of ':pass'", () => {
    expect(uri.userinfo).toBe(":pass");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have the correct username after assignment", () => {
    uri.user = "newuser";
    expect(uri.user).toBe("newuser");
    expect(uri.password).toBe("pass");
    expect(uri.toString()).toBe("http://newuser:pass@example.com");
  });

  it("should have the correct password after assignment", () => {
    uri.password = "newpass";
    expect(uri.password).toBe("newpass");
    expect(uri.user).toBe("");
    expect(uri.toString()).toBe("http://:newpass@example.com");
  });

  it("should have a normalized userinfo of ':pass'", () => {
    expect(uri.normalizedUserinfo()).toBe(":pass");
  });
});

describe("when parsed from 'http://:@example.com'", () => {
  beforeEach(() => {
    uri = URI.parse("http://:@example.com")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have a username of ''", () => {
    expect(uri.user).toBe("");
  });

  it("should have a password of ''", () => {
    expect(uri.password).toBe("");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have the correct username after assignment", () => {
    uri.user = "newuser";
    expect(uri.user).toBe("newuser");
    expect(uri.password).toBe("");
    expect(uri.toString()).toBe("http://newuser:@example.com");
  });

  it("should have the correct password after assignment", () => {
    uri.password = "newpass";
    expect(uri.password).toBe("newpass");
    expect(uri.user).toBe("");
    expect(uri.toString()).toBe("http://:newpass@example.com");
  });

  it("should have a normalized userinfo of nil", () => {
    expect(uri.normalizedUserinfo()).toBe(null);
  });
});

describe("when parsed from '#example'", () => {
  beforeEach(() => {
    uri = URI.parse("#example")!;
  });

  it("should have a host of nil", () => {
    expect(uri.host).toBe(null);
  });

  it("should have a path of ''", () => {
    expect(uri.path).toBe("");
  });

  it("should have a query string of nil", () => {
    expect(uri.query).toBe(null);
  });

  it("should have a fragment of 'example'", () => {
    expect(uri.fragment).toBe("example");
  });

  it("should have a normalized_site of nil", () => {
    expect(uri.normalizedSite()).toBe(null);
  });

  it("should have a site of nil", () => {
    expect(uri.site).toBe(null);
  });

  it("should be considered relative", () => {
    expect(uri.isRelative()).toBeTruthy();
  });
});

describe("when parsed from the network-path reference '//example.com/'", () => {
  beforeEach(() => {
    uri = URI.parse("//example.com/")!;
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have a path of '/'", () => {
    expect(uri.path).toBe("/");
  });

  it("should be considered relative", () => {
    expect(uri.isRelative()).toBeTruthy();
  });
});

describe("when parsed from 'feed://http://example.com/'", () => {
  beforeEach(() => {
    uri = URI.parse("feed://http://example.com/")!;
  });

  it("should have a host of 'http'", () => {
    expect(uri.host).toBe("http");
  });

  it("should have a path of '//example.com/'", () => {
    expect(uri.path).toBe("//example.com/");
  });
});

describe("when parsed from 'feed:http://example.com/'", () => {
  beforeEach(() => {
    uri = URI.parse("feed:http://example.com/")!;
  });

  it("should have a path of 'http://example.com/'", () => {
    expect(uri.path).toBe("http://example.com/");
  });

  it("should normalize to 'http://example.com/'", () => {
    expect(uri.normalize().toString()).toBe("http://example.com/");
    expect(uri.normalizeBang().toString()).toBe("http://example.com/");
  });
});

describe("when parsed from 'example://a/b/c/%7Bfoo%7D'", () => {
  beforeEach(() => {
    uri = URI.parse("example://a/b/c/%7Bfoo%7D")!;
  });

  it("should be equivalent to eXAMPLE://a/./b/../b/%63/%7bfoo%7d", () => {
    expect(uri.equals(URI.parse("eXAMPLE://a/./b/../b/%63/%7bfoo%7d"))).toBe(true);
  });
});

describe("when parsed from 'http://example.com/indirect/path/./to/../resource/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/indirect/path/./to/../resource/")!;
  });

  it("should use the 'http' scheme", () => {
    expect(uri.scheme).toBe("http");
  });

  it("should have a host of 'example.com'", () => {
    expect(uri.host).toBe("example.com");
  });

  it("should have a path of '/indirect/path/./to/../resource/'", () => {
    expect(uri.path).toBe("/indirect/path/./to/../resource/");
  });

  it("should have a normalized path of '/indirect/path/resource/'", () => {
    expect(uri.normalize().path).toBe("/indirect/path/resource/");
    expect(uri.normalizeBang().path).toBe("/indirect/path/resource/");
  });
});

describe("when parsed from 'http://under_score.example.com/'", () => {
  it("should not cause an error", () => {
    expect(() => {
      URI.parse("http://under_score.example.com/")!;
    }).not.toThrow();
  });
});

describe("when parsed from './this:that'", () => {
  beforeEach(() => {
    uri = URI.parse("./this:that")!;
  });

  it("should have no scheme", () => {
    expect(uri.scheme).toBe(null);
  });

  it("should be considered relative", () => {
    expect(uri.isRelative()).toBeTruthy();
  });
});

describe("when parsed from 'this:that'", () => {
  beforeEach(() => {
    uri = URI.parse("this:that")!;
  });

  it("should have a scheme of 'this'", () => {
    expect(uri.scheme).toBe("this");
  });

  it("should be considered absolute", () => {
    expect(uri.isAbsolute()).toBeTruthy();
  });
});

describe("when parsed from '?'", () => {
  beforeEach(() => {
    uri = URI.parse("?")!;
  });

  it("should have the correct return type", () => {
    expect(uri.queryValues()).toEqual({});
    expect(uri.queryValues(Object)).toEqual({});
    expect(uri.queryValues(Array)).toEqual([]);
  });

  it("should normalize to ''", () => {
    expect(uri.normalize().toString()).toBe("");
  });
});

describe("when parsed from '?one=1&two=2&three=3'", () => {
  beforeEach(() => {
    uri = URI.parse("?one=1&two=2&three=3")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ one: "1", two: "2", three: "3" });
  });

  it("should raise an error for invalid return type values", () => {
    expect(() => {
      uri.queryValues(Number as never);
    }).toThrow(ArgumentError);
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one", "1"],
      ["two", "2"],
      ["three", "3"],
    ]);
  });
});

describe("when parsed from '?one=1=uno&two=2=dos'", () => {
  beforeEach(() => {
    uri = URI.parse("?one=1=uno&two=2=dos")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ one: "1=uno", two: "2=dos" });
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one", "1=uno"],
      ["two", "2=dos"],
    ]);
  });
});

describe("when parsed from '?one[two][three]=four'", () => {
  beforeEach(() => {
    uri = URI.parse("?one[two][three]=four")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ "one[two][three]": "four" });
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([["one[two][three]", "four"]]);
  });
});

describe("when parsed from '?one.two.three=four'", () => {
  beforeEach(() => {
    uri = URI.parse("?one.two.three=four")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ "one.two.three": "four" });
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([["one.two.three", "four"]]);
  });
});

describe("when parsed from '?one[two][three]=four&one[two][five]=six'", () => {
  beforeEach(() => {
    uri = URI.parse("?one[two][three]=four&one[two][five]=six")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ "one[two][three]": "four", "one[two][five]": "six" });
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one[two][three]", "four"],
      ["one[two][five]", "six"],
    ]);
  });
});

describe("when parsed from '?one.two.three=four&one.two.five=six'", () => {
  beforeEach(() => {
    uri = URI.parse("?one.two.three=four&one.two.five=six")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ "one.two.three": "four", "one.two.five": "six" });
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one.two.three", "four"],
      ["one.two.five", "six"],
    ]);
  });
});

describe("when parsed from '?one=two&one=three'", () => {
  beforeEach(() => {
    uri = URI.parse("?one=two&one=three&one=four")!;
  });

  it("should have correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one", "two"],
      ["one", "three"],
      ["one", "four"],
    ]);
  });

  it("should handle assignment with keys of mixed type", () => {
    uri.setQueryValues({ ...(uri.queryValues(Object) as Record<string, string>), one: "three" });
    expect(uri.queryValues(Object)).toEqual({ one: "three" });
  });
});

describe("when parsed from '?one[two][three][]=four&one[two][three][]=five'", () => {
  beforeEach(() => {
    uri = URI.parse("?one[two][three][]=four&one[two][three][]=five")!;
  });

  it("should have correct query values", () => {
    expect(uri.queryValues(Object)).toEqual({ "one[two][three][]": "five" });
  });

  it("should have correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one[two][three][]", "four"],
      ["one[two][three][]", "five"],
    ]);
  });
});

describe("when parsed from '?one[two][three][0]=four&one[two][three][1]=five'", () => {
  beforeEach(() => {
    uri = URI.parse("?one[two][three][0]=four&one[two][three][1]=five")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({
      "one[two][three][0]": "four",
      "one[two][three][1]": "five",
    });
  });
});

describe("when parsed from '?one[two][three][1]=four&one[two][three][0]=five'", () => {
  beforeEach(() => {
    uri = URI.parse("?one[two][three][1]=four&one[two][three][0]=five")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({
      "one[two][three][1]": "four",
      "one[two][three][0]": "five",
    });
  });
});

describe("when parsed from '?one[two][three][2]=four&one[two][three][1]=five'", () => {
  beforeEach(() => {
    uri = URI.parse("?one[two][three][2]=four&one[two][three][1]=five")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({
      "one[two][three][2]": "four",
      "one[two][three][1]": "five",
    });
  });
});

describe("when parsed from 'http://www.詹姆斯.com/'", () => {
  beforeEach(() => {
    uri = URI.parse("http://www.詹姆斯.com/")!;
  });

  it("should be equivalent to 'http://www.xn--8ws00zhy3a.com/'", () => {
    expect(uri.equals(URI.parse("http://www.xn--8ws00zhy3a.com/"))).toBe(true);
  });
});

describe("when parsed from 'http://www.詹姆斯.com/ some spaces /'", () => {
  beforeEach(() => {
    uri = URI.parse("http://www.詹姆斯.com/ some spaces /")!;
  });

  it("should be equivalent to 'http://www.xn--8ws00zhy3a.com/%20some%20spaces%20/'", () => {
    expect(uri.equals(URI.parse("http://www.xn--8ws00zhy3a.com/%20some%20spaces%20/"))).toBe(true);
  });
});

describe("when parsed from 'http://www.詹姆斯.com/atomtests/iri/詹.html'", () => {
  beforeEach(() => {
    uri = URI.parse("http://www.詹姆斯.com/atomtests/iri/詹.html")!;
  });

  it("should normalize to http://www.xn--8ws00zhy3a.com/atomtests/iri/%E8%A9%B9.html", () => {
    expect(uri.normalize().toString()).toBe(
      "http://www.xn--8ws00zhy3a.com/atomtests/iri/%E8%A9%B9.html",
    );
    expect(uri.normalizeBang().toString()).toBe(
      "http://www.xn--8ws00zhy3a.com/atomtests/iri/%E8%A9%B9.html",
    );
  });
});

describe("when parsed from a percent-encoded IRI", () => {
  beforeEach(() => {
    uri = URI.parse(
      "http://www.%E3%81%BB%E3%82%93%E3%81%A8%E3%81%86%E3%81%AB%E3%81%AA%E3%81%8C%E3%81%84%E3%82%8F%E3%81%91%E3%81%AE%E3%82%8F%E3%81%8B%E3%82%89%E3%81%AA%E3%81%84%E3%81%A9%E3%82%81%E3%81%84%E3%82%93%E3%82%81%E3%81%84%E3%81%AE%E3%82%89%E3%81%B9%E3%82%8B%E3%81%BE%E3%81%A0%E3%81%AA%E3%81%8C%E3%81%8F%E3%81%97%E3%81%AA%E3%81%84%E3%81%A8%E3%81%9F%E3%82%8A%E3%81%AA%E3%81%84.w3.mag.keio.ac.jp",
    )!;
  });

  it("should normalize to something sane", () => {
    expect(uri.normalize().toString()).toBe(
      "http://www.xn--n8jaaaaai5bhf7as8fsfk3jnknefdde3fg11amb5gzdb4wi9bya3kc6lra.w3.mag.keio.ac.jp/",
    );
    expect(uri.normalizeBang().toString()).toBe(
      "http://www.xn--n8jaaaaai5bhf7as8fsfk3jnknefdde3fg11amb5gzdb4wi9bya3kc6lra.w3.mag.keio.ac.jp/",
    );
  });
});

describe("when parsed with a host with an encoded NUL", () => {
  it("should not equal the URI with the host before the NUL", () => {
    expect(
      URI.parse("http://internal.example%00x/")!.equals(URI.parse("http://internal.example/")),
    ).not.toBe(true);
    expect(
      URI.parse("http://internal.example%00x/")!.eql(URI.parse("http://internal.example/")),
    ).not.toBe(true);
  });
});

describe("when parsing a non-String object", () => {
  it("should correctly parse anything with a 'to_str' method", () => {
    URI.parse(new SuperString(42));
  });

  it("should raise a TypeError for objects than cannot be converted", () => {
    expect(() => {
      URI.parse(42)!;
    }).toThrow(TypeError);
  });
});

describe("when normalizing a non-String object", () => {
  it("should correctly parse anything with a 'to_str' method", () => {
    URI.normalizeComponent(new SuperString(42));
  });

  it("should raise a TypeError for objects than cannot be converted", () => {
    expect(() => {
      URI.normalizeComponent(42);
    }).toThrow(TypeError);
  });

  it("should raise a TypeError for objects than cannot be converted", () => {
    expect(() => {
      URI.normalizeComponent("component", 42 as never);
    }).toThrow(TypeError);
  });
});

describe("when normalizing a path with an encoded slash", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.parse("/path%2Fsegment/")!.normalize().path).toBe("/path%2Fsegment/");
  });
});

describe("when normalizing a path with special unicode", () => {
  it("does not stop at or ignore null bytes", () => {
    expect(URI.parse("/path%00segment/")!.normalize().path).toBe("/path%00segment/");
  });

  it("does apply NFC unicode normalization", () => {
    expect(URI.parse("/%E2%84%A6")!.normalize().path).toBe("/%CE%A9");
  });

  it("does not apply NFKC unicode normalization", () => {
    expect(URI.parse("/%C2%AF%C2%A0")!.normalize().path).toBe("/%C2%AF%C2%A0");
  });
});

describe("when normalizing a partially encoded string", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("partially % encoded%21")).toBe("partially%20%25%20encoded!");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("partially %25 encoded!")).toBe("partially%20%25%20encoded!");
  });
});

describe("when normalizing a unicode sequence", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("/C%CC%A7")).toBe("/%C3%87");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("/%C3%87")).toBe("/%C3%87");
  });
});

describe("when normalizing a multibyte string", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("günther")).toBe("g%C3%BCnther");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("g%C3%BCnther")).toBe("g%C3%BCnther");
  });
});

describe("when normalizing a string but leaving some characters encoded", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("%58X%59Y%5AZ", "0-9a-zXY", "Y")).toBe("XX%59Y%5A%5A");
  });

  it("should not modify the character class", () => {
    const characterClass = "0-9a-zXY";

    const characterClassCopy = characterClass;

    URI.normalizeComponent("%58X%59Y%5AZ", characterClass, "Y");

    expect(characterClass).toBe(characterClassCopy);
  });
});

describe("when encoding a string with existing encodings to upcase", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("JK%4c", "0-9A-IKM-Za-z%", "L")).toBe("%4AK%4C");
  });
});

describe("when encoding a multibyte string", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("günther")).toBe("g%C3%BCnther");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("günther", /[^a-zA-Z0-9:/?#[\]@!$&'()*+,;=\-._~]/)).toBe(
      "g%C3%BCnther",
    );
  });
});

describe("when encoding a string with ASCII chars 0-15", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("one\ntwo")).toBe("one%0Atwo");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("one\ntwo", /[^a-zA-Z0-9:/?#[\]@!$&'()*+,;=\-._~]/)).toBe(
      "one%0Atwo",
    );
  });
});

describe("when unencoding a multibyte string", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.unencodeComponent("g%C3%BCnther")).toBe("günther");
  });
});

describe("when partially unencoding a string", () => {
  it("should unencode all characters by default", () => {
    expect(URI.unencode("%%25~%7e+%2b", String)).toBe("%%~~++");
  });

  it("should unencode characters not in leave_encoded", () => {
    expect(URI.unencode("%%25~%7e+%2b", String, "~")).toBe("%%~%7e++");
  });

  it("should leave characters in leave_encoded alone", () => {
    expect(URI.unencode("%%25~%7e+%2b", String, "%~+")).toBe("%%25~%7e+%2b");
  });
});

describe("when unencoding a bogus object", () => {
  it("should raise a TypeError", () => {
    expect(() => {
      URI.unencodeComponent(42);
    }).toThrow(TypeError);
  });

  it("should raise a TypeError", () => {
    expect(() => {
      URI.unencode("/path?g%C3%BCnther", Number as never);
    }).toThrow(TypeError);
  });
});

describe("when assigning query values", () => {
  beforeEach(() => {
    uri = new URI();
  });

  it("should correctly assign {:a => 'a', :b => ['c', 'd', 'e']}", () => {
    uri.setQueryValues({ a: "a", b: ["c", "d", "e"] });
    expect(uri.query).toBe("a=a&b=c&b=d&b=e");
  });

  it("should raise an error attempting to assign {'a' => {'b' => ['c']}}", () => {
    expect(() => {
      uri.setQueryValues({ a: { b: ["c"] } } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:b => '2', :a => {:c => '1'}}", () => {
    expect(() => {
      uri.setQueryValues({ b: "2", a: { c: "1" } } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:a => 'a', :b => [{:c => 'c', :d => 'd'}, {:e => 'e', :f => 'f'}]}", () => {
    expect(() => {
      uri.setQueryValues({
        a: "a",
        b: [
          { c: "c", d: "d" },
          { e: "e", f: "f" },
        ],
      } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:a => 'a', :b => [{:c => true, :d => 'd'}, {:e => 'e', :f => 'f'}]}", () => {
    expect(() => {
      uri.setQueryValues({
        a: "a",
        b: [
          { c: true, d: "d" },
          { e: "e", f: "f" },
        ],
      } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:a => 'a', :b => {:c => true, :d => 'd'}}", () => {
    expect(() => {
      uri.setQueryValues({ a: "a", b: { c: true, d: "d" } } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:a => 'a', :b => {:c => true, :d => 'd'}}", () => {
    expect(() => {
      uri.setQueryValues({ a: "a", b: { c: true, d: "d" } } as never);
    }).toThrow(TypeError);
  });

  it("should correctly assign {:a => 1, :b => 1.5}", () => {
    uri.setQueryValues({ a: 1, b: 1.5 });
    expect(uri.query).toBe("a=1&b=1.5");
  });

  it("should raise an error attempting to assign {:z => 1, :f => [2, {999.1 => [3,'4']}, ['h', 'i']], :a => {:b => ['c', 'd'], :e => true, :y => 0.5}}", () => {
    expect(() => {
      uri.setQueryValues({
        z: 1,
        f: [2, { "999.1": [3, "4"] }, ["h", "i"]],
        a: { b: ["c", "d"], e: true, y: 0.5 },
      } as never);
    }).toThrow(TypeError);
  });

  it("should correctly assign {}", () => {
    uri.setQueryValues({});
    expect(uri.query).toBe("");
  });

  it("should correctly assign nil", () => {
    uri.setQueryValues(null);
    expect(uri.query).toBe(null);
  });

  it("should correctly assign [['b', 'c'], ['b', 'a'], ['a', 'a']]", () => {
    uri.setQueryValues([
      ["b", "c"],
      ["b", "a"],
      ["a", "a"],
    ]);
    expect(uri.query).toBe("b=c&b=a&a=a");
  });

  it("should preserve query string order", () => {
    const queryString = "abcdefghijklmnopqrstuvwxyz"
      .split("")
      .reverse()
      .map((e) => `${e}=${e}`)
      .join("&");
    uri.query = queryString;
    const originalUri = uri.toString();
    uri.setQueryValues(uri.queryValues(Array));
    expect(uri.toString()).toBe(originalUri);
  });
});

describe("when assigning path values", () => {
  beforeEach(() => {
    uri = new URI();
  });

  it("should not allow relative paths to be assigned on absolute URIs", () => {
    expect(() => {
      uri.scheme = "http";
      uri.host = "example.com";
      uri.path = "acct:bob@sporkmonger.com";
    }).toThrow(URI.InvalidURIError);
  });

  it("should not allow relative paths to be assigned on absolute URIs", () => {
    expect(() => {
      uri.path = "acct:bob@sporkmonger.com";
      uri.scheme = "http";
      uri.host = "example.com";
    }).toThrow(URI.InvalidURIError);
  });

  it("should not allow relative paths to be assigned on absolute URIs", () => {
    expect(() => {
      uri.path = "uuid:0b3ecf60-3f93-11df-a9c3-001f5bfffe12";
      uri.scheme = "urn";
    }).not.toThrow();
  });

  it("should correctly assign paths containing colons", () => {
    uri.path = "acct:bob@sporkmonger.com";
    expect(uri.path).toBe("acct:bob@sporkmonger.com");
    expect(uri.normalize().toStr()).toBe("acct%3Abob@sporkmonger.com");
    expect(() => uri.toString()).toThrow(URI.InvalidURIError);
  });

  it("should correctly assign paths containing colons", () => {
    uri.path = "/acct:bob@sporkmonger.com";
    uri.authority = "example.com";
    expect(uri.normalize().toStr()).toBe("//example.com/acct:bob@sporkmonger.com");
  });

  it("should correctly assign paths containing colons", () => {
    uri.path = "acct:bob@sporkmonger.com";
    uri.scheme = "something";
    expect(uri.normalize().toStr()).toBe("something:acct:bob@sporkmonger.com");
  });
});

describe("when initializing a subclass of Addressable::URI", () => {
  beforeEach(() => {
    uri = new (class extends URI {})();
  });

  it("should have the same class after being parsed", () => {
    expect(uri.constructor).toBe(URI.parse(uri)!.constructor);
  });

  it("should have the same class as its duplicate", () => {
    expect(uri.constructor).toBe(uri.dup().constructor);
  });

  it("should have the same class after being normalized", () => {
    expect(uri.constructor).toBe(uri.normalize().constructor);
  });
});

describe("support serialization roundtrip", () => {
  beforeEach(() => {
    uri = new URI({
      scheme: "http",
      user: "user",
      password: "password",
      host: "example.com",
      port: 80,
      path: "/path",
      query: "query=value",
      fragment: "fragment",
    });
  });

  it("is in a working state after being serialized with YAML", () => {
    uri = URI.parse("http://example.com")!;
    const clonedUri = Psych.unsafeLoad(Psych.dump(uri)) as URI;
    expect(clonedUri.normalizedScheme()).toBe(uri.normalizedScheme());
  });

  it("is in a working state after being serialized with Marshal", () => {
    uri = URI.parse("http://example.com")!;
    const clonedUri = Marshal.load(Marshal.dump(uri)) as URI;
    expect(clonedUri.normalizedScheme()).toBe(uri.normalizedScheme());
  });
});

describe("YAML safe loading", () => {
  it("doesn't serialize anonymous objects", () => {
    const url = URI.parse("http://example.com/")!;
    expect(Psych.dump(url)).not.toContain("!ruby/object {}");
  });
});

describe("when a host has a pct-encoded percent sign", () => {
  it("still decodes a host that is pct-encoded once", () => {
    const uri = URI.parse("http://127%2E0%2E0%2E1/")!;
    expect(uri.normalizedHost()).toBe("127.0.0.1");
  });

  for (const [input, host] of Object.entries({
    "http://127%252E0%252E0%252E1/": "127%252e0%252e0%252e1",
    "http://example.com%253A8080/": "example.com%253a8080",
    "http://%255B%253A%253A1%255D/": "%255b%253a%253a1%255d",
    "http://ex%25252561mple.test/": "ex%25252561mple.test",
    "http://100%25.example/": "100%25.example",
    "http://a%25b.example/": "a%25b.example",
  })) {
    describe(`in ${input}`, () => {
      it("keeps the percent sign pct-encoded in the normalized host", () => {
        expect(URI.parse(input)!.normalizedHost()).toBe(host);
      });

      it("normalizes to a URI that normalizes to itself", () => {
        const normalized = URI.parse(input)!.normalize();
        expect(normalized.normalize().toString()).toBe(normalized.toString());
      });

      it("normalizes to a URI that parses to the same host and no port", () => {
        const reparsed = URI.parse(URI.parse(input)!.normalize().toString())!;
        expect(reparsed.host).toBe(host);
        expect(reparsed.port).toBeNull();
      });
    });
  }

  it("isn't equal to the host it would give if decoded twice", () => {
    const uri = URI.parse("http://127%252E0%252E0%252E1/")!;
    expect(uri.equals(URI.parse("http://127.0.0.1/"))).not.toBe(true);
    expect(uri.normalize().host).not.toBe("127.0.0.1");
  });
});

describe("when a host has a pct-encoded line break", () => {
  for (const [input, host] of Object.entries({
    "http://localhost.%0A/": "localhost.%0A",
    "http://127.0.0.1.%0A/": "127.0.0.1.%0A",
    "http://foo.%0Abar/": "foo.%0Abar",
    "http://a.example.%0Ab.example/": "a.example.%0Ab.example",
    "http://example.com.%0D%0A/": "example.com.%0D%0A",
    "http://example.com.%0A./": "example.com.%0A",
  })) {
    describe(`in ${input}`, () => {
      it("keeps every character of the host", () => {
        expect(URI.parse(input)!.normalizedHost()).toBe(host);
      });

      it("normalizes to a URI that normalizes to itself", () => {
        const normalized = URI.parse(input)!.normalize();
        expect(normalized.normalize().toString()).toBe(normalized.toString());
      });
    });
  }
});

describe("when a host has a colon that isn't the port's", () => {
  it("keeps the colon pct-encoded next to a port", () => {
    const uri = URI.parse("http://example.com%3A8080:9090/")!;
    expect(uri.normalize().toString()).toBe("http://example.com%3A8080:9090/");
    expect(uri.normalize().port).toBe(9090);
  });

  it("keeps pct-encoded brackets encoded in a registered name", () => {
    const uri = URI.parse("http://a%5Bb%5D.example.com/")!;
    expect(uri.normalizedHost()).toBe("a%5Bb%5D.example.com");
  });

  it("still keeps the colons and brackets of an IP literal", () => {
    const uri = URI.parse("http://[2001:DB8::1]:8080/")!;
    expect(uri.normalizedHost()).toBe("[2001:db8::1]");
    expect(uri.normalize().toString()).toBe("http://[2001:db8::1]:8080/");
  });

  for (const [description, input] of Object.entries({
    "pct-encoded": "http://example.com%3A8080/",
    "pct-encoded in lowercase": "http://example.com%3a8080/",
    "a fullwidth colon": "http://example.com：8080/",
    "a small colon": "http://example.com﹕8080/",
    "a pct-encoded fullwidth colon": "http://example.com%EF%BC%9A8080/",
  })) {
    describe(`that is ${description}`, () => {
      it("keeps the colon pct-encoded in the normalized host", () => {
        expect(URI.parse(input)!.normalizedHost()).toBe("example.com%3A8080");
      });

      it("normalizes to a URI with the same host and no port", () => {
        const normalized = URI.parse(input)!.normalize();
        expect(normalized.toString()).toBe("http://example.com%3A8080/");
        expect(normalized.host).toBe("example.com%3A8080");
        expect(normalized.port).toBeNull();
      });

      it("normalizes to a URI that parses to the same host and port", () => {
        const reparsed = URI.parse(URI.parse(input)!.normalize().toString())!;
        expect(reparsed.host).toBe("example.com%3A8080");
        expect(reparsed.port).toBeNull();
      });

      it("isn't equal to the URI with that port", () => {
        const uri = URI.parse(input)!;
        expect(uri.equals(URI.parse("http://example.com:8080/"))).not.toBe(true);
        expect(uri.caseEquals("http://example.com:8080/")).toBe(false);
      });
    });
  }

  describe("when the whole IP literal and port are pct-encoded", () => {
    beforeEach(() => {
      uri = URI.parse("http://%5B%3A%3A1%5D%3A8080/")!;
    });

    it("keeps them pct-encoded in the normalized host", () => {
      expect(uri.normalizedHost()).toBe("%5B%3A%3A1%5D%3A8080");
    });

    it("normalizes to a URI with the same host and no port", () => {
      const normalized = uri.normalize();
      expect(normalized.toString()).toBe("http://%5B%3A%3A1%5D%3A8080/");
      expect(normalized.port).toBeNull();
    });

    it("isn't equal to the URI with that IP literal and port", () => {
      expect(uri.equals(URI.parse("http://[::1]:8080/"))).not.toBe(true);
    });
  });
});

describe("when a host IDNA rejects has a colon", () => {
  for (const [input, host] of Object.entries({
    "http://%E2%80%8B.example%3A6379/": "%E2%80%8B.example%3A6379",
    "http://%E2%80%8B.example%253A6379/": "%E2%80%8B.example%253a6379",
    "http://%E2%80%8B.example%5B%3A%3A1%5D/": "%E2%80%8B.example%5B%3A%3A1%5D",
    "http://%E2%80%8B.example%EF%BC%9A6379/": "%E2%80%8B.example%EF%BC%9A6379",
  })) {
    describe(`in ${input}`, () => {
      it("keeps the colon pct-encoded in the normalized host", () => {
        expect(URI.parse(input)!.normalizedHost()).toBe(host);
      });

      it("normalizes to a URI that parses to the same host and no port", () => {
        const reparsed = URI.parse(URI.parse(input)!.normalize().toString())!;
        expect(reparsed.host).toBe(host);
        expect(reparsed.port).toBeNull();
        expect(reparsed.normalize().toString()).toBe(URI.parse(input)!.normalize().toString());
      });
    });
  }
});

describe("when a host has a colon outside brackets", () => {
  it("raises when setting the host", () => {
    const uri = URI.parse("http://example.com/")!;
    expect(() => {
      uri.host = "evil.example:9";
    }).toThrow(invalidURIError(/evil\.example:9/));
    expect(uri.toString()).toBe("http://example.com/");
  });

  it("raises when creating a URI", () => {
    expect(() => {
      new URI({ scheme: "http", host: "evil.example:9" });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for an IPv6 address without brackets", () => {
    expect(() => {
      new URI({ scheme: "http", host: "3ffe::1" });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises when setting the authority", () => {
    const uri = URI.parse("http://example.com/")!;
    expect(() => {
      uri.authority = "a:b:80";
    }).toThrow(URI.InvalidURIError);
  });

  it("raises when parsing a URI with two colons in its authority", () => {
    expect(() => {
      URI.parse("http://a:b:80/")!;
    }).toThrow(URI.InvalidURIError);
  });

  it("raises when parsing an IPv6 address without brackets", () => {
    expect(() => {
      URI.parse("http://::1/")!;
    }).toThrow(URI.InvalidURIError);
  });

  it("still accepts a pct-encoded colon", () => {
    const uri = new URI({ scheme: "http", host: "example.com%3A9" });
    expect(uri.toString()).toBe("http://example.com%3A9");
    expect(uri.port).toBeNull();
  });
});

describe("when the userinfo has a delimiter", () => {
  it("raises when setting userinfo whose password has a slash", () => {
    const uri = URI.parse("https://api.example.com/")!;
    expect(() => {
      uri.userinfo = "u:x@evil.example/";
    }).toThrow(URI.InvalidURIError);
  });

  it("raises when creating a URI with a slash in the user", () => {
    expect(() => {
      new URI({ scheme: "https", host: "api.example.com", user: "alice@evil.example/" });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises when setting an authority with a backslash in the userinfo", () => {
    const uri = URI.parse("https://api.example.com/")!;
    expect(() => {
      uri.authority = "a\\b@api.example.com";
    }).toThrow(URI.InvalidURIError);
  });

  it("raises when parsing a URI with a backslash in the userinfo", () => {
    expect(() => {
      URI.parse("http://a\\b@example.com/")!;
    }).toThrow(URI.InvalidURIError);
  });

  it("accepts a colon in the password", () => {
    const uri = URI.parse("https://api.example.com/")!;
    uri.userinfo = "u:p:w";
    const reparsed = URI.parse(uri.toString())!;
    expect([reparsed.user, reparsed.password]).toEqual(["u", "p:w"]);
  });

  it("accepts an @ in the user, which reads the same once serialized", () => {
    const uri = URI.parse("https://api.example.com/")!;
    uri.user = "me@example.com";
    const reparsed = URI.parse(uri.toString())!;
    expect([reparsed.user, reparsed.host]).toEqual(["me@example.com", "api.example.com"]);
  });

  it("still parses a URI with an unencoded email address as the user", () => {
    const uri = URI.parse("http://me@example.com:pw@host.example/")!;
    expect([uri.user, uri.password, uri.host]).toEqual(["me@example.com", "pw", "host.example"]);
  });

  it("accepts a space or a line break in the user", () => {
    const uri = URI.parse("https://api.example.com/")!;
    uri.user = "a b\r\nc";
    expect(uri.user).toBe("a b\r\nc");
    expect(uri.host).toBe("api.example.com");
  });

  it("accepts pct-encoded delimiters", () => {
    const uri = URI.parse("https://api.example.com/")!;
    uri.user = "alice%40evil.example%2F";
    expect(URI.parse(uri.toString())!.host).toBe("api.example.com");
  });

  it('raises when setting a user with "/", and leaves the URI unchanged', () => {
    const uri = URI.parse("https://api.example.com/v1")!;
    expect(() => {
      uri.user = "alice/evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://api.example.com/v1");
  });

  it('raises when setting a user with "?", and leaves the URI unchanged', () => {
    const uri = URI.parse("https://api.example.com/v1")!;
    expect(() => {
      uri.user = "alice?evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://api.example.com/v1");
  });

  it('raises when setting a user with "#", and leaves the URI unchanged', () => {
    const uri = URI.parse("https://api.example.com/v1")!;
    expect(() => {
      uri.user = "alice#evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://api.example.com/v1");
  });

  it('raises when setting a user with "[", and leaves the URI unchanged', () => {
    const uri = URI.parse("https://api.example.com/v1")!;
    expect(() => {
      uri.user = "alice[evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://api.example.com/v1");
  });

  it('raises when setting a user with "]", and leaves the URI unchanged', () => {
    const uri = URI.parse("https://api.example.com/v1")!;
    expect(() => {
      uri.user = "alice]evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://api.example.com/v1");
  });

  it('raises when setting a user with "\\\\\\\\", and leaves the URI unchanged', () => {
    const uri = URI.parse("https://api.example.com/v1")!;
    expect(() => {
      uri.user = "alice\\evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://api.example.com/v1");
  });

  it('raises when setting a user with ":", and leaves the URI unchanged', () => {
    const uri = URI.parse("https://api.example.com/v1")!;
    expect(() => {
      uri.user = "alice:evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://api.example.com/v1");
  });

  it('raises when setting a password with "/"', () => {
    const uri = URI.parse("https://u@api.example.com/")!;
    expect(() => {
      uri.password = "x/evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://u@api.example.com/");
  });

  it('raises when setting a password with "?"', () => {
    const uri = URI.parse("https://u@api.example.com/")!;
    expect(() => {
      uri.password = "x?evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://u@api.example.com/");
  });

  it('raises when setting a password with "#"', () => {
    const uri = URI.parse("https://u@api.example.com/")!;
    expect(() => {
      uri.password = "x#evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://u@api.example.com/");
  });

  it('raises when setting a password with "["', () => {
    const uri = URI.parse("https://u@api.example.com/")!;
    expect(() => {
      uri.password = "x[evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://u@api.example.com/");
  });

  it('raises when setting a password with "]"', () => {
    const uri = URI.parse("https://u@api.example.com/")!;
    expect(() => {
      uri.password = "x]evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://u@api.example.com/");
  });

  it('raises when setting a password with "\\\\\\\\"', () => {
    const uri = URI.parse("https://u@api.example.com/")!;
    expect(() => {
      uri.password = "x\\evil.example";
    }).toThrow(URI.InvalidURIError);
    expect(uri.toString()).toBe("https://u@api.example.com/");
  });

  it("doesn't check the address in mailto:me@example.com, which is in the path", () => {
    const uri = URI.parse("mailto:me@example.com")!;
    expect(uri.user).toBeNull();
    expect(uri.path).toBe("me@example.com");
  });

  it("doesn't check the address in mailto:a\\b@example.com?subject=a/b, which is in the path", () => {
    const uri = URI.parse("mailto:a\\b@example.com?subject=a/b")!;
    expect(uri.user).toBeNull();
    expect(uri.path).toBe("a\\b@example.com");
  });

  it("doesn't check the address in acct:bob@example.com, which is in the path", () => {
    const uri = URI.parse("acct:bob@example.com")!;
    expect(uri.user).toBeNull();
    expect(uri.path).toBe("bob@example.com");
  });
});

describe("when given a port", () => {
  it("still gives no port for a port of zero", () => {
    expect(URI.parse("http://h.example:0/")!.port).toBeNull();
    expect(URI.parse("http://h.example:000/")!.port).toBeNull();
  });

  for (const scheme of Object.keys(URI.portMapping())) {
    it(`keeps port 65535 in a ${scheme} URI`, () => {
      const uri = URI.parse(`${scheme}://h.example:65535/`)!;
      expect(uri.port).toBe(65535);
    });

    it(`raises for a port above 65535 in a ${scheme} URI`, () => {
      expect(() => {
        URI.parse(`${scheme}://h.example:65536/`);
      }).toThrow(URI.InvalidURIError);
    });
  }

  it("raises for a port above 65535 in a scheme written in uppercase", () => {
    expect(() => {
      URI.parse("HTTP://h.example:70000/")!;
    }).toThrow(URI.InvalidURIError);
  });

  it("raises for a port above 65535 in an ssh+svn URI", () => {
    expect(() => {
      URI.parse("ssh+svn://h.example:70000/")!;
    }).toThrow(URI.InvalidURIError);
  });

  it("keeps a port above 65535 in a URI with another scheme", () => {
    expect(URI.parse("x://h.example:70000/")!.port).toBe(70000);
    expect(URI.parse("//h.example:70000/")!.port).toBe(70000);
  });

  it("raises when the scheme set later doesn't allow the port", () => {
    const uri = new URI({ host: "h.example", port: 70000 });
    expect(() => {
      uri.scheme = "http";
    }).toThrow(URI.InvalidURIError);
    expect(() => {
      new URI({ scheme: "https", host: "h.example", port: 70000 });
    }).toThrow(URI.InvalidURIError);
  });

  it("raises when the port set later is above 65535", () => {
    const uri = URI.parse("http://h.example/")!;
    expect(() => {
      uri.port = 65536;
    }).toThrow(URI.InvalidURIError);
    expect(() => {
      uri.port = "70000";
    }).toThrow(URI.InvalidURIError);
  });
});
