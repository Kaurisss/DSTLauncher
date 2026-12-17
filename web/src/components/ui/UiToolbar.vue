<script setup>
import { onMounted, onUnmounted, useTemplateRef } from 'vue';
import { useElementSize } from '@vueuse/core';
import { cn } from '@/lib/utils';

function estimateInitialToolbarWidth() {
  if (typeof document !== 'undefined') {
    const surface = document.querySelector('[data-slot="app-shell-surface"]');
    if (surface && surface.clientWidth > 0) return Math.max(0, surface.clientWidth - 24);
  }
  if (typeof window !== 'undefined' && window.innerWidth > 0) {
    return window.innerWidth >= 768 ? Math.max(0, window.innerWidth - 256) : Math.max(0, window.innerWidth - 24);
  }
  return 1024;
}

defineProps({
  leadingClass: { type: String, default: '' },
  layoutClass: { type: String, default: '' },
  actionsClass: { type: String, default: '' },
  overlay: { type: Boolean, default: false },
});

const rootRef = useTemplateRef('root');
const blurRef = useTemplateRef('blur');
const { width: toolbarWidth } = useElementSize(rootRef, { width: estimateInitialToolbarWidth(), height: 0 });

let hostEl = null;
let rafId = 0;
let scrolled = false;

function readScrolled() {
  const root = rootRef.value;
  if (!root) return false;
  const direct = root.closest('[data-slot="page-scroll"]');
  if (direct) return direct.scrollTop > 4;
  const card = root.closest('[data-slot="card"]') || root.parentElement;
  if (!card) return false;
  const scrollers = card.querySelectorAll('[data-slot="page-scroll"]');
  for (const el of scrollers) {
    if (el.clientHeight > 0 && el.scrollTop > 4) return true;
  }
  return false;
}

function syncScroll() {
  const next = readScrolled();
  if (next === scrolled) return;
  scrolled = next;
  blurRef.value?.classList.toggle('is-scrolled', scrolled);
}

function onScrollCapture() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    syncScroll();
  });
}

onMounted(() => {
  const root = rootRef.value;
  if (root) {
    const measured = root.getBoundingClientRect().width;
    if (measured > 0) toolbarWidth.value = measured;
  }
  hostEl = root?.closest('[data-slot="card"]') || root?.parentElement || null;
  hostEl?.addEventListener('scroll', onScrollCapture, { capture: true, passive: true });
  syncScroll();
});

onUnmounted(() => {
  hostEl?.removeEventListener('scroll', onScrollCapture, { capture: true });
  if (rafId) window.cancelAnimationFrame(rafId);
});
</script>

<template>
  <div
    ref="root"
    role="region"
    :class="cn('ui-toolbar z-20 min-w-0 shrink-0 rounded-t-xl px-panel pt-panel pb-group', overlay ? 'absolute inset-x-0 top-0' : 'sticky top-0')"
  >
    <div ref="blur" class="ui-toolbar-blur" aria-hidden="true">
      <div class="ui-toolbar-blur-layer ui-toolbar-blur-1" />
      <div class="ui-toolbar-blur-layer ui-toolbar-blur-2" />
      <div class="ui-toolbar-blur-layer ui-toolbar-blur-3" />
      <div class="ui-toolbar-tint" />
    </div>
    <div :class="cn('toolbar-layout relative z-10 flex min-w-0 flex-nowrap items-center justify-between gap-group', layoutClass)">
      <div :class="cn('toolbar-leading flex min-w-0 flex-1 flex-nowrap items-center gap-related', leadingClass)"><slot :width="toolbarWidth" /></div>
      <div v-if="$slots.actions" :class="cn('ml-auto flex shrink-0 flex-nowrap items-center gap-related', actionsClass)"><slot name="actions" :width="toolbarWidth" /></div>
    </div>
  </div>
</template>

<style scoped>
.ui-toolbar-blur {
  position: absolute;
  inset: 0 0 -20px 0;
  z-index: 0;
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  pointer-events: none;
}

.ui-toolbar-blur-layer,
.ui-toolbar-tint {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  opacity: 0;
  visibility: hidden;
  transition: opacity 160ms ease-out, visibility 0s linear 160ms;
}

.ui-toolbar-blur.is-scrolled .ui-toolbar-blur-layer,
.ui-toolbar-blur.is-scrolled .ui-toolbar-tint {
  opacity: 1;
  visibility: visible;
  transition: opacity 180ms ease-out, visibility 0s linear 0s;
}

.ui-toolbar-blur-1 {
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  mask-image: linear-gradient(to bottom, black 0%, black 66%, transparent 100%);
  -webkit-mask-image: linear-gradient(to bottom, black 0%, black 66%, transparent 100%);
}

.ui-toolbar-blur-2 {
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  mask-image: linear-gradient(to bottom, black 0%, black 44%, transparent 78%);
  -webkit-mask-image: linear-gradient(to bottom, black 0%, black 44%, transparent 78%);
}

.ui-toolbar-blur-3 {
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  mask-image: linear-gradient(to bottom, black 0%, black 18%, transparent 50%);
  -webkit-mask-image: linear-gradient(to bottom, black 0%, black 18%, transparent 50%);
}

.ui-toolbar-tint {
  background: linear-gradient(
    to bottom,
    color-mix(in oklch, var(--card) 90%, transparent) 0%,
    color-mix(in oklch, var(--card) 66%, transparent) 48%,
    color-mix(in oklch, var(--card) 22%, transparent) 78%,
    transparent 100%
  );
}

.ui-toolbar :deep([data-slot="input"]),
.ui-toolbar :deep([data-slot="select-trigger"]),
.ui-toolbar :deep([data-slot="button"][data-variant="outline"]) {
  background: color-mix(in oklch, var(--card) 88%, transparent);
  border-color: var(--border);
}

@media (hover: hover) {
  .ui-toolbar :deep([data-slot="select-trigger"]:hover:not(:disabled)),
  .ui-toolbar :deep([data-slot="button"][data-variant="outline"]:hover:not(:disabled)) {
    background: color-mix(in oklch, var(--muted) 88%, transparent);
  }
}

.ui-toolbar :deep(.seg) {
  background: color-mix(in oklch, var(--muted) 86%, transparent);
  border-color: var(--border);
}
</style>
