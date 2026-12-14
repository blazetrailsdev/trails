import { beforeEach, describe, it, expect } from "vitest";
import { rbFCallerLocations, type Location } from "@blazetrails/ruby-compat/backtrace-location";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";
import { assertEmpty, assertNotIncludes } from "../lib/testing/assertions.js";

import { BacktraceCleaner, type CleanKind } from "../lib/backtrace-cleaner.js";

describe("BacktraceCleanerDefaultFilterAndSilencerTest", () => {
  let bc: BacktraceCleaner;

  beforeEach(() => {
    bc = new BacktraceCleaner();
  });

  it("should format installed gems correctly", () => {
    const backtrace = [`${Gem.defaultDir}/gems/nosuchgem-1.2.3/lib/foo.rb`];
    const result = bc.clean(backtrace, "all");
    expect(result[0]).toEqual("nosuchgem (1.2.3) lib/foo.rb");
  });

  it("should format installed gems not in Gem.default_dir correctly", () => {
    const targetDir = Gem.path.find((p) => p !== Gem.defaultDir);
    // eslint-disable-next-line vitest/no-conditional-in-test
    if (targetDir) {
      const backtrace = [`${targetDir}/gems/nosuchgem-1.2.3/lib/foo.rb`];
      const result = bc.clean(backtrace, "all");
      // eslint-disable-next-line vitest/no-conditional-expect
      expect(result[0]).toEqual("nosuchgem (1.2.3) lib/foo.rb");
    }
  });

  it("should format gems installed by bundler", () => {
    const backtrace = [`${Gem.defaultDir}/bundler/gems/nosuchgem-1.2.3/lib/foo.rb`];
    const result = bc.clean(backtrace, "all");
    expect(result[0]).toEqual("nosuchgem (1.2.3) lib/foo.rb");
  });

  it("should silence gems from the backtrace", () => {
    const backtrace = [`${Gem.path[0]}/gems/nosuchgem-1.2.3/lib/foo.rb`];
    const result = bc.clean(backtrace);
    assertEmpty(result);
  });

  it("should silence stdlib", () => {
    const backtrace = [`${RbConfig.CONFIG["rubylibdir"]}/lib/foo.rb`];
    const result = bc.clean(backtrace);
    assertEmpty(result);
  });

  it("should preserve lines that have a subpath matching a gem path", () => {
    const backtrace = [Gem.defaultDir, ...Gem.path].map(
      (path) => `/parent${path}/gems/nosuchgem-1.2.3/lib/foo.rb`,
    );

    expect(bc.clean(backtrace)).toEqual(backtrace);
  });
});

describe("BacktraceCleanerFilterTest", () => {
  let bc: BacktraceCleaner;

  beforeEach(() => {
    bc = new BacktraceCleaner();
    bc.addFilter((line) => line.replaceAll("/my/prefix", ""));
  });

  it("backtrace should filter all lines in a backtrace, removing prefixes", () => {
    expect(bc.clean(["/my/prefix/my/class.rb", "/my/prefix/my/module.rb"])).toEqual([
      "/my/class.rb",
      "/my/module.rb",
    ]);
  });

  it("backtrace cleaner should allow removing filters", () => {
    bc.removeFiltersBang();
    expect(bc.clean(["/my/prefix/my/class.rb"])[0]).toEqual("/my/prefix/my/class.rb");
  });

  it("backtrace should contain unaltered lines if they don't match a filter", () => {
    expect(bc.clean(["/my/other_prefix/my/class.rb"])[0]).toEqual("/my/other_prefix/my/class.rb");
  });

  it("#dup also copy filters", () => {
    const copy = bc.dup();
    bc.addFilter((line) => line.replaceAll("/other/prefix/", ""));

    expect(bc.clean(["/other/prefix/my/class.rb"])[0]).toEqual("my/class.rb");
    expect(copy.clean(["/other/prefix/my/class.rb"])[0]).toEqual("/other/prefix/my/class.rb");
  });
});

describe("BacktraceCleanerSilencerTest", () => {
  let bc: BacktraceCleaner;

  beforeEach(() => {
    bc = new BacktraceCleaner();
    bc.addSilencer((line) => line.includes("mongrel"));
  });

  it("backtrace should not contain lines that match the silencer", () => {
    expect(bc.clean(["/mongrel/class.rb", "/other/class.rb", "/mongrel/stuff.rb"])).toEqual([
      "/other/class.rb",
    ]);
  });

  it("backtrace cleaner should allow removing silencer", () => {
    bc.removeSilencersBang();
    expect(bc.clean(["/mongrel/stuff.rb"])).toEqual(["/mongrel/stuff.rb"]);
  });

  it("#dup also copy silencers", () => {
    const copy = bc.dup();

    bc.addSilencer((line) => line.includes("puma"));
    expect(bc.clean(["/puma/stuff.rb"])).toEqual([]);
    expect(copy.clean(["/puma/stuff.rb"])).toEqual(["/puma/stuff.rb"]);
  });
});

describe("BacktraceCleanerMultipleSilencersTest", () => {
  let bc: BacktraceCleaner;

  beforeEach(() => {
    bc = new BacktraceCleaner();
    bc.addSilencer((line) => line.includes("mongrel"));
    bc.addSilencer((line) => line.includes("yolo"));
  });

  it("backtrace should not contain lines that match the silencers", () => {
    expect(
      bc.clean(["/mongrel/class.rb", "/other/class.rb", "/mongrel/stuff.rb", "/other/yolo.rb"]),
    ).toEqual(["/other/class.rb"]);
  });

  it("backtrace should only contain lines that match the silencers", () => {
    expect(
      bc.clean(
        ["/mongrel/class.rb", "/other/class.rb", "/mongrel/stuff.rb", "/other/yolo.rb"],
        "noise",
      ),
    ).toEqual(["/mongrel/class.rb", "/mongrel/stuff.rb", "/other/yolo.rb"]);
  });
});

describe("BacktraceCleanerFilterAndSilencerTest", () => {
  it("backtrace should not silence lines that has first had their silence hook filtered out", () => {
    const filters: Array<(line: string) => string> = [];
    const silencers: Array<(line: string) => boolean> = [];
    function clean(lines: string[]) {
      return lines
        .map((line) => filters.reduce((l, f) => f(l), line))
        .filter((line) => !silencers.some((s) => s(line)));
    }

    filters.push((line) => line.replace("/gems/rack-1.0", ""));
    silencers.push((line) => line.includes("/gems/"));

    const bt = ["/gems/rack-1.0/lib/rack.rb"];
    expect(clean(bt)).toEqual(["/lib/rack.rb"]);
  });
});

const __FILE__ = import.meta.filename;
const __LINE__ = (): number => rbFCallerLocations()[0].lineno;

describe("BacktraceCleanerFirstCleanFrameTest", () => {
  let bc: BacktraceCleaner;
  let line: number;

  beforeEach(() => {
    bc = new BacktraceCleaner();
  });

  function invokeFirstCleanFrameDefaults(): string | null {
    return (() => {
      const frame = bc.firstCleanFrame();
      line = __LINE__() + 2;
      return frame;
    })();
  }

  function invokeFirstCleanFrame(kind: CleanKind = "silent"): string | null {
    return (() => {
      const frame = bc.firstCleanFrame(kind);
      line = __LINE__() + 2;
      return frame;
    })();
  }

  it("returns the first clean frame (defaults)", () => {
    const result = invokeFirstCleanFrameDefaults();
    expect(result).toMatch(
      new RegExp(`^${__FILE__}:${line}:in [\`']invokeFirstCleanFrameDefaults[\`']$`),
    );
  });

  it("returns the first clean frame (:silent)", () => {
    const result = invokeFirstCleanFrame("silent");
    expect(result).toMatch(new RegExp(`^${__FILE__}:${line}:in [\`']invokeFirstCleanFrame[\`']$`));
  });

  it("returns the first clean frame (:noise)", () => {
    bc.addSilencer(() => true);
    const result = invokeFirstCleanFrame("noise");
    expect(result).toMatch(new RegExp(`^${__FILE__}:${line}:in [\`']invokeFirstCleanFrame[\`']$`));
  });

  it("returns the first clean frame (:any)", () => {
    const result = invokeFirstCleanFrame("all");
    expect(result).toMatch(new RegExp(`^${__FILE__}:${line}:in [\`']invokeFirstCleanFrame[\`']$`));
  });

  it("returns nil if there is no clean frame", () => {
    bc.addSilencer(() => true);
    expect(invokeFirstCleanFrameDefaults()).toBeNull();
  });
});

describe("BacktraceCleanerFirstCleanLocationTest", () => {
  let bc: BacktraceCleaner;
  let line: number;

  beforeEach(() => {
    bc = new BacktraceCleaner();
  });

  function invokeFirstCleanLocationDefaults(): Location | null {
    return (() => {
      const location = bc.firstCleanLocation();
      line = __LINE__() + 2;
      return location;
    })();
  }

  function invokeFirstCleanLocation(kind: CleanKind = "silent"): Location | null {
    return (() => {
      const location = bc.firstCleanLocation(kind);
      line = __LINE__() + 2;
      return location;
    })();
  }

  it("returns the first clean location (defaults)", () => {
    const location = invokeFirstCleanLocationDefaults()!;

    expect(location.path).toEqual(__FILE__);
    expect(location.lineno).toEqual(line);
  });

  it("returns the first clean location (:silent)", () => {
    const location = invokeFirstCleanLocation("silent")!;

    expect(location.path).toEqual(__FILE__);
    expect(location.lineno).toEqual(line);
  });

  it("returns the first clean location (:noise)", () => {
    bc.addSilencer(() => true);
    const location = invokeFirstCleanLocation("noise")!;

    expect(location.path).toEqual(__FILE__);
    expect(location.lineno).toEqual(line);
  });

  it("returns the first clean location (:any)", () => {
    const location = invokeFirstCleanLocation("all")!;

    expect(location.path).toEqual(__FILE__);
    expect(location.lineno).toEqual(line);
  });

  it("returns nil if there is no clean location", () => {
    bc.addSilencer(() => true);
    expect(invokeFirstCleanLocationDefaults()).toBeNull();
  });
});

describe("BacktraceCleanerCleanLocationsTest", () => {
  let bc: BacktraceCleaner;
  let locations: Location[];

  beforeEach(() => {
    bc = new BacktraceCleaner();
    bc.addSilencer((line) => line.startsWith(`${Gem.defaultDir}/`));
    bc.addSilencer((line) => line.includes("/lib/testing/autorun.ts:"));
    bc.addSilencer((line) => line.startsWith("<anonymous>"));
    locations = indirectCallerLocations();
  });

  function indirectCallerLocations(): Location[] {
    return rbFCallerLocations();
  }

  it("returns all clean locations (defaults)", () => {
    const cleanedLocations = bc.cleanLocations(locations);
    expect(cleanedLocations.map((location) => location.path)).toEqual([__FILE__]);
  });

  it("returns all clean locations (:silent)", () => {
    const cleanedLocations = bc.cleanLocations(locations, "silent");
    expect(cleanedLocations.map((location) => location.path)).toEqual([__FILE__]);
  });

  it("returns all clean locations (:noise)", () => {
    const cleanedLocations = bc.cleanLocations(locations, "noise");
    assertNotIncludes(
      cleanedLocations.map((location) => location.path),
      __FILE__,
    );
  });

  it("returns an empty array if there are no clean locations", () => {
    bc.addSilencer(() => true);
    expect(bc.cleanLocations(locations)).toEqual([]);
  });

  it("filters and silencers are applied", () => {
    bc.removeFiltersBang();
    bc.removeSilencersBang();

    bc.addFilter(() => "foo");
    bc.addSilencer((line) => "foo" === line);

    expect(bc.cleanLocations(locations)).toEqual([]);
  });
});
