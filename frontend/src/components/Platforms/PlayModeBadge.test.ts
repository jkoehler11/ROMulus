import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformPlayProvider } from "@/composables/usePlatformPlayable";
import PlayModeBadge from "./PlayModeBadge.vue";

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));
// playTooltip reads the app's i18n instance, which a component test does not
// install; the keys it returns are what the assertions read anyway.
vi.mock("@/locales", () => ({
  default: {
    global: {
      locale: { value: "en" },
      t: (key: string, params?: Record<string, unknown>) =>
        params ? `${key}:${JSON.stringify(params)}` : key,
    },
  },
}));

const browser: PlatformPlayProvider = {
  kind: "browser",
  label: "EmulatorJS",
  emulator: "emulatorjs",
};
const stream: PlatformPlayProvider = { kind: "stream", label: "PCSX2" };
const arcade: PlatformPlayProvider = {
  kind: "plugin",
  label: "RomMArcade",
  pluginId: "rommarcade",
  icon: "mdi-gamepad-variant",
  href: "rommarcade://open?platform=gba",
  open: "new-tab",
  action: "Play in RomMArcade",
};

function mountBadge(providers: PlatformPlayProvider[], size?: number) {
  return mount(PlayModeBadge, {
    props: { providers, ...(size ? { size } : {}) },
  });
}

describe("PlayModeBadge", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("draws one glyph for the in-browser player", () => {
    const wrapper = mountBadge([browser]);

    const badge = wrapper.find("span.play-mode-badge");
    expect(badge.exists()).toBe(true);
    expect(badge.attributes("aria-label")).toBe(
      "platform.playable-browser-emulatorjs",
    );
    expect(badge.attributes("role")).toBe("img");
    expect(badge.findAll(".r-icon")).toHaveLength(1);
  });

  it("splits the glyph when a platform streams too", () => {
    const wrapper = mountBadge([browser, stream]);

    const icons = wrapper.findAll(".r-icon");
    expect(icons).toHaveLength(2);
    expect(icons[0]?.attributes("style")).not.toContain("clip-path");
    expect(icons[1]?.attributes("style")).toContain("clip-path");
    expect(wrapper.find("span").attributes("aria-label")).toBe(
      'platform.playable-both:{"label":"PCSX2"}',
    );
  });

  it("slices the glyph in three when a plugin can start the platform", () => {
    const wrapper = mountBadge([browser, stream, arcade]);

    const icons = wrapper.findAll(".r-icon");
    expect(icons).toHaveLength(3);
    expect(icons[2]?.attributes("style")).toContain("clip-path");
  });

  it("answers a press when a plugin can start the platform", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const wrapper = mountBadge([browser, arcade], 16);

    const button = wrapper.find("button.play-mode-badge");
    expect(button.exists()).toBe(true);
    expect(button.attributes("aria-label")).toBe(
      'platform.playable-browser-plugin:{"emulator":"EmulatorJS","label":"RomMArcade"}',
    );

    await button.trigger("click");

    expect(open).toHaveBeenCalledWith(
      "rommarcade://open?platform=gba",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("swallows the press so the tile's link does not navigate", () => {
    vi.spyOn(window, "open").mockImplementation(() => null);
    const wrapper = mountBadge([arcade]);
    const button = wrapper.find("button.play-mode-badge").element;

    const press = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    button.dispatchEvent(press);

    expect(press.defaultPrevented).toBe(true);
  });

  it("stays an indicator when no plugin can start the platform", () => {
    const wrapper = mountBadge([browser, stream]);

    expect(wrapper.find("button").exists()).toBe(false);
  });
});
