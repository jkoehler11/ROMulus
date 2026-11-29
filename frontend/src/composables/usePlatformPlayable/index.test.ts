import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  playTooltip,
  usePlatformPlayable,
  usePlatformPlayableChecker,
  type PlatformPlayProvider,
} from "./index";

// Controllable stubs. Each test builds a fresh composable after setting these,
// because the values are plain objects and computeds cache.
const ejsSlugs = new Set<string>();
const ruffleSlugs = new Set<string>();
const dosboxSlugs = new Set<string>();
const jsDosSlugs = new Set<string>();
const pico8Slugs = new Set<string>();
const easyRpgSlugs = new Set<string>();
const streamContainers = new Map<string, { label: string; emulator: string }>();
const streamingEnabled = { value: true };
const canPlayInBrowser = { value: true };

vi.mock("@/utils", () => ({
  isEJSEmulationSupported: (slug: string) => ejsSlugs.has(slug),
  isJsDosEmulationSupported: (slug: string) => jsDosSlugs.has(slug),
  isPico8EmulationSupported: (slug: string) => pico8Slugs.has(slug),
  isEasyRpgEmulationSupported: (slug: string) => easyRpgSlugs.has(slug),
  isRuffleEmulationSupported: (slug: string) => ruffleSlugs.has(slug),
  getSupportedEJSCores: (slug: string) =>
    dosboxSlugs.has(slug) ? ["dosbox_pure"] : ["snes9x"],
  resolvePlatformSlug: (slug: string) => slug,
}));
// The composable takes the heartbeat through storeToRefs (so the store's ref
// is literally named `value`) but reads configStore.config directly.
vi.mock("@/stores/heartbeat", () => ({
  default: () => ({ value: { value: {} } }),
}));
vi.mock("@/stores/config", () => ({
  default: () => ({ config: { PLATFORMS_VERSIONS: {} } }),
}));
// Native support is a property of the machine the page is open on, so it is a
// knob here like the others. `support` is read only to make the returned
// function rebuild when the probe lands.
const nativeSlugs = new Set<string>();
vi.mock("@/stores/native", () => ({
  useNativeStore: () => ({
    support: {},
    isSupportedPlatform: (slug: string | null | undefined) =>
      Boolean(slug) && nativeSlugs.has(slug as string),
  }),
}));
// A Pinia setup store unwraps its refs on the instance, so `config` here is
// the plain object the composable reads, not a ref.
function mockContainerFor(slug: string | null | undefined) {
  return streamingEnabled.value && slug
    ? (streamContainers.get(slug) ?? null)
    : null;
}

vi.mock("@/stores/streaming", () => ({
  useStreamingStore: () => ({
    config: { enabled: streamingEnabled.value, containers: [] },
    containerForPlatform: mockContainerFor,
    containerLabelForPlatform: (slug: string | null | undefined) => {
      const container = mockContainerFor(slug);
      return container ? container.label || container.emulator || null : null;
    },
  }),
}));
// The plugin shelf a test fills before it builds the composable.
const pluginShelf: {
  plugins: unknown[];
  values: Record<string, Record<string, unknown>>;
} = { plugins: [], values: {} };
vi.mock("@/stores/plugins", () => ({
  usePluginStore: () => ({
    get plugins() {
      return pluginShelf.plugins;
    },
    settingsFor: (id: string) => pluginShelf.values[id] ?? {},
  }),
}));
// storeToRefs would reject the plain objects above; the composable only needs
// the `.value` handle it hands back.
vi.mock("pinia", async (importOriginal) => {
  const actual = await importOriginal<typeof import("pinia")>();
  return { ...actual, storeToRefs: (store: unknown) => store };
});
vi.mock("@/composables/useCan", () => ({
  useCan: () => canPlayInBrowser,
}));
vi.mock("@/locales", () => ({
  default: {
    global: {
      locale: { value: "en" },
      t: (key: string, params?: Record<string, unknown>) =>
        params ? `${key}:${JSON.stringify(params)}` : key,
    },
  },
}));

beforeEach(() => {
  nativeSlugs.clear();
  ejsSlugs.clear();
  ruffleSlugs.clear();
  dosboxSlugs.clear();
  jsDosSlugs.clear();
  pico8Slugs.clear();
  easyRpgSlugs.clear();
  streamContainers.clear();
  streamingEnabled.value = true;
  canPlayInBrowser.value = true;
  pluginShelf.plugins = [];
  pluginShelf.values = {};
});

/** A manifest action in the slot a platform marker reads. */
function platformPlugin(overrides: Record<string, unknown> = {}) {
  return {
    id: "rommarcade",
    name: "RomMArcade",
    actions: [
      {
        id: "platform",
        label: "Play in RomMArcade",
        icon: "mdi-gamepad-variant",
        url: "rommarcade://open?platform={platform_slug}&name={platform_name}",
        slot: "platform.play",
        ...overrides,
      },
    ],
  };
}

const GBA = { slug: "gba", fsSlug: "gba", name: "Game Boy Advance" };

const provider = (
  kind: PlatformPlayProvider["kind"],
  label: string,
  emulator: PlatformPlayProvider["emulator"] = null,
): PlatformPlayProvider => ({ kind, label, emulator });

describe("usePlatformPlayable", () => {
  it("resolves browser-only as browser", () => {
    ejsSlugs.add("snes");
    const { mode, playable } = usePlatformPlayable(() => ({ slug: "snes" }));
    expect(mode.value).toBe("browser");
    expect(playable.value).toBe(true);
  });

  it("resolves PICO-8 as a browser player", () => {
    pico8Slugs.add("pico");
    const { mode, emulator } = usePlatformPlayable(() => ({ slug: "pico" }));
    expect(mode.value).toBe("browser");
    expect(emulator.value).toBe("pico8");
  });

  it("resolves EasyRPG as a browser player", () => {
    easyRpgSlugs.add("rpg-maker");
    const { mode, emulator } = usePlatformPlayable(() => ({
      slug: "rpg-maker",
    }));
    expect(mode.value).toBe("browser");
    expect(emulator.value).toBe("easyrpg");
  });

  it("resolves streaming-only as stream and carries the container label", () => {
    streamContainers.set("ps2", { label: "PCSX2", emulator: "pcsx2" });
    const { mode, playable, streamLabel } = usePlatformPlayable(() => ({
      slug: "ps2",
    }));
    expect(mode.value).toBe("stream");
    expect(playable.value).toBe(false);
    expect(streamLabel.value).toBe("PCSX2");
  });

  it("resolves both when the platform runs in browser and streams", () => {
    ejsSlugs.add("snes");
    streamContainers.set("snes", { label: "RetroArch", emulator: "retroarch" });
    const { mode } = usePlatformPlayable(() => ({ slug: "snes" }));
    expect(mode.value).toBe("both");
  });

  it("resolves neither as null", () => {
    const { mode, providers } = usePlatformPlayable(() => ({ slug: "xbox" }));
    expect(mode.value).toBeNull();
    expect(providers.value).toEqual([]);
  });

  it("falls back to the emulator name when the container has no label", () => {
    streamContainers.set("xbox", { label: "", emulator: "xemu" });
    const { streamLabel } = usePlatformPlayable(() => ({ slug: "xbox" }));
    expect(streamLabel.value).toBe("xemu");
  });

  it("reports nothing streamable when streaming is disabled", () => {
    streamingEnabled.value = false;
    streamContainers.set("ps2", { label: "PCSX2", emulator: "pcsx2" });
    const { mode, streamLabel } = usePlatformPlayable(() => ({ slug: "ps2" }));
    expect(streamLabel.value).toBeNull();
    expect(mode.value).toBeNull();
  });

  it("drops the browser engine without the in-browser play grant", () => {
    canPlayInBrowser.value = false;
    ejsSlugs.add("psx");
    streamContainers.set("psx", {
      label: "DuckStation",
      emulator: "duckstation",
    });
    const { mode, emulator, playable } = usePlatformPlayable(() => ({
      slug: "psx",
    }));
    expect(emulator.value).toBeNull();
    expect(playable.value).toBe(false);
    expect(mode.value).toBe("stream");
  });

  it("answers a plugin that can start the platform", () => {
    pluginShelf.plugins = [platformPlugin()];
    const { providers } = usePlatformPlayable(() => GBA);

    expect(providers.value).toEqual([
      {
        kind: "plugin",
        label: "RomMArcade",
        pluginId: "rommarcade",
        icon: "mdi-gamepad-variant",
        href: "rommarcade://open?platform=gba&name=Game%20Boy%20Advance",
        open: "new-tab",
        action: "Play in RomMArcade",
      },
    ]);
  });

  it("lists the plugin beside the browser player", () => {
    ejsSlugs.add("gba");
    pluginShelf.plugins = [platformPlugin()];
    const { providers } = usePlatformPlayable(() => GBA);

    expect(providers.value.map((p) => p.kind)).toEqual(["browser", "plugin"]);
  });

  it("keeps a platform action off a platform it does not name", () => {
    pluginShelf.plugins = [platformPlugin({ platforms: ["ngc"] })];
    const { providers } = usePlatformPlayable(() => GBA);

    expect(providers.value).toEqual([]);
  });

  it("matches the filesystem slug a manifest may name instead", () => {
    pluginShelf.plugins = [platformPlugin({ platforms: ["gameboyadvance"] })];
    const { providers } = usePlatformPlayable(() => ({
      slug: "gba",
      fsSlug: "gameboyadvance",
    }));

    expect(providers.value).toHaveLength(1);
  });

  it("drops a platform action whose switch is off", () => {
    pluginShelf.plugins = [platformPlugin({ enabled_by: "enabled" })];
    pluginShelf.values = { rommarcade: { enabled: false } };
    const { providers } = usePlatformPlayable(() => GBA);

    expect(providers.value).toEqual([]);
  });

  it("ignores an action that belongs on a game", () => {
    pluginShelf.plugins = [platformPlugin({ slot: "game.play" })];
    const { providers } = usePlatformPlayable(() => GBA);

    expect(providers.value).toEqual([]);
  });
});

describe("usePlatformPlayableChecker", () => {
  it("reports a platform the desktop shell can launch", () => {
    // PS2 has no in-browser core and no container, and is still playable
    // inside the shell, which is what the platform index has to sort on.
    nativeSlugs.add("ps2");
    const { isPlayable, isStreamable, isNativeSupported } =
      usePlatformPlayableChecker();

    expect(isPlayable.value("ps2")).toBe(false);
    expect(isStreamable.value("ps2")).toBe(false);
    expect(isNativeSupported.value("ps2")).toBe(true);
    expect(isNativeSupported.value("snes")).toBe(false);
    expect(isNativeSupported.value(null)).toBe(false);
  });

  it("agrees with the reactive form for the same slug", () => {
    ejsSlugs.add("snes");
    streamContainers.set("ps2", { label: "PCSX2", emulator: "pcsx2" });
    const { isStreamable } = usePlatformPlayableChecker();

    // The sort comparators read the batch form and the tiles read the
    // reactive one, so a slug that disagrees between them shows a badge the
    // grouping contradicts.
    for (const slug of ["ps2", "snes"]) {
      const { mode } = usePlatformPlayable(() => ({ slug }));
      expect(isStreamable.value(slug)).toBe(
        mode.value === "stream" || mode.value === "both",
      );
    }
    expect(isStreamable.value("ps2")).toBe(true);
    expect(isStreamable.value("snes")).toBe(false);
  });

  it("reports nothing streamable when streaming is disabled", () => {
    streamingEnabled.value = false;
    streamContainers.set("ps2", { label: "PCSX2", emulator: "pcsx2" });
    const { isStreamable } = usePlatformPlayableChecker();
    expect(isStreamable.value("ps2")).toBe(false);
  });

  it("reports nothing playable without the in-browser play grant", () => {
    canPlayInBrowser.value = false;
    ejsSlugs.add("snes");
    const { isPlayable, getEmulator } = usePlatformPlayableChecker();
    expect(isPlayable.value("snes")).toBe(false);
    expect(getEmulator.value("snes")).toBeNull();
  });

  it("hands a plugin answer to the platforms filter", () => {
    pluginShelf.plugins = [platformPlugin()];
    const { getPlugins, pluginNames } = usePlatformPlayableChecker();

    expect(getPlugins.value(GBA).map((p) => p.pluginId)).toEqual([
      "rommarcade",
    ]);
    expect(pluginNames.value.get("rommarcade")).toBe("RomMArcade");
  });
});

describe("playTooltip", () => {
  it("names the browser engine", () => {
    expect(playTooltip([provider("browser", "Ruffle", "ruffle")])).toBe(
      "platform.playable-browser-ruffle",
    );
    expect(playTooltip([provider("browser", "DOSBox", "dosbox")])).toBe(
      "platform.playable-browser-dosbox",
    );
    expect(playTooltip([provider("browser", "PICO-8", "pico8")])).toBe(
      "platform.playable-browser-pico8",
    );
    expect(playTooltip([provider("browser", "EasyRPG", "easyrpg")])).toBe(
      "platform.playable-browser-easyrpg",
    );
    expect(playTooltip([provider("browser", "EmulatorJS", "emulatorjs")])).toBe(
      "platform.playable-browser-emulatorjs",
    );
  });

  it("interpolates the container label for the streaming modes", () => {
    expect(playTooltip([provider("stream", "PCSX2")])).toBe(
      'platform.playable-stream:{"label":"PCSX2"}',
    );
    expect(
      playTooltip([
        provider("browser", "EmulatorJS", "emulatorjs"),
        provider("stream", "RetroArch"),
      ]),
    ).toBe('platform.playable-both:{"label":"RetroArch"}');
  });

  it("has a message for a platform with no way to play", () => {
    expect(playTooltip([])).toBe("platform.playable-none");
  });

  it("names a plugin alone", () => {
    expect(playTooltip([provider("plugin", "RomMArcade")])).toBe(
      'platform.playable-plugin:{"label":"RomMArcade"}',
    );
  });

  it("names both the engine and the plugin", () => {
    expect(
      playTooltip([
        provider("browser", "EmulatorJS", "emulatorjs"),
        provider("plugin", "RomMArcade"),
      ]),
    ).toBe(
      'platform.playable-browser-plugin:{"emulator":"EmulatorJS","label":"RomMArcade"}',
    );
  });

  it("names the stream host and the plugin", () => {
    expect(
      playTooltip([
        provider("stream", "PCSX2"),
        provider("plugin", "RomMArcade"),
      ]),
    ).toBe(
      'platform.playable-stream-plugin:{"stream":"PCSX2","label":"RomMArcade"}',
    );
  });

  it("names all three players", () => {
    expect(
      playTooltip([
        provider("browser", "EmulatorJS", "emulatorjs"),
        provider("stream", "RetroArch"),
        provider("plugin", "RomMArcade"),
      ]),
    ).toBe(
      'platform.playable-all:{"emulator":"EmulatorJS","stream":"RetroArch","label":"RomMArcade"}',
    );
  });

  it("joins two plugins the way the page's language does", () => {
    expect(
      playTooltip([
        provider("plugin", "RomMArcade"),
        provider("plugin", "RommDeck"),
      ]),
    ).toBe('platform.playable-plugin:{"label":"RomMArcade and RommDeck"}');
  });
});
