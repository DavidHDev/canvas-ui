<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

import {
  createParticleSelect,
  type ParticleSelectInstance,
  type ParticleSelectOptions,
} from "./ParticleSelectVanilla";

type Props = Omit<ParticleSelectOptions, "value" | "onChange" | "onOpenChange"> & {
  modelValue?: string | null;
};

const props = withDefaults(defineProps<Props>(), {
  modelValue: undefined,
  disabled: undefined,
  swatches: undefined,
});

const emit = defineEmits<{
  "update:modelValue": [value: string];
  change: [value: string];
  openChange: [open: boolean];
}>();

const rootEl = ref<HTMLDivElement | null>(null);
let instance: ParticleSelectInstance | null = null;

function options(): ParticleSelectOptions {
  const { modelValue, ...rest } = props;
  return {
    ...rest,
    value: modelValue,
    onChange: (value) => {
      emit("update:modelValue", value);
      emit("change", value);
    },
    onOpenChange: (open) => emit("openChange", open),
  };
}

onMounted(() => {
  if (!rootEl.value) return;
  instance = createParticleSelect({ root: rootEl.value }, options());
});

onBeforeUnmount(() => {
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
  <div
    ref="rootEl"
    style="display: inline-block; vertical-align: middle; min-height: 40px"
  />
</template>
