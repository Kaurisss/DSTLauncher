<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { useClipboard } from '@vueuse/core';
import { PhCaretDown, PhCheck, PhCopy, PhWarning } from '@phosphor-icons/vue';

import { Button } from '@/components/ui/button';
import IconAction from '@/components/ui/IconAction.vue';
import { roomShardLabel } from '@/lib/format.js';
import { guard, toast } from '@/lib/toast.js';

const MODE_SHORT = {
  survival: '生存',
  endless: '无尽',
  wilderness: '荒野',
  relaxed: '轻松',
};

const props = defineProps({
  room: { type: Object, required: true },
  selected: { type: Boolean, default: false },
});

defineEmits(['select', 'edit', 'remove', 'upload']);

const expanded = ref(false);
const copiedShard = ref('');
let copiedTimer = null;

const { copy, isSupported: clipboardSupported } = useClipboard({ legacy: true });

const shards = computed(() => props.room.shards || []);
const enabledShards = computed(() => shards.value.filter(s => !s.disabled));
const runningCount = computed(() => (props.room.statuses || []).filter(s => s.state === 'running').length);
const running = computed(() => runningCount.value > 0);
const modeLabel = computed(() => MODE_SHORT[props.room.gameMode] || props.room.gameMode);
const primaryPort = computed(() => {
  const master = shards.value.find(s => s.isMaster && !s.disabled) || enabledShards.value[0];
  return master?.serverPort || null;
});
const statusText = computed(() => {
  if (!running.value) return '已停止';
  return enabledShards.value.length > 1 ? `运行中 ${runningCount.value}/${enabledShards.value.length}` : '运行中';
});

const shardLabel = s => roomShardLabel(props.room, s);

function shardStatus(shard) {
  if (shard.disabled) return 'disabled';
  const hit = (props.room.statuses || []).find(s => s.shard === shard.name);
  return hit?.state === 'running' ? 'running' : 'stopped';
}

async function copyPort(shard) {
  if (!shard.serverPort) return;
  if (!clipboardSupported.value) {
    toast('当前连接不支持剪贴板访问，请手动复制端口', 'err');
    return;
  }
  const { ok } = await guard(() => copy(String(shard.serverPort)), {
    success: `${shardLabel(shard)} 游戏端口 ${shard.serverPort} 已复制`,
  });
  if (!ok) return;
  copiedShard.value = shard.name;
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => {
    if (copiedShard.value === shard.name) copiedShard.value = '';
  }, 1500);
}

onBeforeUnmount(() => {
  clearTimeout(copiedTimer);
});
</script>

<template>
  <article
    class="room-card"
    :class="{ 'is-selected': selected }"
  >
    <div class="room-main">
      <button
        type="button"
        class="room-select"
        :aria-label="`选择房间 ${room.name}`"
        :aria-pressed="selected"
        @click="$emit('select', room.id)"
      />

      <div class="room-identity">
        <span class="room-selection" aria-hidden="true">
          <span class="room-selection-fill">
            <PhCheck class="size-3" weight="bold" />
          </span>
        </span>

        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-related gap-y-tight">
            <h3 class="room-title">{{ room.name }}</h3>
            <span
              class="room-run tabular-nums"
              :class="{ 'is-on': running }"
            >
              <span
                class="room-status-dot"
                :class="running ? 'bg-success' : 'bg-muted-foreground/40'"
              />
              <span class="room-optical-label">{{ statusText }}</span>
            </span>
            <span v-if="room.needToken" class="room-warn-chip shrink-0">
              <PhWarning class="size-3" weight="fill" />
              <span class="room-optical-label">缺令牌</span>
            </span>
          </div>

          <div class="room-sub-line">
            <span class="shrink-0 font-mono text-foreground/80">{{ room.key }}</span>
            <span class="shrink-0" aria-hidden="true">·</span>
            <span class="shrink-0 whitespace-nowrap">{{ modeLabel }}</span>
            <span class="shrink-0" aria-hidden="true">·</span>
            <span class="shrink-0 whitespace-nowrap">{{ room.hasSave ? '已有存档' : '暂无存档' }}</span>
            <template v-if="enabledShards.length <= 1">
              <span class="shrink-0" aria-hidden="true">·</span>
              <span class="shrink-0 whitespace-nowrap">仅一个世界</span>
            </template>
            <template v-if="room.description">
              <span class="hidden shrink-0 sm:inline" aria-hidden="true">·</span>
              <span class="hidden min-w-0 flex-1 truncate sm:inline">{{ room.description }}</span>
            </template>
          </div>
        </div>
      </div>

      <div class="room-shards">
        <span
          v-for="s in shards"
          :key="s.name"
          class="room-shard-chip"
          :class="{
            'is-running': shardStatus(s) === 'running',
            'is-disabled': s.disabled,
          }"
        >
          <span
            class="room-shard-dot"
            :class="{
              'is-running': shardStatus(s) === 'running',
              'is-disabled': s.disabled,
            }"
          />
          <span class="room-optical-label">{{ shardLabel(s) }}</span>
        </span>
      </div>

      <div class="room-config tabular-nums">
        <span>tick {{ room.tickRate }}</span>
        <span>回档 {{ room.maxSnapshots }}</span>
      </div>

      <div class="room-actions">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="h-7 gap-tight px-related font-mono text-xs text-muted-foreground tabular-nums hover:text-foreground"
          :aria-expanded="expanded"
          :aria-label="expanded ? '收起分片端口' : '展开分片端口'"
          @click="expanded = !expanded"
        >
          <span>{{ primaryPort ? `:${primaryPort}` : '端口' }}</span>
          <PhCaretDown
            class="size-3.5 transition-transform duration-200 ease-out"
            :class="expanded && 'rotate-180'"
          />
        </Button>

        <IconAction variant="outline" show-label icon="pencil" label="编辑" @click="$emit('edit', room.id)" />
        <IconAction variant="outline" icon="upload" label="上传存档" @click="$emit('upload', room.id)" />
        <IconAction
          variant="ghost"
          icon="trash"
          label="删除"
          class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          @click="$emit('remove', room.id)"
        />
      </div>
    </div>

    <div class="room-drawer" :data-open="expanded ? '' : null">
      <div class="room-drawer-inner">
        <div class="room-ports">
          <div class="room-ports-head">
            <span>世界分片</span>
            <span>状态</span>
            <span class="text-right">游戏端口</span>
            <span class="text-right">Steam 主端口</span>
            <span class="text-right">认证端口</span>
            <span class="sr-only">操作</span>
          </div>
          <div
            v-for="s in shards"
            :key="s.name"
            class="room-port-row"
            :class="{ 'opacity-50': s.disabled }"
          >
            <span class="flex items-center gap-related font-medium text-foreground">
              <span>{{ shardLabel(s) }}</span>
              <span class="font-mono text-2xs font-normal text-muted-foreground">{{ s.name }}</span>
            </span>
            <span class="room-port-state">
              <span
                class="room-status-dot"
                :class="shardStatus(s) === 'running' ? 'bg-success' : 'bg-muted-foreground/35'"
              />
              <span class="room-optical-label" :class="shardStatus(s) === 'running' ? 'text-success' : 'text-muted-foreground'">
                {{ s.disabled ? '未启用' : shardStatus(s) === 'running' ? '运行中' : '已停止' }}
              </span>
            </span>
            <span class="text-right font-mono tabular-nums text-foreground">{{ s.disabled ? '—' : (s.serverPort || '—') }}</span>
            <span class="text-right font-mono tabular-nums text-muted-foreground">{{ s.disabled ? '—' : (s.masterServerPort || '—') }}</span>
            <span class="text-right font-mono tabular-nums text-muted-foreground">{{ s.disabled ? '—' : (s.authenticationPort || '—') }}</span>
            <span class="flex justify-end">
              <Button
                v-if="!s.disabled && s.serverPort"
                type="button"
                variant="ghost"
                size="xs"
                class="h-6 px-related text-2xs text-muted-foreground hover:text-foreground"
                @click="copyPort(s)"
              >
                <PhCheck v-if="copiedShard === s.name" class="size-3 text-success" />
                <PhCopy v-else class="size-3" />
                <span class="button-labels">
                  <span :data-hidden="copiedShard === s.name ? '' : null">复制</span>
                  <span :data-hidden="copiedShard === s.name ? null : ''">已复制</span>
                </span>
              </Button>
              <span v-else class="text-2xs text-muted-foreground">—</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  </article>
</template>
