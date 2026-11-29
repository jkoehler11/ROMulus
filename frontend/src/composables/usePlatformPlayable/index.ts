// usePlatformPlayable: reactive "how can this platform be played?" answer.
// Companion to useCanPlay (which takes a rom); platform-level surfaces (the
// index tiles, the list rows, the platform header) only know the platform, so
// they read this instead. Reuses the same engine-support utils as the ROM's
// Play button, and folds in whatever a plugin offers for the platform itself.
//
// `providers` is the whole answer: the in-browser engine, the streaming host,
// and one entry per plugin action in the `platform.play` slot. The marker draws
// one glyph per provider, and its tooltip names them all.
//
// `usePlatformPlayableChecker` is the batch sibling: returns plain functions
// (no per-call computed) for surfaces that need to test many platforms at once
// (sort comparators, group-by buckets in PlatformsIndex).
//
// `emulator` resolves to the in-browser engine that actually drives the
// platform: "ruffle" for Flash, "jsdos" for Windows 3.x/9x, "dosbox" when the
// EJS catalogue picks the dosbox_pure core (DOS is wrapped by EJS but
// distinctive enough to surface by name in the UI), "emulatorjs" for everything
// else playable, and `null` when nothing on the server can run it or the user
// lacks the in-browser play grant.
//
// `mode` keeps the built-in answer the platforms filter buckets by: a platform
// served by a configured streaming container is playable too, just not in this
// tab. A plugin answers separately, under `plugin:<id>` in the filter, because
// its name is the plugin's rather than a translated phrase.
import { storeToRefs } from "pinia";
import { computed, type ComputedRef } from "vue";
import { useCan } from "@/composables/useCan";
import {
  expandValues,
  gateOpen,
  offersPlatform,
} from "@/composables/usePluginActions";
import i18n from "@/locales";
import storeConfig, { type Config } from "@/stores/config";
import storeHeartbeat, { type Heartbeat } from "@/stores/heartbeat";
import { useNativeStore } from "@/stores/native";
import { usePluginStore } from "@/stores/plugins";
import { useStreamingStore } from "@/stores/streaming";
import {
  getSupportedEJSCores,
  isEasyRpgEmulationSupported,
  isEJSEmulationSupported,
  isJsDosEmulationSupported,
  isPico8EmulationSupported,
  isRuffleEmulationSupported,
  resolvePlatformSlug,
} from "@/utils";

export type PlatformEmulator =
  "emulatorjs" | "ruffle" | "jsdos" | "pico8" | "easyrpg" | "dosbox" | null;

export type PlatformPlayMode = "browser" | "stream" | "both" | null;

/** The platform a surface is asking about. A tile has all three; a bare slug
 *  still answers the in-browser and streaming questions. */
export interface PlatformRef {
  slug: string | null | undefined;
  /** The filesystem slug, which a manifest's `platforms` may name instead. */
  fsSlug?: string | null | undefined;
  /** The display name, for a URL template's `{platform_name}`. */
  name?: string | null | undefined;
}

/** Who can start this platform. */
export type PlatformPlayProviderKind = "browser" | "stream" | "plugin";

export interface PlatformPlayProvider {
  kind: PlatformPlayProviderKind;
  /** The word the tooltip uses for it: an engine, a stream host, a plugin. */
  label: string;
  /** The in-browser engine, when `kind` is `browser`. */
  emulator?: PlatformEmulator;
  /** The plugin whose action offers it, for the platforms filter. */
  pluginId?: string;
  /** The action's own icon, when the manifest draws one. */
  icon?: string | null;
  /** Set when the marker can start the platform there. */
  href?: string;
  open?: "new-tab" | "same-tab";
  /** The action's own label, which says what pressing does. */
  action?: string;
}

/** The name a browser engine goes by in the UI. Product names, not copy. */
const EMULATOR_NAMES: Record<Exclude<PlatformEmulator, null>, string> = {
  emulatorjs: "EmulatorJS",
  ruffle: "Ruffle",
  jsdos: "js-dos",
  pico8: "PICO-8",
  easyrpg: "EasyRPG",
  dosbox: "DOSBox",
};

function resolveMode(playable: boolean, streamable: boolean): PlatformPlayMode {
  if (playable && streamable) return "both";
  if (playable) return "browser";
  if (streamable) return "stream";
  return null;
}

/** Pure helper: picks the engine that would actually run a platform.
 * Shared between the reactive and the batch composables so both surface
 * the same label for the same slug. */
function resolveEmulator(
  slug: string | null | undefined,
  heartbeat: Heartbeat,
  config: Config | undefined,
): PlatformEmulator {
  if (!slug) return null;
  if (isRuffleEmulationSupported(slug, heartbeat, config)) return "ruffle";
  if (isJsDosEmulationSupported(slug, heartbeat, config)) return "jsdos";
  if (isPico8EmulationSupported(slug, heartbeat, config)) return "pico8";
  if (isEasyRpgEmulationSupported(slug, heartbeat, config)) return "easyrpg";
  if (!isEJSEmulationSupported(slug, heartbeat, config)) return null;
  const cores = getSupportedEJSCores(
    resolvePlatformSlug(slug, config),
    heartbeat.EMULATION,
  );
  if (cores.includes("dosbox_pure")) return "dosbox";
  return "emulatorjs";
}

/** One manifest action, as far as a platform surface reads it. */
interface PluginActionLike {
  id: string;
  label: string;
  url: string;
  icon?: string | null;
  slot?: string | null;
  platforms?: string[] | null;
  open?: "new-tab" | "same-tab";
  enabled_by?: string | null;
}

/** One installed plugin, as far as a platform surface reads it. */
interface PluginLike {
  id: string;
  name: string;
  actions?: readonly PluginActionLike[] | null;
}

/** The plugin actions that offer to start this platform, one provider each.
 *
 * A `platform.play` action speaks about the platform, so its URL is filled from
 * the platform and its `platforms` list is matched against the platform's
 * slugs. A gate that is off, an action for another platform, or an empty URL
 * leaves nothing behind.
 */
function pluginProvidersFor(
  platform: PlatformRef,
  plugins: readonly PluginLike[],
  settingsFor: (pluginId: string) => Record<string, unknown>,
): PlatformPlayProvider[] {
  if (!platform.slug) return [];
  const slugs = {
    platform_slug: platform.slug,
    platform_fs_slug: platform.fsSlug ?? null,
  };
  const providers: PlatformPlayProvider[] = [];
  for (const plugin of plugins) {
    const settings = settingsFor(plugin.id);
    for (const action of plugin.actions ?? []) {
      if ((action.slot ?? "game.details") !== "platform.play") continue;
      if (!gateOpen(action.enabled_by, settings)) continue;
      if (!offersPlatform(action.platforms ?? [], slugs)) continue;
      const href = expandValues(
        action.url,
        { platform_slug: platform.slug, platform_name: platform.name ?? "" },
        settings,
      );
      if (!href.trim()) continue;
      providers.push({
        kind: "plugin",
        label: plugin.name,
        pluginId: plugin.id,
        icon: action.icon ?? null,
        href,
        open: action.open ?? "new-tab",
        action: action.label,
      });
    }
  }
  return providers;
}

export function usePlatformPlayable(
  getPlatform: () => PlatformRef | null | undefined,
): {
  playable: ComputedRef<boolean>;
  emulator: ComputedRef<PlatformEmulator>;
  streamLabel: ComputedRef<string | null>;
  mode: ComputedRef<PlatformPlayMode>;
  providers: ComputedRef<PlatformPlayProvider[]>;
} {
  const heartbeatStore = storeHeartbeat();
  const configStore = storeConfig();
  const streamingStore = useStreamingStore();
  const pluginStore = usePluginStore();
  const { value: heartbeat } = storeToRefs(heartbeatStore);

  const slug = computed(() => getPlatform()?.slug ?? null);

  const canPlayInBrowser = useCan("rom.play");
  const emulator = computed<PlatformEmulator>(() =>
    canPlayInBrowser.value
      ? resolveEmulator(slug.value, heartbeat.value, configStore.config)
      : null,
  );

  const playable = computed(() => emulator.value !== null);

  const streamContainer = computed(() =>
    streamingStore.containerForPlatform(slug.value),
  );

  const streamable = computed(() => streamContainer.value !== null);

  // The container's label is what the Play button says, so the tooltip says
  // the same.
  const streamLabel = computed(() =>
    streamingStore.containerLabelForPlatform(slug.value),
  );

  const mode = computed<PlatformPlayMode>(() =>
    resolveMode(playable.value, streamable.value),
  );

  const providers = computed<PlatformPlayProvider[]>(() => {
    const platform = getPlatform();
    if (!platform) return [];
    const list: PlatformPlayProvider[] = [];
    const engine = emulator.value;
    if (engine) {
      list.push({
        kind: "browser",
        label: EMULATOR_NAMES[engine],
        emulator: engine,
      });
    }
    if (streamable.value) {
      list.push({ kind: "stream", label: streamLabel.value ?? "" });
    }
    // A store whose list is not an array yet has no providers to offer, which
    // keeps a stubbed store from taking the page down with it.
    const plugins = Array.isArray(pluginStore.plugins)
      ? pluginStore.plugins
      : [];
    list.push(
      ...pluginProvidersFor(platform, plugins, (id) =>
        pluginStore.settingsFor(id),
      ),
    );
    return list;
  });

  return { playable, emulator, streamLabel, mode, providers };
}

export function usePlatformPlayableChecker(): {
  isPlayable: ComputedRef<(slug: string | null | undefined) => boolean>;
  getEmulator: ComputedRef<
    (slug: string | null | undefined) => PlatformEmulator
  >;
  isStreamable: ComputedRef<(slug: string | null | undefined) => boolean>;
  isNativeSupported: ComputedRef<(slug: string | null | undefined) => boolean>;
  getPlugins: ComputedRef<(platform: PlatformRef) => PlatformPlayProvider[]>;
  pluginNames: ComputedRef<Map<string, string>>;
} {
  const heartbeatStore = storeHeartbeat();
  const configStore = storeConfig();
  const streamingStore = useStreamingStore();
  const nativeStore = useNativeStore();
  const pluginStore = usePluginStore();
  const { value: heartbeat } = storeToRefs(heartbeatStore);

  // Expose computed functions so callers that consume them inside another
  // computed (sort comparator, bucket discriminator) re-run when the
  // heartbeat or admin-toggle state changes.
  const canPlayInBrowser = useCan("rom.play");
  const getEmulator = computed(() => {
    const hb = heartbeat.value;
    const cfg = configStore.config;
    const allowed = canPlayInBrowser.value;
    return (slug: string | null | undefined): PlatformEmulator =>
      allowed ? resolveEmulator(slug, hb, cfg) : null;
  });

  const isPlayable = computed(() => {
    const resolve = getEmulator.value;
    return (slug: string | null | undefined) => resolve(slug) !== null;
  });

  const isStreamable = computed(() => {
    // Read the config object so the returned function is rebuilt when
    // /config lands or an admin changes it.
    const cfg = streamingStore.config;
    return (slug: string | null | undefined): boolean =>
      cfg.enabled && streamingStore.containerForPlatform(slug) !== null;
  });

  // Whether the desktop shell can launch this platform locally. Deliberately
  // not folded into `mode`: the badge answers a question about the server, and
  // this one is about the machine the page is open on.
  const isNativeSupported = computed(() => {
    const probed = nativeStore.support;
    return (slug: string | null | undefined): boolean =>
      Boolean(probed) && nativeStore.isSupportedPlatform(slug);
  });

  // Rebuilt when the shelf or a plugin's values change, so a bucket counted
  // from plugin answers follows an install without a reload.
  const getPlugins = computed(() => {
    const plugins = Array.isArray(pluginStore.plugins)
      ? pluginStore.plugins
      : [];
    return (platform: PlatformRef): PlatformPlayProvider[] =>
      pluginProvidersFor(platform, plugins, (id) =>
        pluginStore.settingsFor(id),
      );
  });

  const pluginNames = computed(() => {
    const names = new Map<string, string>();
    const plugins = Array.isArray(pluginStore.plugins)
      ? pluginStore.plugins
      : [];
    for (const plugin of plugins) names.set(plugin.id, plugin.name);
    return names;
  });

  return {
    isPlayable,
    getEmulator,
    isStreamable,
    isNativeSupported,
    getPlugins,
    pluginNames,
  };
}

/** Join plugin names the way the page's language joins a list
 *  ("A and B", "A, B et C"). */
function pluginList(names: string[]): string {
  // The instance keeps its locale as a ref in the composition build and as a
  // string in the legacy one, so both shapes are read here.
  const global = i18n.global as unknown as {
    locale: string | { value: string };
  };
  const tag = (() => {
    try {
      return typeof global.locale === "string"
        ? global.locale
        : global.locale.value;
    } catch {
      return "en";
    }
  })();
  try {
    return new Intl.ListFormat(tag || "en", { type: "conjunction" }).format(
      names,
    );
  } catch {
    return names.join(", ");
  }
}

/** Human-readable tooltip for the play marker. Shared by every platform
 *  surface so the wording stays in lock-step. */
export function playTooltip(
  providers: readonly PlatformPlayProvider[],
): string {
  const t = i18n.global.t;
  const browser = providers.find((provider) => provider.kind === "browser");
  const stream = providers.find((provider) => provider.kind === "stream");
  const plugins = providers.filter((provider) => provider.kind === "plugin");

  if (!browser && !stream && !plugins.length) {
    return t("platform.playable-none");
  }

  // A plugin changes the sentence enough to earn its own: the browser answers
  // name the engine, and the plugin answers name the plugin.
  if (plugins.length) {
    const label = pluginList(plugins.map((provider) => provider.label));
    if (browser && stream) {
      return t("platform.playable-all", {
        emulator: browser.label,
        stream: stream.label,
        label,
      });
    }
    if (browser) {
      return t("platform.playable-browser-plugin", {
        emulator: browser.label,
        label,
      });
    }
    if (stream) {
      return t("platform.playable-stream-plugin", {
        stream: stream.label,
        label,
      });
    }
    return t("platform.playable-plugin", { label });
  }

  if (browser && stream) {
    return t("platform.playable-both", { label: stream.label });
  }
  if (stream) return t("platform.playable-stream", { label: stream.label });

  switch (browser?.emulator) {
    case "ruffle":
      return t("platform.playable-browser-ruffle");
    case "jsdos":
      return t("platform.playable-browser-jsdos");
    case "pico8":
      return t("platform.playable-browser-pico8");
    case "easyrpg":
      return t("platform.playable-browser-easyrpg");
    case "dosbox":
      return t("platform.playable-browser-dosbox");
    default:
      return t("platform.playable-browser-emulatorjs");
  }
}
