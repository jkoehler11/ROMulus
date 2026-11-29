import type { Meta, StoryObj } from "@storybook/vue3-vite";
import type { PlatformPlayProvider } from "@/composables/usePlatformPlayable";
import PlayModeBadge from "./PlayModeBadge.vue";

const meta: Meta<typeof PlayModeBadge> = {
  title: "Platforms/PlayModeBadge",
  component: PlayModeBadge,
};

export default meta;
type Story = StoryObj<typeof PlayModeBadge>;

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

export const Browser: Story = {
  args: { providers: [browser] },
};

export const Stream: Story = {
  args: { providers: [stream] },
};

export const Both: Story = {
  args: { providers: [browser, stream] },
};

export const Plugin: Story = {
  args: { providers: [arcade] },
};

export const BrowserAndPlugin: Story = {
  args: { providers: [browser, arcade] },
};

export const AllThree: Story = {
  args: { providers: [browser, stream, arcade] },
};

export const Large: Story = {
  args: { providers: [browser, stream, arcade], size: 96 },
};
