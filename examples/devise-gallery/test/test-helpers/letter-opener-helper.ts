import { Nokogiri } from "@blazetrails/nokogiri";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Trails } from "@blazetrails/trailties";

export interface OpenedMessage {
  subject: string;
  /** The body's text. An HTML body's, when the message has both. */
  text: string;
  /** Where each link in the body goes, in order. Pass one to an integration test's `get`. */
  links: string[];
}

function location(): string {
  return Trails.application.config.actionMailer.letterOpenerSettings!.location!.toString();
}

/** Removes the messages of earlier tests, so that `lastMessage` can only find a new one. */
export async function clearMessages(): Promise<void> {
  await FileUtils.rmRfAsync(location());
}

/** Reads the last message letter_opener wrote. */
export async function lastMessage(): Promise<OpenedMessage> {
  const last = (await allMessages()).at(-1);
  if (last == null) throw new Error(`letter_opener has written no message to ${location()}`);
  return last;
}

/** Reads every message letter_opener wrote, oldest first. */
export async function allMessages(): Promise<OpenedMessage[]> {
  if (!(await File.isDirectoryAsync(location()))) return [];
  const directories = await Dir.childrenAsync(location());
  directories.sort((a, b) => writtenAt(a) - writtenAt(b));
  return await Promise.all(directories.map(readMessage));
}

async function readMessage(directory: string): Promise<OpenedMessage> {
  const rich = File.join(location(), directory, "rich.html");
  const isRich = await File.isExistAsync(rich);
  const page = Nokogiri.HTML5.parse(
    await File.readAsync(isRich ? rich : File.join(location(), directory, "plain.html")),
  );
  const body = isRich
    ? Nokogiri.HTML5.parse(page.atCss("iframe")!.get("srcdoc"))
    : page.atCss("#message_body")!;

  return {
    subject: page.atCss("title")!.text()!,
    text: body.text()!.trim(),
    links: [...body.css("a[href]")].map((link) => link.get("href")!),
  };
}

/** letter_opener names a message's directory `<seconds>_<fraction>_<digest>`. */
function writtenAt(directory: string): number {
  return parseFloat(directory.replace("_", "."));
}
