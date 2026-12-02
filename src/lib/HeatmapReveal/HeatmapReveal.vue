<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

import {
  createHeatmapReveal,
  supportsHtmlInCanvas,
  type HeatmapRevealInstance,
  type HeatmapRevealOptions,
} from "./HeatmapRevealVanilla";

type Props = Omit<HeatmapRevealOptions, "onRevealed">;

const props = withDefaults(defineProps<Props>(), {
  loading: undefined,
  fill: undefined,
});

const emit = defineEmits<{
  revealed: [];
}>();

const sourceEl = ref<HTMLCanvasElement | null>(null);
const contentEl = ref<HTMLDivElement | null>(null);
const outputEl = ref<HTMLCanvasElement | null>(null);
const supported = ref(false);
const failed = ref(false);
const native = computed(
  () => supported.value && !failed.value && (props.layer ?? "page") === "page",
);
const contentStyle = {
  display: "flow-root",
  width: "100%",
  height: props.fill ? "100%" : undefined,
  overflow: props.fill ? "auto" : undefined,
  opacity: props.loading ? "0" : undefined,
};
const sourceStyle = {
  display: "block",
  width: "100%",
  height: props.fill ? "100%" : undefined,
};

let instance: HeatmapRevealInstance | null = null;
let disposed = false;
let ready = false;
let generation = 0;

function options(): HeatmapRevealOptions {
  return { ...props, onRevealed: () => emit("revealed") };
}

async function mount() {
  const id = ++generation;
  instance?.destroy();
  instance = null;
  await nextTick();
  if (disposed || id !== generation || !contentEl.value || !outputEl.value) return;
  instance = createHeatmapReveal(
    {
      source: native.value ? sourceEl.value : null,
      content: contentEl.value,
      output: outputEl.value,
    },
    options(),
  );
  if (!instance) {
    if (native.value) failed.value = true;
    else contentEl.value.style.opacity = "";
  }
}

onMounted(() => {
  supported.value = supportsHtmlInCanvas();
  ready = true;
  void mount();
});

watch(native, () => {
  if (ready) void mount();
});

onBeforeUnmount(() => {
  disposed = true;
  instance?.destroy();
  instance = null;
});

watch(
  () => ({ ...props }),
  () => instance?.setOptions(options()),
  { deep: true },
);
</script>

<template>
  <div style="position: relative; isolation: isolate">
    <canvas
      v-if="native"
      ref="sourceEl"
      layoutsubtree="true"
      :style="sourceStyle"
    >
      <div ref="contentEl" :style="contentStyle">
        <slot />
      </div>
    </canvas>
    <div v-else ref="contentEl" :style="contentStyle">
      <slot />
    </div>
    <canvas
      ref="outputEl"
      aria-hidden="true"
      style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none"
    />
  </div>
</template>
