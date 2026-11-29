<script setup lang="ts">
// PlayModeBadge: the play marker on a platform surface. One filled play glyph
// per player, sliced like a pie: green for the in-browser player, romm-blue for
// streaming, the brand accent for a plugin that can start the platform itself.
// A platform a plugin can start answers a press; the rest are an indicator, so
// a tile with no plugin behaves exactly as it did.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { openPluginHref } from "@/composables/usePluginActions";
import {
  type PlatformPlayProvider,
  playTooltip,
} from "@/composables/usePlatformPlayable";
import RIcon from "@/lib/primitives/RIcon/RIcon.vue";
import RTooltip from "@/lib/structural/RTooltip/RTooltip.vue";

defineOptions({ inheritAttrs: false });

interface Props {
  providers: PlatformPlayProvider[];
  size?: number;
}

const props = withDefaults(defineProps<Props>(), { size: 16 });
const { t } = useI18n();

const TONES: Record<PlatformPlayProvider["kind"], string> = {
  browser: "success",
  stream: "romm-blue",
  plugin: "accent",
};

/** A pie slice for the glyph at `index`, or undefined for the whole glyph. */
function sliceClip(index: number, count: number): string | undefined {
  if (index === 0 || count < 2) return undefined;
  if (count === 2) return "polygon(100% 0, 100% 100%, 0 100%)";
  if (index === 1) return "polygon(50% 50%, 100% 0, 100% 100%)";
  return "polygon(50% 50%, 0 100%, 0 0)";
}

/** One glyph per player. Two players make the diagonal split the streaming
 *  marker was drawn with; three make thirds. */
const slices = computed<{ tone: string; clip: string | undefined }[]>(() => {
  const unique = [...new Set(props.providers.map((p) => TONES[p.kind]))];
  return unique.map((tone, index) => ({
    tone,
    clip: sliceClip(index, unique.length),
  }));
});

const label = computed(() => playTooltip(props.providers));

/** The plugin that can start this platform, when one can: the marker becomes a
 *  button rather than a label. */
const action = computed(
  () => props.providers.find((provider) => provider.href) ?? null,
);

const hint = computed(() =>
  action.value
    ? `${label.value} · ${t("platform.playable-open")}`
    : label.value,
);

// RIcon hides itself from assistive tech, so the wrapper carries the name.
const sizePx = computed(() => `${props.size}px`);

function open(event: MouseEvent) {
  // The marker sits inside a tile's link: without both, the press would
  // navigate to the platform page and the plugin would never be reached.
  event.preventDefault();
  event.stopPropagation();
  const target = action.value;
  if (!target?.href) return;
  openPluginHref(target.href, target.open);
}
</script>

<template>
  <button
    v-if="action"
    v-bind="$attrs"
    type="button"
    class="play-mode-badge play-mode-badge--action"
    :style="{ width: sizePx, height: sizePx }"
    :aria-label="label"
    @click="open"
  >
    <RIcon
      v-for="slice in slices"
      :key="slice.tone"
      icon="mdi-play-circle"
      :size="size"
      :color="slice.tone"
      :style="{ clipPath: slice.clip }"
    />
    <RTooltip activator="parent" :text="hint" location="top" />
  </button>

  <span
    v-else
    v-bind="$attrs"
    class="play-mode-badge"
    :style="{ width: sizePx, height: sizePx }"
    role="img"
    :aria-label="label"
  >
    <RIcon
      v-for="slice in slices"
      :key="slice.tone"
      icon="mdi-play-circle"
      :size="size"
      :color="slice.tone"
      :style="{ clipPath: slice.clip }"
    />
    <RTooltip activator="parent" :text="hint" location="top" />
  </span>
</template>

<style scoped>
.play-mode-badge {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 0;
}

/* The extra glyphs sit on the first one's footprint, each clipped to its own
   slice of the circle, so the play triangle stays knocked out on every slice
   whatever sits behind the badge. */
.play-mode-badge .r-icon + .r-icon {
  position: absolute;
  inset: 0;
}

.play-mode-badge--action {
  appearance: none;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.play-mode-badge--action:hover {
  filter: brightness(1.15);
}

.play-mode-badge--action:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 2px;
  border-radius: 50%;
}
</style>
