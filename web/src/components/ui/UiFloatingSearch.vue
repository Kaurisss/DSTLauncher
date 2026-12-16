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
const inputRef = ref(null);
const formRef = ref(null);

const hasValue = computed(() => Boolean(props.modelValue && props.modelValue.length > 0));
const isExpanded = computed(() => expanded.value || hasValue.value);

watch(hasValue, value => {
  if (!value && document.activeElement !== inputRef.value) {
    expanded.value = false;
  }
});

function openSearch() {
  expanded.value = true;
  nextTick(() => {
    inputRef.value?.focus();
  });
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
  openSearch();
}

onMounted(() => {
  document.addEventListener('keydown', onGlobalKeydown);
});

onUnmounted(() => {
  document.removeEventListener('keydown', onGlobalKeydown);
});
</script>

<template>
  <div class="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-panel">
    <div class="ui-floating-search-shell relative flex h-10 items-center justify-center" :class="{ 'is-expanded': isExpanded }">
      <button
        type="button"
        class="ui-floating-search-fab flex size-10 items-center justify-center rounded-full"
        :aria-label="label"
        :aria-expanded="isExpanded"
        :title="`${label} (/)`"
        :tabindex="isExpanded ? -1 : 0"
        @click="openSearch"
      >
        <PhMagnifyingGlass class="size-4" aria-hidden="true" />
      </button>

      <form
        ref="formRef"
        role="search"
        class="ui-floating-search-bar absolute inset-0 flex h-10 items-center rounded-full"
        :class="{ 'has-value': hasValue }"
        @submit.prevent="onSubmit"
        @focusout="onFocusOut"
      >
        <button
          type="button"
          class="ui-floating-search-icon flex size-10 shrink-0 items-center justify-center rounded-full"
          :aria-label="label"
          :tabindex="-1"
          @mousedown.prevent
          @click="openSearch"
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
          :tabindex="isExpanded ? 0 : -1"
          @mousedown.prevent
          @click="onCloseClick"
        >
          <PhX class="size-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  </div>
</template>

<style scoped>
.ui-floating-search-shell {
  width: min(360px, 100%);
  pointer-events: none;
}

.ui-floating-search-fab {
  position: relative;
  pointer-events: auto;
  cursor: pointer;
  color: var(--muted-foreground);
  border: 1px solid color-mix(in oklch, var(--border) 92%, var(--foreground) 6%);
  background: color-mix(in oklch, var(--card) 84%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: var(--elevation-md);
  opacity: 1;
  visibility: visible;
  transform: scale(1);
  transition:
    opacity 140ms ease-out,
    transform 160ms cubic-bezier(0.23, 1, 0.32, 1),
    visibility 0s linear 0s;
}

.ui-floating-search-shell.is-expanded .ui-floating-search-fab {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: scale(0.85);
  transition:
    opacity 120ms ease-out,
    transform 140ms cubic-bezier(0.23, 1, 0.32, 1),
    visibility 0s linear 140ms;
}

.ui-floating-search-bar {
  pointer-events: none;
  border: 1px solid color-mix(in oklch, var(--border) 92%, var(--foreground) 6%);
  background: color-mix(in oklch, var(--card) 90%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: var(--elevation-md);
  opacity: 0;
  visibility: hidden;
  transform: scale(0.88, 0.94);
  transition:
    opacity 140ms ease-out,
    transform 180ms cubic-bezier(0.23, 1, 0.32, 1),
    visibility 0s linear 180ms;
}

.ui-floating-search-shell.is-expanded .ui-floating-search-bar {
  pointer-events: auto;
  opacity: 1;
  visibility: visible;
  transform: scale(1, 1);
  transition:
    opacity 150ms ease-out,
    transform 180ms cubic-bezier(0.23, 1, 0.32, 1),
    visibility 0s linear 0s;
}

.ui-floating-search-bar::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: 0 0 0 3px color-mix(in oklch, var(--ring) 22%, transparent);
  opacity: 0;
  pointer-events: none;
  transition: opacity 140ms ease-out;
}

.ui-floating-search-bar:focus-within {
  border-color: var(--ring);
}

.ui-floating-search-bar:focus-within::after {
  opacity: 1;
}

.ui-floating-search-icon {
  color: var(--foreground);
  cursor: pointer;
}

.ui-floating-search-close {
  transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1);
}

@media (hover: hover) and (pointer: fine) {
  .ui-floating-search-fab:hover {
    border-color: color-mix(in oklch, var(--border) 70%, var(--foreground) 16%);
    background: color-mix(in oklch, var(--card) 92%, transparent);
    color: var(--foreground);
  }
  .ui-floating-search-close:hover {
    background: color-mix(in oklch, var(--muted) 80%, transparent);
    color: var(--foreground);
  }
}

.ui-floating-search-fab:active,
.ui-floating-search-close:active {
  transform: scale(0.95);
}

.ui-floating-search-fab:focus-visible,
.ui-floating-search-close:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: -2px;
}

.ui-floating-search-input::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}

@media (prefers-reduced-motion: reduce) {
  .ui-floating-search-fab,
  .ui-floating-search-bar,
  .ui-floating-search-bar::after,
  .ui-floating-search-close {
    transition: none;
  }
}
</style>
