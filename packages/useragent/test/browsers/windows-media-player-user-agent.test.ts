import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { WindowsMediaPlayer } from "../../lib/browsers/windows-media-player.js";

type Agent = WindowsMediaPlayer;

let useragent: Agent;

function sharedWindowsMediaPlayer(): void {
  it("should return 'Windows Media Player' as its browser", () => {
    expect(useragent.browser()).toEqual("Windows Media Player");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should not identify as being classic", () => {
    expect(useragent.isClassic()).toEqual(false);
  });

  it("should be the desktop version", () => {
    expect(useragent.isMobile()).toEqual(false);
  });
}

function sharedWindowsMediaPlayerMobile(): void {
  it("should return 'Windows Media Player' as its browser", () => {
    expect(useragent.browser()).toEqual("Windows Media Player");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should not identify as being classic", () => {
    expect(useragent.isClassic()).toEqual(false);
  });

  it("should be the desktop version", () => {
    expect(useragent.isMobile()).toEqual(true);
  });
}

function sharedWindowsMediaPlayerClassic(): void {
  it("should return 'Windows Media Player' as its browser", () => {
    expect(useragent.browser()).toEqual("Windows Media Player");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should identify as being classic", () => {
    expect(useragent.isClassic()).toEqual(true);
  });
}

function sharedWindowsMediaPlayerIsntUsingWmfsdk(): void {
  it("should return nil as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toBeNull();
  });

  it("should not have WMFSDK9", () => {
    expect(useragent.hasWmfsdk("9")).toEqual(false);
  });

  it("should not have WMFSDK10", () => {
    expect(useragent.hasWmfsdk("10")).toEqual(false);
  });

  it("should not have WMFSDK11", () => {
    expect(useragent.hasWmfsdk("11")).toEqual(false);
  });

  it("should not have WMFSDK12", () => {
    expect(useragent.hasWmfsdk("12")).toEqual(false);
  });
}

function sharedWindowsMediaPlayerRunsOn(os: string): void {
  it(`should return '${os}' as its OS`, () => {
    expect(useragent.os()).toEqual(os);
  });
}

function sharedWindowsMediaPlayerHasVersionNumber(version: string): void {
  it(`should return '${version}' as its version`, () => {
    expect(useragent.version()).toEqualRuby(version);
  });
}

for (const notWmp of ["4.1.0.3856", "7.10.0.3059", "7.0.0.1956"]) {
  describe(`UserAgent: NSPlayer/${notWmp}`, () => {
    beforeEach(() => {
      useragent = UserAgent.parse(`NSPlayer/${notWmp}`) as Agent;
    });

    it("should not return 'Windows Media Player' as its browser", () => {
      expect(useragent.browser()).not.toEqual("Windows Media Player");
    });

    it("should not return 'Windows' as its platform", () => {
      expect(useragent.platform()).not.toEqual("Windows");
    });
  });
}

for (const win9xWmp6 of ["4.1.0.3857"]) {
  describe(`UserAgent: NSPlayer/${win9xWmp6}`, () => {
    beforeEach(() => {
      useragent = UserAgent.parse(`NSPlayer/${win9xWmp6}`) as Agent;
    });

    sharedWindowsMediaPlayerClassic();
    sharedWindowsMediaPlayerIsntUsingWmfsdk();
    sharedWindowsMediaPlayerRunsOn("Windows 9x");
    sharedWindowsMediaPlayerHasVersionNumber(win9xWmp6);
  });
}

for (const win98Wmp6 of ["3.2.0.3564", "4.1.0.3925"]) {
  describe(`UserAgent: NSPlayer/${win98Wmp6}`, () => {
    beforeEach(() => {
      useragent = UserAgent.parse(`NSPlayer/${win98Wmp6}`) as Agent;
    });

    sharedWindowsMediaPlayerClassic();
    sharedWindowsMediaPlayerIsntUsingWmfsdk();
    sharedWindowsMediaPlayerRunsOn("Windows 98");
    sharedWindowsMediaPlayerHasVersionNumber(win98Wmp6);
  });
}

for (const win98Wmp71 of ["7.1.0.3055"]) {
  describe(`UserAgent: NSPlayer/${win98Wmp71}`, () => {
    beforeEach(() => {
      useragent = UserAgent.parse(`NSPlayer/${win98Wmp71}`) as Agent;
    });

    sharedWindowsMediaPlayer();
    sharedWindowsMediaPlayerIsntUsingWmfsdk();
    sharedWindowsMediaPlayerRunsOn("Windows 98");
    sharedWindowsMediaPlayerHasVersionNumber(win98Wmp71);
  });
}

describe("UserAgent: Windows-Media-Player/9.00.00.2980", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Windows-Media-Player/9.00.00.2980") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows 98/2000");
  sharedWindowsMediaPlayerHasVersionNumber("9.00.00.2980");
});

describe("UserAgent: NSPlayer/9.0.0.2980 WMFSDK/9.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/9.0.0.2980 WMFSDK/9.0") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows 98/2000");
  sharedWindowsMediaPlayerHasVersionNumber("9.0.0.2980");

  it("should return '9.0' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("9.0");
  });

  it("should have WMFSDK9", () => {
    expect(useragent.hasWmfsdk("9.0")).toEqual(true);
  });
});

describe("UserAgent: NSPlayer/4.1.0.3938", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/4.1.0.3938") as Agent;
  });

  sharedWindowsMediaPlayerClassic();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows 2000");
  sharedWindowsMediaPlayerHasVersionNumber("4.1.0.3938");
});

describe("UserAgent: NSPlayer/9.0.0.3268", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/9.0.0.3268") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows 2000");
  sharedWindowsMediaPlayerHasVersionNumber("9.0.0.3268");
});

describe("UserAgent: NSPlayer/9.0.0.3268 WMFSDK/9.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/9.0.0.3268 WMFSDK/9.0") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows 2000");
  sharedWindowsMediaPlayerHasVersionNumber("9.0.0.3268");

  it("should return '9.0' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("9.0");
  });

  it("should have WMFSDK9", () => {
    expect(useragent.hasWmfsdk("9.0")).toEqual(true);
  });
});

describe("UserAgent: NSPlayer/9.0.0.3270 WMFSDK/9.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/9.0.0.3270 WMFSDK/9.0") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows 2000");
  sharedWindowsMediaPlayerHasVersionNumber("9.0.0.3270");

  it("should return '9.0' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("9.0");
  });

  it("should have WMFSDK9", () => {
    expect(useragent.hasWmfsdk("9.0")).toEqual(true);
  });
});

describe("UserAgent: Windows-Media-Player/9.00.00.3367", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Windows-Media-Player/9.00.00.3367") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows 2000");
  sharedWindowsMediaPlayerHasVersionNumber("9.00.00.3367");
});

describe("UserAgent: NSPlayer/4.1.0.3936", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/4.1.0.3936") as Agent;
  });

  sharedWindowsMediaPlayerClassic();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerHasVersionNumber("4.1.0.3936");
});

describe("UserAgent: NSPlayer/9.0.0.4503", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/9.0.0.4503") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerHasVersionNumber("9.0.0.4503");
});

describe("UserAgent: NSPlayer/9.0.0.4503 WMFSDK/9.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/9.0.0.4503 WMFSDK/9.0") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerHasVersionNumber("9.0.0.4503");

  it("should return '9.0' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("9.0");
  });

  it("should have WMFSDK9", () => {
    expect(useragent.hasWmfsdk("9.0")).toEqual(true);
  });
});

describe("UserAgent: Windows-Media-Player/9.00.00.4503", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Windows-Media-Player/9.00.00.4503") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerHasVersionNumber("9.00.00.4503");
});

describe("UserAgent: NSPlayer/10.0.0.3802", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/10.0.0.3802") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerHasVersionNumber("10.0.0.3802");
});

describe("UserAgent: NSPlayer/10.0.0.3802 WMFSDK/10.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/10.0.0.3802 WMFSDK/10.0") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerHasVersionNumber("10.0.0.3802");

  it("should return '10.0' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("10.0");
  });

  it("should have WMFSDK10", () => {
    expect(useragent.hasWmfsdk("10.0")).toEqual(true);
  });
});

describe("UserAgent: Windows-Media-Player/10.00.00.3802", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Windows-Media-Player/10.00.00.3802") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerHasVersionNumber("10.00.00.3802");
});

describe("UserAgent: NSPlayer/11.0.5721.5262", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/11.0.5721.5262") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerHasVersionNumber("11.0.5721.5262");
});

describe("UserAgent: NSPlayer/11.0.5721.5262 WMFSDK/11.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/11.0.5721.5262 WMFSDK/11.0") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerHasVersionNumber("11.0.5721.5262");

  it("should return '11.0' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("11.0");
  });

  it("should have WMFSDK11", () => {
    expect(useragent.hasWmfsdk("11.0")).toEqual(true);
  });
});

describe("UserAgent: Windows-Media-Player/11.0.5721.5262", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Windows-Media-Player/11.0.5721.5262") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows XP");
  sharedWindowsMediaPlayerHasVersionNumber("11.0.5721.5262");
});

describe("UserAgent: NSPlayer/11.00.6002.18392 WMFSDK/11.00.6002.18392", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/11.00.6002.18392 WMFSDK/11.00.6002.18392") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows Vista");
  sharedWindowsMediaPlayerHasVersionNumber("11.00.6002.18392");

  it("should return '11.00.6002.18392' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("11.00.6002.18392");
  });

  it("should have WMFSDK11", () => {
    expect(useragent.hasWmfsdk("11.0")).toEqual(true);
  });
});

describe("UserAgent: NSPlayer/11.0.6002.18005", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/11.0.6002.18005") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows Vista");
  sharedWindowsMediaPlayerHasVersionNumber("11.0.6002.18005");
});

describe("UserAgent: NSPlayer/11.0.6002.18049 WMFSDK/11.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/11.0.6002.18049 WMFSDK/11.0") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows Vista");
  sharedWindowsMediaPlayerHasVersionNumber("11.0.6002.18049");

  it("should return '11.0' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("11.0");
  });

  it("should have WMFSDK11", () => {
    expect(useragent.hasWmfsdk("11.0")).toEqual(true);
  });
});

describe("UserAgent: Windows-Media-Player/11.0.6002.18311", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Windows-Media-Player/11.0.6002.18311") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerIsntUsingWmfsdk();
  sharedWindowsMediaPlayerRunsOn("Windows Vista");
  sharedWindowsMediaPlayerHasVersionNumber("11.0.6002.18311");
});

describe("UserAgent: NSPlayer/12.00.9600.17031 WMFSDK/12.00.9600.17031", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/12.00.9600.17031 WMFSDK/12.00.9600.17031") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows 8.1");
  sharedWindowsMediaPlayerHasVersionNumber("12.00.9600.17031");

  it("should return '12.00.9600.17031' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("12.00.9600.17031");
  });

  it("should have WMFSDK12", () => {
    expect(useragent.hasWmfsdk("12.0")).toEqual(true);
  });
});

describe("UserAgent: Windows-Media-Player/12.0.9841.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Windows-Media-Player/12.0.9841.0") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows 10");
  sharedWindowsMediaPlayerHasVersionNumber("12.0.9841.0");
});

describe("UserAgent: NSPlayer/12.00.9841.0000 WMFSDK/12.00.9841.0000", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/12.00.9841.0000 WMFSDK/12.00.9841.0000") as Agent;
  });

  sharedWindowsMediaPlayer();
  sharedWindowsMediaPlayerRunsOn("Windows 10");
  sharedWindowsMediaPlayerHasVersionNumber("12.00.9841.0000");

  it("should return '12.00.9841.0000' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("12.00.9841.0000");
  });

  it("should have WMFSDK12", () => {
    expect(useragent.hasWmfsdk("12.0")).toEqual(true);
  });
});

describe("UserAgent: NSPlayer/12.00.9651.0000 WMFSDK/12.00.9651.0000", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/12.00.9651.0000 WMFSDK/12.00.9651.0000") as Agent;
  });

  sharedWindowsMediaPlayerMobile();
  sharedWindowsMediaPlayerRunsOn("Windows Phone 8.1");
  sharedWindowsMediaPlayerHasVersionNumber("12.00.9651.0000");

  it("should return '12.00.9651.0000' as its WMFSDK version", () => {
    expect(useragent.wmfsdkVersion()).toEqualRuby("12.00.9651.0000");
  });

  it("should have WMFSDK12", () => {
    expect(useragent.hasWmfsdk("12.0")).toEqual(true);
  });
});
