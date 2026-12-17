<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { PhMagnifyingGlass, PhX } from '@phosphor-icons/vue';

const props = defineProps({
  modelValue: { type: String, default: '' },
  label: { type: String, default: '搜索' },
  placeholder: { type: String, default: '搜索…' },
  inputId: { type: String, default: '' },
  maxlength: { type: [Number, String], default: undefined },
});

const emit = defineEmits(['update:modelValue', 'submit', 'clear']);

const expanded = ref(false);
const instant = ref(false);
const inputRef = ref(null);
const formRef = ref(null);
let instantFrame = 0;

const hasValue = computed(() => Boolean(props.modelValue && props.modelValue.length > 0));
const isExpanded = computed(() => expanded.value || hasValue.value);

watch(hasValue, value => {
  if (!value && document.activeElement !== inputRef.value) {
    expanded.value = false;
  }
});

function clearInstantFrame() {
  if (instantFrame) {
    window.cancelAnimationFrame(instantFrame);
    instantFrame = 0;
  }
}

function openSearch({ instant: isInstant = false } = {}) {
  clearInstantFrame();
  instant.value = isInstant;
  expanded.value = true;
  if (isInstant) {
    instantFrame = window.requestAnimationFrame(() => {
      instantFrame = window.requestAnimationFrame(() => {
        instantFrame = 0;
        instant.value = false;
      });
    });
  }
  nextTick(() => {
    inputRef.value?.focus();
  });
}

function onTriggerClick() {
  if (!isExpanded.value) {
    openSearch();
    return;
  }
  inputRef.value?.focus();
}

function collapseSearch() {
  expanded.value = false;
  inputRef.value?.blur();
}

function onInput(e) {
  emit('update:modelValue', e.target.value);
}

function onSubmit() {
  if (!isExpanded.value) {
    openSearch();
    return;
  }
  emit('submit');
}

function onCloseClick() {
  if (hasValue.value) {
    emit('update:modelValue', '');
    emit('clear');
    nextTick(() => {
      inputRef.value?.focus();
    });
    return;
  }
  collapseSearch();
}

function onEscape() {
  if (hasValue.value) {
    emit('update:modelValue', '');
    emit('clear');
    return;
  }
  collapseSearch();
}

function onFocusOut(e) {
  if (formRef.value && e.relatedTarget && formRef.value.contains(e.relatedTarget)) return;
  if (!hasValue.value) expanded.value = false;
}

function onGlobalKeydown(e) {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.target;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName) || target?.isContentEditable) return;
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
  e.preventDefault();
  openSearch({ instant: true });
}

onMounted(() => {
  document.addEventListener('keydown', onGlobalKeydown);
});

onUnmounted(() => {
  clearInstantFrame();
  document.removeEventListener('keydown', onGlobalKeydown);
});
</script>

<template>
  <div class="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-panel">
    <div class="ui-floating-search-shell">
      <div
        class="ui-floating-search-pill"
        :class="{ 'is-expanded': isExpanded, 'has-value': hasValue }"
        :data-instant="instant ? '' : null"
      >
        <form
          ref="formRef"
          role="search"
          class="ui-floating-search-track"
          @submit.prevent="onSubmit"
          @focusout="onFocusOut"
        >
          <button
            type="button"
            class="ui-floating-search-trigger"
            :aria-label="label"
            :aria-expanded="isExpanded"
            :title="`${label} (/)`"
            :tabindex="isExpanded ? -1 : 0"
            @mousedown="isExpanded ? $event.preventDefault() : null"
            @click="onTriggerClick"
          >
            <PhMagnifyingGlass class="size-4" aria-hidden="true" />
          </button>
          <input
            :id="inputId || undefined"
            ref="inputRef"
            :value="modelValue"
            type="search"
            class="ui-floating-search-input h-full min-w-0 flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
            :aria-label="label"
            :aria-hidden="!isExpanded"
            :placeholder="placeholder"
            :maxlength="maxlength || undefined"
            :tabindex="isExpanded ? 0 : -1"
            @input="onInput"
            @keydown.escape.prevent="onEscape"
          />
          <button
            type="button"
            class="ui-floating-search-close mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground"
            :aria-label="hasValue ? '清空搜索' : '收起搜索'"
            :aria-hidden="!isExpanded"
            :tabindex="isExpanded ? 0 : -1"
            @mousedown.prevent
            @click="onCloseClick"
          >
            <PhX class="size-3.5" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ui-floating-search-shell {
  display: flex;
  justify-content: center;
  width: min(360px, 100%);
  pointer-events: none;
}

.ui-floating-search-pill {
  position: relative;
  width: 40px;
  height: 40px;
  border-radius: 9999px;
  border: 1px solid color-mix(in srgb, var(--border) 92%, var(--foreground) 6%);
  background: color-mix(in srgb, var(--card) 86%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: var(--elevation-md);
  contain: layout style;
  pointer-events: auto;
  transition:
    width 200ms var(--ease-out),
    border-color 150ms ease,
    background-color 150ms ease,
    transform 160ms var(--ease-out);
}

.ui-floating-search-pill.is-expanded {
  width: 100%;
  background: color-mix(in srgb, var(--card) 92%, transparent);
  transition:
    width 240ms var(--ease-out),
    border-color 150ms ease,
    background-color 150ms ease,
    transform 160ms var(--ease-out);
}

.ui-floating-search-pill::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ring) 22%, transparent);
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms ease-out;
}

.ui-floating-search-pill.is-expanded:focus-within {
  border-color: var(--ring);
}

.ui-floating-search-pill.is-expanded:focus-within::after {
  opacity: 1;
}

.ui-floating-search-track {
  display: flex;
  align-items: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: inherit;
}

.ui-floating-search-trigger {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  height: 100%;
  aspect-ratio: 1;
  border: 0;
  border-radius: 9999px;
  background: transparent;
  color: var(--muted-foreground);
  cursor: pointer;
  transition: color 150ms ease;
}

.ui-floating-search-pill.is-expanded .ui-floating-search-trigger {
  color: var(--foreground);
}

.ui-floating-search-input,
.ui-floating-search-close {
  opacity: 0;
  pointer-events: none;
  transform: translateX(-4px);
  transition:
    opacity 90ms ease-out 0ms,
    transform 90ms ease-out 0ms,
    color 150ms ease,
    background-color 150ms ease;
}

.ui-floating-search-pill.is-expanded .ui-floating-search-input,
.ui-floating-search-pill.is-expanded .ui-floating-search-close {
  opacity: 1;
  pointer-events: auto;
  transform: translateX(0);
  transition:
    opacity 140ms ease-out 60ms,
    transform 180ms var(--ease-out) 60ms,
    color 150ms ease,
    background-color 150ms ease;
}

.ui-floating-search-pill.has-value .ui-floating-search-close {
  color: var(--foreground);
}

.ui-floating-search-pill[data-instant],
.ui-floating-search-pill[data-instant] .ui-floating-search-input,
.ui-floating-search-pill[data-instant] .ui-floating-search-close {
  transition-duration: 0ms;
  transition-delay: 0ms;
}

@media (hover: hover) and (pointer: fine) {
  .ui-floating-search-pill:not(.is-expanded):hover {
    border-color: color-mix(in srgb, var(--border) 70%, var(--foreground) 16%);
    background: color-mix(in srgb, var(--card) 94%, transparent);
  }
  .ui-floating-search-pill:not(.is-expanded):hover .ui-floating-search-trigger {
    color: var(--foreground);
  }
  .ui-floating-search-close:hover {
    background: color-mix(in srgb, var(--muted) 80%, transparent);
    color: var(--foreground);
  }
}

.ui-floating-search-pill:not(.is-expanded):active {
  transform: scale(0.96);
}

.ui-floating-search-pill.is-expanded .ui-floating-search-close:active {
  transform: scale(0.95);
  transition: transform 120ms var(--ease-out) 0ms, color 150ms ease, background-color 150ms ease;
}

.ui-floating-search-trigger:focus-visible,
.ui-floating-search-close:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: -2px;
}

.ui-floating-search-input::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}

@media (prefers-reduced-motion: reduce) {
  .ui-floating-search-pill,
  .ui-floating-search-pill.is-expanded {
    transition: border-color 150ms ease, background-color 150ms ease;
  }
  .ui-floating-search-pill:not(.is-expanded):active {
    transform: none;
  }
  .ui-floating-search-input,
  .ui-floating-search-close,
  .ui-floating-search-pill.is-expanded .ui-floating-search-input,
  .ui-floating-search-pill.is-expanded .ui-floating-search-close,
  .ui-floating-search-pill.is-expanded .ui-floating-search-close:active {
    transform: none;
    transition: opacity 150ms ease, color 150ms ease, background-color 150ms ease;
  }
  .ui-floating-search-pill::after {
    transition: opacity 150ms ease;
  }
}
</style>
