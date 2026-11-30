import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginSchema } from "@/__generated__";
import { usePluginStore } from "@/stores/plugins";

const getPlugins = vi.hoisted(() => vi.fn());
const addPlugin = vi.hoisted(() => vi.fn());
const deletePlugin = vi.hoisted(() => vi.fn());
const checkUpdate = vi.hoisted(() => vi.fn());
const updatePlugin = vi.hoisted(() => vi.fn());

vi.mock("@/services/api/plugin", () => ({
  default: { getPlugins, addPlugin, deletePlugin, checkUpdate, updatePlugin },
}));

const rommdeck: PluginSchema = {
  id: "rommdeck",
  name: "RommDeck",
  version: "1.0.0",
  actions: [
    {
      id: "open",
      label: "Open in RommDeck",
      url: "rommdeck://open?rom={rom_id}",
      open: "new-tab",
      slot: "game.play",
      platforms: [],
    },
  ],
};

describe("plugin store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    getPlugins.mockReset().mockResolvedValue({ data: [] });
    addPlugin.mockReset().mockResolvedValue({ data: rommdeck });
    deletePlugin.mockReset().mockResolvedValue({ data: null });
    checkUpdate.mockReset().mockResolvedValue({
      data: {
        id: "rommdeck",
        installed_version: "1.0.0",
        latest_version: "1.1.0",
        update_available: true,
        note: null,
      },
    });
    updatePlugin.mockReset().mockResolvedValue({
      data: { ...rommdeck, version: "1.1.0" },
    });
  });

  it("reads the shelf once per session", async () => {
    await usePluginStore().load();
    await usePluginStore().load();

    expect(getPlugins).toHaveBeenCalledTimes(1);
  });

  // The shell asks as soon as a user is signed in, which on a cold visit is
  // after the login screen already asked and was refused. Latching that refusal
  // hid every plugin for the rest of the session.
  it("retries after a read the server refused", async () => {
    const store = usePluginStore();
    getPlugins.mockRejectedValue({ response: { status: 401 } });

    await store.load();
    expect(store.plugins).toEqual([]);

    getPlugins.mockResolvedValue({ data: [rommdeck] });
    await store.load();

    expect(store.plugins.map((plugin) => plugin.id)).toEqual(["rommdeck"]);
  });

  it("asks once while a read is in flight", async () => {
    const store = usePluginStore();

    await Promise.all([store.load(), store.load(), store.load()]);

    expect(getPlugins).toHaveBeenCalledTimes(1);
  });

  it("forgets the shelf on a sign-out, so the next user reads their own", async () => {
    const store = usePluginStore();
    await store.load();

    store.forget();
    await store.load();

    expect(getPlugins).toHaveBeenCalledTimes(2);
  });

  it("shows the new plugin after installing one", async () => {
    const store = usePluginStore();
    await store.load();
    getPlugins.mockResolvedValue({ data: [rommdeck] });

    const result = await store.install({ manifest: { id: "rommdeck" } });

    expect(result.ok).toBe(true);
    expect(store.plugins.map((plugin) => plugin.id)).toEqual(["rommdeck"]);
  });

  it("reports why the server refused an install", async () => {
    addPlugin.mockRejectedValue({
      response: { data: { detail: "RommDeck is already installed" } },
    });

    const result = await usePluginStore().install({
      url: "https://example.com",
    });

    expect(result).toEqual({
      ok: false,
      message: "RommDeck is already installed",
    });
  });

  it("drops a plugin from the shelf after removing it", async () => {
    const store = usePluginStore();
    getPlugins.mockResolvedValue({ data: [rommdeck] });
    await store.load();
    getPlugins.mockResolvedValue({ data: [] });

    const result = await store.remove("rommdeck");

    expect(result.ok).toBe(true);
    expect(deletePlugin).toHaveBeenCalledWith("rommdeck");
    expect(store.plugins).toEqual([]);
  });

  it("keeps what a check found, so the list can mark it", async () => {
    const store = usePluginStore();
    await store.load();

    const result = await store.checkUpdate("rommdeck");

    expect(result.ok).toBe(true);
    expect(checkUpdate).toHaveBeenCalledWith("rommdeck");
    expect(store.updates["rommdeck"]?.latest_version).toBe("1.1.0");
    expect(store.updates["rommdeck"]?.update_available).toBe(true);
    expect(store.checking).toBe("");
  });

  it("says why a check could not answer, without losing the shelf", async () => {
    getPlugins.mockResolvedValue({ data: [rommdeck] });
    const store = usePluginStore();
    await store.load();
    checkUpdate.mockRejectedValue({
      response: { data: { detail: "Administrator privileges required" } },
    });

    const result = await store.checkUpdate("rommdeck");

    expect(result).toEqual({
      ok: false,
      message: "Administrator privileges required",
    });
    expect(store.plugins.map((plugin) => plugin.id)).toEqual(["rommdeck"]);
    expect(store.checking).toBe("");
  });

  it("re-reads the shelf after an update and says it is current", async () => {
    const store = usePluginStore();
    getPlugins.mockResolvedValue({ data: [rommdeck] });
    await store.load();
    getPlugins.mockResolvedValue({ data: [{ ...rommdeck, version: "1.1.0" }] });

    const result = await store.update("rommdeck");

    expect(result.ok).toBe(true);
    expect(updatePlugin).toHaveBeenCalledWith("rommdeck");
    expect(store.plugins[0]?.version).toBe("1.1.0");
    expect(store.updates["rommdeck"]?.installed_version).toBe("1.1.0");
    expect(store.updates["rommdeck"]?.update_available).toBe(false);
    expect(store.updating).toBe("");
  });

  it("reports why an update was refused", async () => {
    updatePlugin.mockRejectedValue({
      response: { data: { detail: "The plugin's source answered 404" } },
    });

    const result = await usePluginStore().update("rommdeck");

    expect(result).toEqual({
      ok: false,
      message: "The plugin's source answered 404",
    });
  });
});
