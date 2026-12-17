<script setup>
import { computed, useAttrs, useTemplateRef } from 'vue';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon.vue';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

defineOptions({ inheritAttrs: false });

const props = defineProps({
  label: { type: String, required: true },
  text: { type: String, default: '' },
  reserveLabels: { type: Array, default: () => [] },
  labelClass: { type: String, default: '' },
  showLabel: { type: [Boolean, String], default: false },
  icon: { type: String, required: true },
  tip: { type: String, default: '' },
  iconClass: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  variant: { type: String, default: undefined },
  type: { type: String, default: 'button' },
  as: { type: String, default: 'button' },
});

const RESPONSIVE_BUTTON = {
  sm: 'w-7 px-0 sm:w-auto sm:ps-2 sm:pe-related',
  md: 'w-7 px-0 md:w-auto md:ps-2 md:pe-related',
  lg: 'w-7 px-0 lg:w-auto lg:ps-2 lg:pe-related',
  xl: 'w-7 px-0 xl:w-auto xl:ps-2 xl:pe-related',
};

const RESPONSIVE_TEXT = {
  sm: 'hidden sm:inline',
  md: 'hidden md:inline',
  lg: 'hidden lg:inline',
  xl: 'hidden xl:inline',
};

const attrs = useAttrs();
const buttonAttrs = computed(() => {
  const { class: _class, ...rest } = attrs;
  return rest;
});
const displayText = computed(() => props.text || props.label);
const hasLabel = computed(() => props.showLabel === true || props.showLabel in RESPONSIVE_BUTTON);
const buttonSize = computed(() => (hasLabel.value ? 'sm' : 'icon-sm'));
const responsiveButtonClass = computed(() => (typeof props.showLabel === 'string' ? RESPONSIVE_BUTTON[props.showLabel] || '' : ''));
const responsiveLabelClass = computed(() => (typeof props.showLabel === 'string' ? RESPONSIVE_TEXT[props.showLabel] || '' : ''));
const combinedLabelClass = computed(() => [responsiveLabelClass.value, props.labelClass].filter(Boolean));
const hiddenReserveLabels = computed(() => props.reserveLabels.filter(item => item && item !== displayText.value));
const showTooltip = computed(() => props.showLabel !== true || !!props.tip || (!!props.text && props.text !== props.label));
const button = useTemplateRef('button');

function focus() {
  button.value?.$el?.focus?.();
}

defineExpose({ focus });
</script>

<template>
  <TooltipProvider v-if="showTooltip">
    <Tooltip>
      <TooltipTrigger
        as="span"
        :as-child="!disabled"
        class="inline-flex"
        :class="attrs.class"
        :tabindex="disabled ? 0 : undefined"
      >
        <Button
          ref="button"
          :as="as"
          :type="as === 'button' ? type : undefined"
          :variant="variant"
          :size="buttonSize"
          :class="responsiveButtonClass"
          :aria-label="label"
          :disabled="disabled"
          v-bind="buttonAttrs"
        >
          <Icon :name="icon" :size="hasLabel ? 14 : 16" :class="iconClass" />
          <span v-if="hasLabel && hiddenReserveLabels.length" class="button-labels" :class="combinedLabelClass">
            <span>{{ displayText }}</span>
            <span v-for="(item, idx) in hiddenReserveLabels" :key="idx" aria-hidden="true" data-hidden>{{ item }}</span>
          </span>
          <span v-else-if="hasLabel" :class="combinedLabelClass">{{ displayText }}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{{ tip || label }}</TooltipContent>
    </Tooltip>
  </TooltipProvider>
  <Button
    v-else
    ref="button"
    :as="as"
    :type="as === 'button' ? type : undefined"
    :variant="variant"
    :size="buttonSize"
    :class="['ps-2 pe-related', attrs.class]"
    :aria-label="label"
    :disabled="disabled"
    v-bind="buttonAttrs"
  >
    <Icon :name="icon" :size="14" :class="iconClass" />
    <span v-if="hiddenReserveLabels.length" class="button-labels" :class="props.labelClass">
      <span>{{ displayText }}</span>
      <span v-for="(item, idx) in hiddenReserveLabels" :key="idx" aria-hidden="true" data-hidden>{{ item }}</span>
    </span>
    <span v-else :class="props.labelClass">{{ displayText }}</span>
  </Button>
</template>
