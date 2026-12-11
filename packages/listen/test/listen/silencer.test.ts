import { describe, expect, it } from "vitest";

import { Silencer, type SilencerOptions } from "../../lib/silencer.js";

type Example = [accept: boolean, type: "dir" | "file", path: string];

const examples = (options: SilencerOptions, rows: Example[]) => {
  for (const [accept, type, path] of rows) {
    it(`should${accept ? "" : " not"} accept :${type}, ${JSON.stringify(path)}`, () => {
      expect(!new Silencer(options).isSilenced(path, type)).toBe(accept);
    });
  }
};

describe("Listen::Silencer", () => {
  describe("#silenced?", () => {
    it('should accept :file, Pathname("some_dir").join("some_file.rb")', () => {
      expect(new Silencer().isSilenced("some_dir/some_file.rb", "file")).toBe(false);
    });

    describe("with default ignore", () => {
      const hiddenIgnored = [".git", ".svn", ".hg", ".rbx", ".bundle"];
      const otherIgnored = ["bundle", "vendor/bundle", "log", "tmp", "vendor/ruby"];
      examples(
        {},
        [...hiddenIgnored, ...otherIgnored].flatMap((dir): Example[] => [
          [false, "dir", dir],
          [true, "dir", `${dir}foo`],
          [true, "dir", `foo${dir}`],
        ]),
      );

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
      examples(
        {},
        ignored.map((path): Example => [false, "file", path]),
      );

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
      examples(
        {},
        accepted.map((path): Example => [true, "file", path]),
      );
    });

    describe("when ignoring *.pid", () => {
      examples({ ignore: /\.pid$/ }, [[false, "file", "foo.pid"]]);
    });

    describe("when ignoring foo/bar* and *.pid", () => {
      examples({ ignore: [/^foo\/bar/, /\.pid$/] }, [
        [false, "file", "foo/bar/baz"],
        [false, "file", "foo.pid"],
      ]);
    });

    describe("when ignoring only *.pid", () => {
      examples({ ignoreBang: /\.pid$/ }, [
        [false, "file", "foo.pid"],
        [true, "file", ".git"],
      ]);
    });

    describe("when accepting only *foo*", () => {
      examples({ only: /foo/ }, [
        [true, "file", "foo"],
        [false, "file", "bar"],
      ]);
    });

    describe("when accepting only foo/* and *.txt", () => {
      examples({ only: [/^foo\//, /\.txt$/] }, [
        [true, "file", "foo/bar.rb"],
        [true, "file", "bar.txt"],
        [false, "file", "bar/baz.rb"],
        [false, "file", "bar.rb"],
      ]);
    });

    describe("when accepting only *.pid", () => {
      describe("when ignoring bar*", () => {
        examples({ only: /\.pid$/, ignore: /^bar/ }, [
          [false, "file", "foo.rb"],
          [false, "file", "bar.pid"],
          [true, "file", "foo.pid"],
        ]);
      });
    });
  });
});
