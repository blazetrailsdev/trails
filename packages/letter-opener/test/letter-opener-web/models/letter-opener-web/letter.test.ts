import "../../trails-helper.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Letter, LetterOpenerWeb } from "@blazetrails/letter-opener/letter-opener-web";
import { Trails } from "@blazetrails/trailties";

describe("Letter", () => {
  const location = new Pathname(import.meta.dirname).join("..", "..", "tmp").cleanpath();
  const letterOpener = Trails.root()!.join("tmp", "letter-opener");

  const richText = (mailId: string) => `Rich text for ${mailId}
<!DOCTYPE html>
<body>
  <div id="container">
    <div id="message_headers">
      <dl>
        <dt>From:</dt>
        <dd>noreply@example.com</dd>
      </dl>
    </div>

    <a href='a-link.html'>
      <img src='an-image.jpg'>
      Link text
    </a>
    <a href='fooo.html'>Bar</a>
    <a href="example.html" class="blank"></a>
    <address><a href="inside-address.html">inside address</a></address>
  </div>
</body>
`;

  beforeEach(() => {
    LetterOpenerWeb.configure((config) => (config.lettersLocation = location));

    for (const folder of ["1111_1111", "2222_2222"]) {
      FileUtils.mkdirP(`${location}/${folder}`);
      File.write(`${location}/${folder}/plain.html`, `Plain text for ${folder}`);
      File.write(`${location}/${folder}/rich.html`, richText(folder));
      FileUtils.mkdirP(`${letterOpener}/${folder}`);
      File.write(`${letterOpener}/${folder}/rich.html`, `Rich text for ${folder}`);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    LetterOpenerWeb.resetBang();
    FileUtils.rmRf(location.toString());
  });

  describe("rich text headers", () => {
    const id = "1111_1111";

    beforeEach(() => {
      FileUtils.rmRf(`${location}/${id}/plain.html`);
    });

    it("is expected to match(%r{<dl>\\s*<dt>From:</dt>\\s*<dd>noreply@example\\.com</dd>}m)", async () => {
      expect(String(await new Letter({ id }).headers())).toMatch(
        /<dl>\s*<dt>From:<\/dt>\s*<dd>noreply@example\.com<\/dd>/s,
      );
    });
  });

  describe("plain text headers", () => {
    const id = "1111_1111";

    beforeEach(() => {
      FileUtils.rmRf(`${location}/${id}/rich.html`);
    });

    it("is expected to eq('UNABLE TO PARSE HEADERS')", async () => {
      expect(await new Letter({ id }).headers()).toBe("UNABLE TO PARSE HEADERS");
    });
  });

  describe("rich text version", () => {
    const subject = () => new Letter({ id: "1111_1111" }).richText();

    it("is expected to match(/Rich text for 1111_1111/)", async () => {
      expect(await subject()).toMatch(/Rich text for 1111_1111/);
    });

    it("changes links to show up on a new window", async () => {
      const linkHtml = [
        "<a href='a-link.html' target='_blank'>",
        "  <img src='an-image.jpg'/>",
        "  Link text",
        "</a>",
      ].join("\n    ");

      expect(await subject()).toContain(linkHtml);
    });

    it("always rewrites links with a closing tag rather than making them selfclosing", async () => {
      expect(await subject()).toContain(
        "<a class='blank' href='example.html' target='_blank'></a>",
      );
    });
  });

  describe("plain text version", () => {
    it("is expected to match(/Plain text for 2222_2222/)", async () => {
      expect(await new Letter({ id: "2222_2222" }).plainText()).toMatch(/Plain text for 2222_2222/);
    });
  });

  describe("default style", () => {
    const subject = () => new Letter({ id: "2222_2222" });

    it("returns rich if rich text version is present", async () => {
      expect(await subject().defaultStyle()).toBe("rich");
    });

    it("returns plain if rich text version is not present", async () => {
      vi.spyOn(File, "isExistAsync").mockResolvedValue(false);
      expect(await subject().defaultStyle()).toBe("plain");
    });
  });

  describe("attachments", () => {
    const file = "an-image.csv";
    const id = "1111_1111";
    const attachmentsDir = `${location}/${id}/attachments`;

    beforeEach(() => {
      FileUtils.mkdirP(attachmentsDir);
      File.write(`${attachmentsDir}/${file}`, "csv,contents\n");
    });

    it("builds a hash with file name as key and full path as value", async () => {
      expect(await new Letter({ id }).attachments()).toEqual({
        [file]: `${attachmentsDir}/${file}`,
      });
    });
  });

  describe(".search", () => {
    beforeEach(() => {
      const today = new Date();
      const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
      vi.spyOn(File, "mtimeAsync").mockImplementation(async (path) =>
        String(path) === `${location}/1111_1111` ? yesterday : today,
      );
    });

    it("returns a list of ordered letters", async () => {
      const searchResults = await Letter.search();
      expect(searchResults[0].sentAt!.getTime()).toBeGreaterThan(
        searchResults.at(-1)!.sentAt!.getTime(),
      );
    });
  });

  describe(".find", () => {
    const id = "an-id";

    it("returns a letter with id set", () => {
      expect(Letter.find(id).id).toBe(id);
    });
  });

  describe(".destroy_all", () => {
    it("removes all letters", async () => {
      await Letter.destroyAll();
      expect(Dir.glob(`${location}/**/*`)).toHaveLength(0);
    });
  });

  describe("#delete", () => {
    it("removes the letter with given id", async () => {
      const id = "1111_1111";
      await new Letter({ id }).delete();
      const directories = Dir.glob(`${location}/*`);
      expect(directories.length).toBe(1);
      expect(directories[0]).not.toMatch(id);
    });

    describe("when the id is outside of the letters base path", () => {
      const id = "../3333_3333";

      it("does not remove the letter", async () => {
        const rmRf = vi.spyOn(FileUtils, "rmRfAsync");

        expect((await new Letter({ id }).delete()) ?? null).toBeNull();
        expect(rmRf).not.toHaveBeenCalledWith(location.join(id).cleanpath().toString());
      });
    });
  });
});
