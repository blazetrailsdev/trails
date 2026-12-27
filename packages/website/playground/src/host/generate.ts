import type { GeneratorInfo } from "@blazetrails/browser-runtime/generate.ts";

type Hooks = {
  ask<T>(type: string, extra?: Record<string, unknown>): Promise<T>;
  log(level: string, text: string): void;
  wrote(files: Record<string, string | null>): void;
};

function field(label: string, hint: string, input: HTMLInputElement): HTMLLabelElement {
  const el = document.createElement("label");
  const name = document.createElement("span");
  name.textContent = label;
  if (input.type === "checkbox") el.append(input, name);
  else el.append(name, input);
  if (hint) {
    const small = document.createElement("small");
    small.textContent = hint;
    el.append(small);
  }
  return el;
}

const BROWSERLESS = new Set(["benchmark"]);
const LAST_KEY = "trails-browser:last-generator";

function words(value: string): string[] {
  return value.trim() ? value.trim().split(/\s+/) : [];
}

function commandLine(generator: GeneratorInfo, form: HTMLElement): string[] {
  const line = [generator.name];
  for (const arg of generator.arguments) {
    const input = form.querySelector<HTMLInputElement>(`[data-arg="${arg.name}"]`)!;
    line.push(...words(input.value));
  }
  for (const option of generator.options) {
    const input = form.querySelector<HTMLInputElement>(`[data-option="${option.name}"]`)!;
    if (option.type === "boolean") {
      if (input.checked !== Boolean(option.default)) {
        line.push(input.checked ? option.switch : option.switch.replace(/^--/, "--no-"));
      }
    } else if (input.value.trim() && input.value !== String(option.default ?? "")) {
      line.push(
        option.type === "array" || option.type === "hash"
          ? `${option.switch}=${words(input.value).join(" ")}`
          : `${option.switch}=${input.value.trim()}`,
      );
    }
  }
  return line;
}

/**
 * The Generate dialog: every generator `bin/trails generate` offers, as the
 * runtime enumerates them from trailties, searchable, and the chosen one's
 * arguments and options as a form. Running it posts `host:generate`.
 */
export function installGenerate(
  dialog: HTMLDialogElement,
  button: HTMLElement,
  hooks: Hooks,
): void {
  const form = dialog.querySelector("form")!;
  const search = form.querySelector<HTMLInputElement>("[name=search]")!;
  const list = dialog.querySelector<HTMLElement>("#generator-list")!;
  const fields = dialog.querySelector<HTMLElement>("#generator-form")!;
  const preview = dialog.querySelector<HTMLElement>("#generator-command")!;
  const submit = form.querySelector<HTMLButtonElement>("[value=run]")!;
  const copy = dialog.querySelector<HTMLButtonElement>("#generator-copy")!;
  let all: GeneratorInfo[] = [];
  let chosen: GeneratorInfo | null = null;

  const update = () => {
    const line = chosen ? commandLine(chosen, fields) : [];
    preview.textContent = chosen ? `$ bin/trails generate ${line.join(" ")}` : "";
    const missing = [...fields.querySelectorAll<HTMLInputElement>("input[required]")].some(
      (input) => !input.value.trim(),
    );
    submit.disabled = !chosen || missing;
    copy.disabled = !chosen;
    copy.textContent = "Copy";
  };

  const choose = (generator: GeneratorInfo) => {
    chosen = generator;
    for (const b of list.querySelectorAll("button")) {
      b.setAttribute("aria-pressed", String(b.textContent === generator.name));
    }
    const desc = document.createElement("p");
    desc.className = "desc";
    desc.textContent = generator.description
      .split(/\n\s*\n/)
      .filter((paragraph) => !paragraph.includes("bin/trails destroy"))
      .join("\n\n");
    const inputs = generator.arguments.map((arg) => {
      const input = document.createElement("input");
      input.type = "text";
      input.dataset.arg = arg.name;
      input.required = arg.required;
      input.spellcheck = false;
      if (arg.name === "attributes") {
        input.placeholder = "title:string body:text published:boolean";
        return field("attributes", arg.description, input);
      }
      return field(arg.banner, arg.description, input);
    });
    const options = generator.options.map((option) => {
      const input = document.createElement("input");
      input.dataset.option = option.name;
      if (option.type === "boolean") {
        input.type = "checkbox";
        input.checked = Boolean(option.default);
      } else {
        input.type = "text";
        input.spellcheck = false;
        input.value = option.default == null ? "" : [option.default].flat().join(" ");
      }
      return field(option.switch, option.description, input);
    });
    fields.replaceChildren(desc, ...inputs, ...options);
    update();
    fields.querySelector<HTMLInputElement>("input")?.focus();
  };

  const shown = () => {
    const query = search.value.trim().toLowerCase();
    return all
      .filter(
        (g) =>
          !BROWSERLESS.has(g.name) &&
          (g.name.includes(query) || g.description.toLowerCase().includes(query)),
      )
      .map((g) => (g.hidden ? { ...g, group: "hidden" } : g))
      .sort((a, b) => Number(a.group === "hidden") - Number(b.group === "hidden"));
  };
  const opened = new Set<string>();

  const render = () => {
    const focused = list.contains(document.activeElement)
      ? document.activeElement?.textContent
      : null;
    const items = new Map(
      [...list.querySelectorAll("li")].map((item) => [item.textContent, item] as const),
    );
    const searching = search.value.trim() !== "";
    const next: HTMLElement[] = [];
    let group = "trails";
    for (const generator of shown()) {
      if (generator.group !== group) {
        group = generator.group;
        const name = group;
        const heading = items.get(`${name}:`) ?? document.createElement("li");
        heading.className = "group";
        const toggle = heading.querySelector("button") ?? document.createElement("button");
        toggle.type = "button";
        toggle.setAttribute("aria-expanded", String(searching || opened.has(name)));
        toggle.textContent = `${name}:`;
        toggle.onclick = () => {
          if (opened.has(name)) opened.delete(name);
          else opened.add(name);
          render();
        };
        if (!toggle.parentNode) heading.append(toggle);
        next.push(heading);
      }
      if (group !== "trails" && !searching && !opened.has(group)) continue;
      const item = items.get(generator.name) ?? document.createElement("li");
      const pick = item.querySelector("button") ?? document.createElement("button");
      pick.type = "button";
      pick.textContent = generator.name;
      pick.title = generator.description;
      pick.setAttribute("aria-pressed", String(generator.name === chosen?.name));
      pick.onclick = () => choose(generator);
      if (!pick.parentNode) item.append(pick);
      next.push(item);
    }
    if (next.some((item, i) => list.children[i] !== item) || list.children.length !== next.length)
      list.replaceChildren(...next);
    if (focused == null) return;
    ([...list.querySelectorAll("button")].find((b) => b.textContent === focused) ?? search).focus();
  };

  search.addEventListener("input", render);
  search.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const matches = shown();
    const match = matches.find((g) => g.name === search.value.trim()) ?? matches[0];
    if (match) choose(match);
  });
  list.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const buttons = [...list.querySelectorAll("button")];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[at + (e.key === "ArrowDown" ? 1 : -1)];
    (next ?? search).focus();
  });
  search.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown") return;
    e.preventDefault();
    list.querySelector<HTMLButtonElement>("li:not(.group) button")?.focus();
  });
  fields.addEventListener("keydown", (e) => {
    const target = e.target as HTMLInputElement;
    if (e.key !== "Enter" || target.tagName !== "INPUT") return;
    e.preventDefault();
    const inputs = [...fields.querySelectorAll<HTMLInputElement>("input")];
    const next = inputs[inputs.indexOf(target) + 1];
    if (next) next.focus();
    else if (!submit.disabled) form.requestSubmit(submit);
  });
  const failed = (error: unknown) =>
    hooks.log("error", error instanceof Error ? error.message : String(error));
  copy.addEventListener("click", () => {
    if (!chosen) return;
    navigator.clipboard
      .writeText(`bin/trails generate ${commandLine(chosen, fields).join(" ")}`)
      .then(() => {
        copy.textContent = "Copied";
      }, failed);
  });
  fields.addEventListener("input", update);
  let loading: Promise<void> | null = null;
  let opens = 0;
  button.addEventListener("click", () => {
    const open = ++opens;
    search.value = "";
    chosen = null;
    fields.replaceChildren();
    const waiting = !all.length;
    if (waiting) {
      const status = document.createElement("li");
      status.className = "loading";
      status.setAttribute("role", "status");
      status.textContent = "Loading generators…";
      list.replaceChildren(status);
      search.disabled = true;
    } else render();
    update();
    dialog.showModal();
    if (!waiting) search.focus();
    loading ??= hooks
      .ask<{ generators: GeneratorInfo[] }>("host:generators")
      .then(({ generators }) => {
        all = generators;
      })
      .finally(() => {
        loading = null;
      });
    loading.then(
      () => {
        if (open !== opens || !dialog.open) return;
        search.disabled = false;
        const last = all.find((g) => g.name === localStorage.getItem(LAST_KEY));
        if (last && !chosen) {
          if (last.hidden || last.group !== "trails")
            opened.add(last.hidden ? "hidden" : last.group);
          choose(last);
        }
        render();
        if (waiting || last) search.focus();
      },
      (error: unknown) => {
        if (!all.length) dialog.close();
        failed(error);
      },
    );
  });
  form.addEventListener("submit", (e) => {
    if (e.submitter?.getAttribute("value") !== "run" || !chosen) return;
    const line = commandLine(chosen, fields);
    localStorage.setItem(LAST_KEY, chosen.name);
    hooks.log("input", `$ bin/trails generate ${line.join(" ")}`);
    hooks
      .ask<{ files: Record<string, string | null> }>("host:generate", { args: line })
      .then(({ files }) => hooks.wrote(files), failed);
  });
}
