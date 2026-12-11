import { describe, expect, it } from "vitest";

import { Silencer, type SilencerOptions } from "../../lib/silencer.js";

const accepts = (options: SilencerOptions, type: "dir" | "file", path: string) =>
  !new Silencer(options).isSilenced(path, type);

describe("Listen::Silencer", () => {
  describe("#silenced?", () => {
    it('should accept :file, Pathname("some_dir").join("some_file.rb")', () => {
      expect(accepts({}, "file", "some_dir/some_file.rb")).toBe(true);
    });

    describe("with default ignore", () => {
      const hiddenIgnored = [".git", ".svn", ".hg", ".rbx", ".bundle"];
      const otherIgnored = ["bundle", "vendor/bundle", "log", "tmp", "vendor/ruby"];
      for (const dir of [...hiddenIgnored, ...otherIgnored]) {
        it(`should not accept :dir, ${JSON.stringify(dir)}`, () => {
          expect(accepts({}, "dir", dir)).toBe(false);
        });
        it(`should accept :dir, ${JSON.stringify(`${dir}foo`)}`, () => {
          expect(accepts({}, "dir", `${dir}foo`)).toBe(true);
        });
        it(`should accept :dir, ${JSON.stringify(`foo${dir}`)}`, () => {
          expect(accepts({}, "dir", `foo${dir}`)).toBe(true);
        });
      }

      const ignored = [
        ".DS_Store",
        "foo.tmp",
        "foo~",
        ".goutputstream-S3FBGX",
        "foo.rbo54321.new",
        "foo.rbB22583.new",
        "foo.rb.kate-swp",
        "foo.rb___jb_bak___",
        "foo.rb___jb_old___",
        "foo.swp",
        "foo.swx",
        "foo.swpx",
        "4913",
        "#hello.rb#",
        ".#hello.rb",
        "sedq7eVAR",
        "sed86w1kB",
        ".mutagen-temporary-cross-device-rename0",
        ".mutagen-temporary-unicode-test-éntry0",
      ];
      for (const path of ignored) {
        it(`should not accept :file, ${JSON.stringify(path)}`, () => {
          expect(accepts({}, "file", path)).toBe(false);
        });
      }

      const accepted = [
        "foo.tmpl",
        "file.new",
        "file54321.new",
        "a.swf",
        "14913",
        "49131",
        "sed_ABCDE",
        "sedabcdefg",
        ".sedq7eVAR",
        "foo.sedq7eVAR",
        "sedatives",
        "sediments",
        "sedan2014",
      ];
      for (const path of accepted) {
        it(`should accept :file, ${JSON.stringify(path)}`, () => {
          expect(accepts({}, "file", path)).toBe(true);
        });
      }
    });

    describe("when ignoring *.pid", () => {
      const options = { ignore: /\.pid$/ };
      it('should not accept :file, "foo.pid"', () => {
        expect(accepts(options, "file", "foo.pid")).toBe(false);
      });
    });

    describe("when ignoring foo/bar* and *.pid", () => {
      const options = { ignore: [/^foo\/bar/, /\.pid$/] };
      it('should not accept :file, "foo/bar/baz"', () => {
        expect(accepts(options, "file", "foo/bar/baz")).toBe(false);
      });
      it('should not accept :file, "foo.pid"', () => {
        expect(accepts(options, "file", "foo.pid")).toBe(false);
      });
    });

    describe("when ignoring only *.pid", () => {
      const options = { ignoreBang: /\.pid$/ };
      it('should not accept :file, "foo.pid"', () => {
        expect(accepts(options, "file", "foo.pid")).toBe(false);
      });
      it('should accept :file, ".git"', () => {
        expect(accepts(options, "file", ".git")).toBe(true);
      });
    });

    describe("when accepting only *foo*", () => {
      const options = { only: /foo/ };
      it('should accept :file, "foo"', () => {
        expect(accepts(options, "file", "foo")).toBe(true);
      });
      it('should not accept :file, "bar"', () => {
        expect(accepts(options, "file", "bar")).toBe(false);
      });
    });

    describe("when accepting only foo/* and *.txt", () => {
      const options = { only: [/^foo\//, /\.txt$/] };
      it('should accept :file, "foo/bar.rb"', () => {
        expect(accepts(options, "file", "foo/bar.rb")).toBe(true);
      });
      it('should accept :file, "bar.txt"', () => {
        expect(accepts(options, "file", "bar.txt")).toBe(true);
      });
      it('should not accept :file, "bar/baz.rb"', () => {
        expect(accepts(options, "file", "bar/baz.rb")).toBe(false);
      });
      it('should not accept :file, "bar.rb"', () => {
        expect(accepts(options, "file", "bar.rb")).toBe(false);
      });
    });

    describe("when accepting only *.pid", () => {
      describe("when ignoring bar*", () => {
        const options = { only: /\.pid$/, ignore: /^bar/ };
        it('should not accept :file, "foo.rb"', () => {
          expect(accepts(options, "file", "foo.rb")).toBe(false);
        });
        it('should not accept :file, "bar.pid"', () => {
          expect(accepts(options, "file", "bar.pid")).toBe(false);
        });
        it('should accept :file, "foo.pid"', () => {
          expect(accepts(options, "file", "foo.pid")).toBe(true);
        });
      });
    });
  });
});
