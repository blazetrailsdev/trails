import { File, getFs, rbArgv } from "../../lib/sibling.js";

const [root, ...sizes] = rbArgv();
const [models, controllers, methods] = sizes.map(Number);
if (root === undefined || ![models, controllers, methods].every(Number.isInteger)) {
  throw new Error("usage: tsx generate-app.ts <directory> <models> <controllers> <methods>");
}

const defs = (prefix: string): string =>
  Array.from({ length: methods }, (_, i) => `  def ${prefix}_${i} = ${i}\n`).join("");

async function write(name: string, source: string): Promise<void> {
  const file = File.join(root, name);
  await getFs().mkdir?.(File.dirname(file), { recursive: true });
  await File.writeAsync(file, source);
}

await write(
  "app/models/application_record.rb",
  "class ApplicationRecord < ActiveRecord::Base\n  primary_abstract_class\nend\n",
);
for (let i = 0; i < models; i++) {
  const links = `  belongs_to :next, class_name: "Item${(i + 1) % models}"\n`;
  const source = `class Item${i} < ApplicationRecord\n${links}${defs("step")}end\n`;
  await write(`app/models/item${i}.rb`, source);
}
for (let i = 0; i < controllers; i++) {
  const body = `  def index = Item${i % Math.max(models, 1)}.all\n${defs("action")}`;
  const source = `class Items${i}Controller < ActionController::Base\n${body}end\n`;
  await write(`app/controllers/items${i}_controller.rb`, source);
}
