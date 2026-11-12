import { CurrentAttributes } from "@blazetrails/activesupport";

class Probe extends CurrentAttributes {
  declare static userId: number | null;
  declare static username: string | null;
  static {
    this.attribute("userId", "username");
  }
}

Probe.userId = 7;
Probe.username = "gambitboy";
console.log(`[ca] userId=${String(Probe.userId)} username=${String(Probe.username)}`);
class Deeper extends Probe {}
console.log(`[ca] subclass userId=${String(Deeper.userId)}`);
