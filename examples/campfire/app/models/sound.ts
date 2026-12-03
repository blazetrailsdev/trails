export class Image {
  readonly assetPath: string;
  readonly width: number;
  readonly height: number;

  constructor({ name, width, height }: { name: string; width: number; height: number }) {
    this.assetPath = `sounds/${name}`;
    this.width = width;
    this.height = height;
  }
}

export class Sound {
  static readonly Image = Image;

  static findByName(name: string): Sound | null {
    return Object.hasOwn(INDEX, name) ? INDEX[name] : null;
  }

  static names(): string[] {
    return Object.keys(INDEX).sort();
  }

  readonly name: string;
  readonly assetPath: string;
  readonly image: Image | null = null;
  readonly text: string | null = null;

  constructor({
    name,
    text = null,
    image = null,
  }: {
    name: string;
    text?: string | null;
    image?: { name: string; width: number; height: number } | null;
  }) {
    this.name = name;
    this.assetPath = `${name}.mp3`;

    if (image) {
      this.image = new Image(image);
    } else {
      this.text = text;
    }
  }

  static get BUILTIN(): readonly Sound[] {
    return BUILTIN;
  }

  static get INDEX(): Readonly<Record<string, Sound>> {
    return INDEX;
  }
}

const BUILTIN: readonly Sound[] = Object.freeze([
  new Sound({ name: "56k", image: { name: "56k.webp", width: 79, height: 33 } }),
  new Sound({ name: "bell", text: "🔔" }),
  new Sound({ name: "bezos", text: "😆💭" }),
  new Sound({ name: "bueller", text: "anyone?" }),
  new Sound({ name: "butts", text: "👐 🚬" }),
  new Sound({ name: "clowntown", image: { name: "clowntown.webp", width: 210, height: 150 } }),
  new Sound({ name: "cottoneyejoe", text: "🎶🙉🎶 " }),
  new Sound({ name: "crickets", text: "hears crickets chirping" }),
  new Sound({ name: "curb", image: { name: "curb.webp", width: 150, height: 101 } }),
  new Sound({ name: "dadgummit", text: "dad gummit!! 🎣" }),
  new Sound({ name: "dangerzone", image: { name: "dangerzone.webp", width: 157, height: 32 } }),
  new Sound({ name: "danielsan", text: "🎆 🏆 🎆" }),
  new Sound({ name: "deeper", image: { name: "top.webp", width: 188, height: 80 } }),
  new Sound({ name: "ballmer", text: "developers!" }),
  new Sound({ name: "donotwant", image: { name: "donotwant.webp", width: 150, height: 150 } }),
  new Sound({ name: "drama", image: { name: "drama.webp", width: 300, height: 16 } }),
  new Sound({ name: "flawless", text: "#flawless" }),
  new Sound({ name: "glados", text: "🤖💢" }),
  new Sound({ name: "gogogo", text: "Go, go, go!" }),
  new Sound({ name: "greatjob", image: { name: "greatjob.webp", width: 79, height: 16 } }),
  new Sound({ name: "greyjoy", text: "😖🎺" }),
  new Sound({ name: "guarantee", text: "guarantees it 👌" }),
  new Sound({ name: "heygirl", text: "✨💁✨" }),
  new Sound({ name: "honk", text: "HONK" }),
  new Sound({ name: "horn", text: "🐶 ✂️ 🐱" }),
  new Sound({ name: "horror", text: "💀 💀 💀 💀 💀 💀 💀" }),
  new Sound({ name: "inconceivable", text: "doesn't think it means what you think it means…" }),
  new Sound({ name: "letitgo", text: "❄️👩❄️⛄️❄️" }),
  new Sound({ name: "live", text: "is DOING IT LIVE" }),
  new Sound({ name: "loggins", image: { name: "loggins.webp", width: 200, height: 151 } }),
  new Sound({ name: "makeitso", text: "make it so 👉" }),
  new Sound({ name: "noooo", text: "👸💀😒" }),
  new Sound({ name: "nyan", image: { name: "nyan.webp", width: 36, height: 15 } }),
  new Sound({ name: "ohmy", text: "raises an eyebrow 😏" }),
  new Sound({ name: "ohyeah", text: "isn't playing by the rules" }),
  new Sound({ name: "pushit", image: { name: "pushit.webp", width: 104, height: 15 } }),
  new Sound({ name: "rimshot", text: "plays a rimshot" }),
  new Sound({ name: "rollout", text: "is rolling out 🚗" }),
  new Sound({ name: "rumble", image: { name: "rumble.webp", width: 220, height: 150 } }),
  new Sound({ name: "sax", text: "🌇🎷🎶" }),
  new Sound({ name: "secret", text: "found a secret area 🔑" }),
  new Sound({ name: "sexyback", text: "🔞" }),
  new Sound({ name: "story", text: "and now you know…" }),
  new Sound({ name: "tada", text: "plays a fanfare 🎏" }),
  new Sound({ name: "tmyk", text: "✨ ⭐️ The More You Know ✨ ⭐️" }),
  new Sound({ name: "totes", text: "😁👍" }),
  new Sound({ name: "trololo", text: "трололо" }),
  new Sound({ name: "trombone", text: "plays a sad trombone" }),
  new Sound({ name: "unix", text: "knows this 💻" }),
  new Sound({ name: "vuvuzela", text: "======<() ~ ♪ ~♫" }),
  new Sound({ name: "what", image: { name: "what.webp", width: 100, height: 131 } }),
  new Sound({ name: "whoomp", text: "👏‼️😎" }),
  new Sound({ name: "wups", text: "wups!" }),
  new Sound({ name: "yay", image: { name: "yay.webp", width: 103, height: 50 } }),
  new Sound({ name: "yeah", image: { name: "yeah.webp", width: 104, height: 15 } }),
  new Sound({ name: "yodel", text: "📣🗻🙉" }),
]);

const INDEX: Readonly<Record<string, Sound>> = Object.freeze(
  Object.fromEntries(BUILTIN.map((sound) => [sound.name, sound])),
);
