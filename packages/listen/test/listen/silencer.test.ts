import { describe, expect, it } from "vitest";

import { Silencer, type SilencerOptions } from "../../lib/silencer.js";

const accepts = (options: SilencerOptions, type: "dir" | "file", path: string) =>
  !new Silencer(options).isSilenced(path, type);

describe("Listen::Silencer", () => {
  describe("#silenced?", () => {
    it("is expected to accept(:file, Pathname('some_dir').join(\"some_file.rb\"))", () => {
      expect(accepts({}, "file", "some_dir/some_file.rb")).toBe(true);
    });

    describe("with default ignore", () => {
      const hiddenIgnored = [".git", ".svn", ".hg", ".rbx", ".bundle"];
      const otherIgnored = ["bundle", "vendor/bundle", "log", "tmp", "vendor/ruby"];
      for (const dir of [...hiddenIgnored, ...otherIgnored]) {
        it("is expected not to accept(:dir, dir)", () => {
          expect(accepts({}, "dir", dir)).toBe(false);
        });

        it('is expected to accept(:dir, "#{dir}foo")', () => {
          expect(accepts({}, "dir", `${dir}foo`)).toBe(true);
        });

        it('is expected to accept(:dir, "foo#{dir}")', () => {
          expect(accepts({}, "dir", `foo${dir}`)).toBe(true);
        });
      }

      const ignored =
        `.DS_Store foo.tmp foo~ .goutputstream-S3FBGX foo.rbo54321.new foo.rbB22583.new foo.rb.kate-swp foo.rb___jb_bak___ foo.rb___jb_old___ foo.swp foo.swx foo.swpx 4913 #hello.rb# .#hello.rb sedq7eVAR sed86w1kB .mutagen-temporary-cross-device-rename0 .mutagen-temporary-unicode-test-éntry0`.split(
          " ",
        );
      for (const path of ignored) {
        it("is expected not to accept(:file, path)", () => {
          expect(accepts({}, "file", path)).toBe(false);
        });
      }

      const accepted =
        `foo.tmpl file.new file54321.new a.swf 14913 49131 sed_ABCDE sedabcdefg .sedq7eVAR foo.sedq7eVAR sedatives sediments sedan2014`.split(
          " ",
        );
      for (const path of accepted) {
        it("is expected to accept(:file, path)", () => {
          expect(accepts({}, "file", path)).toBe(true);
        });
      }
    });

    describe("when ignoring *.pid", () => {
      it("is expected not to accept(:file, 'foo.pid')", () => {
        expect(accepts({ ignore: /\.pid$/ }, "file", "foo.pid")).toBe(false);
      });
    });

    describe("when ignoring foo/bar* and *.pid", () => {
      it("is expected not to accept(:file, 'foo/bar/baz')", () => {
        expect(accepts({ ignore: [/^foo\/bar/, /\.pid$/] }, "file", "foo/bar/baz")).toBe(false);
      });

      it("is expected not to accept(:file, 'foo.pid')", () => {
        expect(accepts({ ignore: [/^foo\/bar/, /\.pid$/] }, "file", "foo.pid")).toBe(false);
      });
    });

    describe("when ignoring only *.pid", () => {
      it("is expected not to accept(:file, 'foo.pid')", () => {
        expect(accepts({ ignoreBang: /\.pid$/ }, "file", "foo.pid")).toBe(false);
      });

      it("is expected to accept(:file, '.git')", () => {
        expect(accepts({ ignoreBang: /\.pid$/ }, "file", ".git")).toBe(true);
      });
    });

    describe("when accepting only *foo*", () => {
      it("is expected to accept(:file, 'foo')", () => {
        expect(accepts({ only: /foo/ }, "file", "foo")).toBe(true);
      });

      it("is expected not to accept(:file, 'bar')", () => {
        expect(accepts({ only: /foo/ }, "file", "bar")).toBe(false);
      });
    });

    describe("when accepting only foo/* and *.txt", () => {
      it("is expected to accept(:file, 'foo/bar.rb')", () => {
        expect(accepts({ only: [/^foo\//, /\.txt$/] }, "file", "foo/bar.rb")).toBe(true);
      });

      it("is expected to accept(:file, 'bar.txt')", () => {
        expect(accepts({ only: [/^foo\//, /\.txt$/] }, "file", "bar.txt")).toBe(true);
      });

      it("is expected not to accept(:file, 'bar/baz.rb')", () => {
        expect(accepts({ only: [/^foo\//, /\.txt$/] }, "file", "bar/baz.rb")).toBe(false);
      });

      it("is expected not to accept(:file, 'bar.rb')", () => {
        expect(accepts({ only: [/^foo\//, /\.txt$/] }, "file", "bar.rb")).toBe(false);
      });
    });

    describe("when accepting only *.pid", () => {
      describe("when ignoring bar*", () => {
        it("is expected not to accept(:file, 'foo.rb')", () => {
          expect(accepts({ only: /\.pid$/, ignore: /^bar/ }, "file", "foo.rb")).toBe(false);
        });

        it("is expected not to accept(:file, 'bar.pid')", () => {
          expect(accepts({ only: /\.pid$/, ignore: /^bar/ }, "file", "bar.pid")).toBe(false);
        });

        it("is expected to accept(:file, 'foo.pid')", () => {
          expect(accepts({ only: /\.pid$/, ignore: /^bar/ }, "file", "foo.pid")).toBe(true);
        });
      });
    });
  });
});
