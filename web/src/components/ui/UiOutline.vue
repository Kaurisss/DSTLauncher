<script setup>
import { computed } from 'vue';
import { Skeleton } from '@/components/ui/skeleton';

const props = defineProps({
  title: { type: String, default: '' },
  items: { type: Array, default: () => [] },
  groups: { type: Array, default: null },
  activeId: { type: String, default: '' },
  currentValue: { type: String, default: 'true' },
  ariaLabel: { type: String, default: '目录' },
  loading: { type: Boolean, default: false },
  skeletonWidths: {
    type: Array,
    default: () => ['w-12', 'w-16', 'w-10', 'w-14', 'w-12'],
  },
});

const emit = defineEmits(['select', 'preload']);

const normalizedGroups = computed(() => {
  if (Array.isArray(props.groups)) {
    return props.groups.filter(group => Array.isArray(group?.items) && group.items.length > 0);
  }
  if (!props.items.length) return [];
  return [{ key: 'default', title: props.title, items: props.items }];
});

function badgeClass(tone) {
  if (tone === 'success') return 'ml-auto shrink-0 text-2xs font-semibold text-success tabular-nums';
  if (tone === 'warning') return 'ml-auto inline-flex h-5 shrink-0 items-center rounded-sm bg-warning-soft px-tight text-2xs font-medium leading-none text-warning';
  return 'ml-auto shrink-0 text-2xs text-muted-foreground tabular-nums';
}
</script>

<template>
  <div v-if="loading" class="ui-outline" aria-hidden="true">
    <div v-if="title" class="ui-outline-title">{{ title }}</div>
    <div
      v-for="(w, idx) in skeletonWidths"
      :key="idx"
      class="flex h-[30px] shrink-0 items-center gap-related px-related"
    >
      <Skeleton class="size-1.5 shrink-0 rounded-full" />
      <Skeleton class="h-3 rounded-sm" :class="w" />
    </div>
  </div>
  <nav v-else-if="normalizedGroups.length" class="ui-outline" :aria-label="ariaLabel">
    <template v-for="(group, groupIndex) in normalizedGroups" :key="group.key ?? groupIndex">
      <div v-if="groupIndex > 0" class="ui-outline-sep" aria-hidden="true" />
      <div v-if="group.title" class="ui-outline-title">{{ group.title }}</div>
      <button
        v-for="item in group.items"
        :key="item.id"
        type="button"
        class="ui-outline-link"
        :data-active="activeId === item.id ? '' : undefined"
        :aria-current="activeId === item.id ? currentValue : undefined"
        :disabled="!!item.disabled"
        @pointerenter="emit('preload', item)"
        @focus="emit('preload', item)"
        @click="emit('select', item.id, item)"
      >
        <span class="ui-outline-dot" aria-hidden="true" />
        <span class="truncate">{{ item.label }}</span>
        <span
          v-if="item.badge !== undefined && item.badge !== null && item.badge !== ''"
          :class="badgeClass(item.badgeTone)"
          :aria-label="item.badgeAriaLabel || undefined"
        >
          {{ item.badge }}
        </span>
      </button>
    </template>
  </nav>
</template>

<style scoped>
.ui-outline {
  display: flex;
  flex-direction: column;
  gap: var(--space-tight);
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: calc(var(--outline-top-offset, 0px) + var(--space-related)) 0 var(--space-panel) var(--space-panel);
}

.ui-outline-title {
  padding: 0 var(--space-related) var(--space-tight);
  font-size: var(--text-2xs);
  font-weight: 500;
  color: var(--muted-foreground);
  opacity: .75;
}

.ui-outline-sep {
  height: 1px;
  margin: var(--space-related);
  background: color-mix(in oklch, var(--border) 70%, transparent);
  flex-shrink: 0;
}

.ui-outline-link {
  display: flex;
  align-items: center;
  gap: var(--space-related);
  height: 30px;
  padding: 0 var(--space-related);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--muted-foreground);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  text-align: left;
  cursor: pointer;
  flex-shrink: 0;
}

.ui-outline-dot {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  flex-shrink: 0;
  background: var(--border);
  transform: scale(0.75);
  transition: transform 180ms cubic-bezier(0.23, 1, 0.32, 1);
}

.ui-outline-link[data-active] {
  color: var(--foreground);
}

.ui-outline-link[data-active] .ui-outline-dot {
  background: var(--primary);
  transform: scale(1);
}

@media (hover: hover) {
  .ui-outline-link:hover:not(:disabled):not([data-active]) {
    color: var(--foreground);
  }
}

.ui-outline-link:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: -2px;
}

.ui-outline-link:disabled {
  opacity: .34;
  cursor: default;
}

@media (max-width: 720px) {
  .ui-outline {
    flex-direction: row;
    align-items: center;
    overflow-x: auto;
    overflow-y: hidden;
    padding: calc(var(--outline-top-offset, 0px) + var(--space-tight)) var(--space-group) var(--space-related);
  }

  .ui-outline-title {
    display: none;
  }

  .ui-outline-sep {
    width: 1px;
    height: 16px;
    margin: 0 var(--space-tight);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-outline-dot {
    transition: none;
  }
}
</style>
