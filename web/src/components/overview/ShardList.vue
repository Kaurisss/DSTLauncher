<script setup>
// 分片状态列表与启停按钮。

import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useTimeoutPoll } from '@vueuse/core';

import { Empty, EmptyContent, EmptyDescription } from '@/components/ui/empty';
import WorldState from '@/components/overview/WorldState.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { worldStateApi } from '@/lib/api.js';
import IconAction from '@/components/ui/IconAction.vue';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useRoomsStore } from '@/stores/rooms.js';
import { useSystemStore } from '@/stores/system.js';
import { useUiStore } from '@/stores/ui.js';
import { useProcessControl } from '@/composables/useProcessControl.js';
import { STATE_LABEL, fmtSize, shardLabel } from '@/lib/format.js';

const rooms = useRoomsStore();
const system = useSystemStore();
const ui = useUiStore();
const proc = useProcessControl();
const snapshots = ref([]);
const snapshotError = ref('');
const loadingSnapshots = ref(false);
let generation = 0;

const { pause: pauseSnapshots, resume: resumeSnapshots } = useTimeoutPoll(
  () => {
    const id = rooms.current?.id;
    if (id) return refreshSnapshots(id, generation);
  },
  15000,
  { immediate: false },
);

onMounted(() => {
  watch(() => rooms.current?.id, async id => {
    const currentGeneration = ++generation;
    pauseSnapshots();
    snapshots.value = [];
    snapshotError.value = '';
    loadingSnapshots.value = !!id;
    if (id) {
      await refreshSnapshots(id, currentGeneration);
      if (currentGeneration === generation) resumeSnapshots();
    }
  }, { immediate: true });
});
onUnmounted(() => { generation++; });

// 后端只返回「有进程记录」的分片（已启动过、被停止过都算），
// 从未启动过的分片没有记录。
//
// 所以不能「有记录就整份用记录」：只启动一个分片时，
// 其它分片的行会跟着消失，用户看不到它们的启动按钮。
// 按房间启用中的分片列表对齐，缺的分片补成 stopped 占位行。
const SHARD_COUNT_KEY = 'dst-shard-count';
function readSavedShardCount() {
  try {
    const n = Number(localStorage.getItem(SHARD_COUNT_KEY));
    if (Number.isInteger(n) && n >= 1 && n <= 8) return n;
  } catch {}
  return 2;
}
const skeletonCount = ref(readSavedShardCount());
const showSkeleton = computed(() => (
  (!rooms.loaded && !rooms.current)
  || (rooms.loaded && !!rooms.current && !rooms.statusLoaded && !rooms.statuses.length)
));

watch(() => rooms.shards.length, count => {
  if (count >= 1 && count <= 8) {
    skeletonCount.value = count;
    try { localStorage.setItem(SHARD_COUNT_KEY, String(count)); } catch {}
  }
});

const rows = computed(() => {
  const byShard = new Map(rooms.statuses.map(s => [s.shard, s]));
  const byWorld = new Map(snapshots.value.map(item => [item.shard, item]));
  const byConfig = new Map((rooms.current?.shards || []).map(item => [item.name, item]));
  return rooms.shards.map(name => ({
    ...(byShard.get(name) || { shard: name, state: 'stopped', placeholder: true }),
    configuredPort: byConfig.get(name)?.serverPort || 0,
    snapshot: byWorld.get(name),
  }));
});

const isLive = s => s.state === 'running' || s.state === 'starting';

function label(s) {
  return shardLabel(s.shard, rooms.current?.locations?.[s.shard]);
}

function dotClass(s) {
  if (s.state === 'running') return 'bg-success';
  if (s.state === 'starting' || s.state === 'stopping') return 'bg-warning';
  if (s.state === 'crashed' || s.state === 'failed') return 'bg-destructive';
  return 'bg-muted-foreground/50';
}

function badgeClass(s) {
  if (s.state === 'running') {
    return 'border-success/30 bg-success-soft text-success';
  }
  if (s.state === 'starting' || s.state === 'stopping') {
    return 'border-warning/30 bg-warning-soft text-warning';
  }
  if (s.state === 'crashed' || s.state === 'failed') {
    return 'border-destructive/30 bg-destructive/10 text-destructive';
  }
  return '';
}

function meta(s) {
  return [
    s.uptime,
    s.pid ? 'PID ' + s.pid : '',
    s.port ? '端口 ' + s.port : '',
    s.restarts ? '重启 ' + s.restarts + ' 次' : '',
  ].filter(Boolean).join(' ');
}

// 首次采样没有基准算不出占用率，后端返回 0；此时显示「—」比「0.0%」诚实
function cpuText(s) {
  if (!s.cpuPct) return '—';
  return s.cpuPct < 0.05 ? '< 0.1%' : s.cpuPct.toFixed(1) + '%';
}

function memText(s) {
  return s.memBytes ? fmtSize(s.memBytes) : '—';
}

/**
 * 该分片启动时的游戏版本与当前安装版本不一致。
 *
 * 游戏更新后，已经在跑的进程加载的还是旧版本，必须重启才会生效——
 * 否则会出现"更新了却报 mod 不兼容""新功能没有"这类困惑。
 * 判据是分片自己记录的启动版本，所以重启后提示会自动消失。
 */
function staleVersion(s) {
  return !!s.version && !!system.version && s.version !== system.version;
}

function staleTip(s) {
  return `该分片启动于版本 ${s.version}，当前安装版本是 ${system.version}。重启后才会使用新版本。`;
}

async function refreshSnapshots(id, requestGeneration) {
  try {
    const data = await worldStateApi.get(id);
    if (requestGeneration !== generation) return;
    snapshots.value = data || [];
    snapshotError.value = '';
  } catch (err) {
    if (requestGeneration !== generation) return;
    snapshots.value = [];
    snapshotError.value = err.message;
  } finally {
    if (requestGeneration === generation) {
      loadingSnapshots.value = false;
    }
  }
}
</script>

<template>
  <section
    v-if="showSkeleton"
    role="status"
    aria-label="正在加载分片列表"
    :class="['shard-grid grid gap-group', skeletonCount > 1 ? 'sm:grid-cols-2' : 'grid-cols-1']"
  >
    <div v-for="i in skeletonCount" :key="i" class="shard-row">
      <div class="shard-row-head">
        <div class="shard-main">
          <Skeleton class="size-2 rounded-full" />
          <Skeleton class="h-4 w-10 rounded-sm" />
          <Skeleton class="h-5 w-12 rounded-full" />
        </div>
        <div class="shard-actions min-w-[64px] justify-end sm:min-w-[130px]">
          <Skeleton class="h-7 w-[64px] rounded-md sm:w-[130px]" />
        </div>
      </div>
      <div class="flex min-h-9 flex-col justify-center gap-tight">
        <Skeleton class="h-3.5 w-28 rounded-sm" />
        <Skeleton class="h-3 w-36 rounded-sm" />
      </div>
      <div class="flex items-center gap-x-related border-t border-border/60 pt-related">
        <Skeleton class="h-4 w-36 rounded-sm" />
      </div>
    </div>
  </section>

  <Empty v-else-if="!rooms.current">
    <EmptyDescription>请先在「房间管理」页新建一个房间</EmptyDescription>
    <EmptyContent>
      <Button size="sm" variant="outline" @click="ui.openRoomEditor()">前往新建房间</Button>
    </EmptyContent>
  </Empty>

  <section
    v-else
    aria-label="分片状态"
    :class="['shard-grid grid gap-group', rows.length > 1 ? 'sm:grid-cols-2' : 'grid-cols-1']"
  >
    <div v-for="s in rows" :key="s.shard" class="shard-row" :aria-label="label(s)">
      <div class="shard-row-head">
        <div class="shard-main">
          <span aria-hidden="true" :class="['size-2 shrink-0 rounded-full', dotClass(s)]" />
          <span class="shard-name truncate">{{ label(s) }}</span>
          <Tooltip :disabled="!meta(s) && !isLive(s)">
            <TooltipTrigger as-child>
              <Badge
                variant="secondary"
                :class="['h-5 shrink-0 px-related text-2xs font-medium', badgeClass(s)]"
                :tabindex="meta(s) || isLive(s) ? 0 : undefined"
              >
                {{ s.placeholder ? '未启动' : STATE_LABEL[s.state] || s.state }}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              <p v-if="meta(s)">{{ meta(s) }}</p>
              <p v-if="isLive(s)" class="tabular-nums">CPU（占整机）{{ cpuText(s) }}，内存 {{ memText(s) }}</p>
            </TooltipContent>
          </Tooltip>
          <Tooltip v-if="staleVersion(s)">
            <TooltipTrigger as-child><Badge variant="warn" tabindex="0">需重启</Badge></TooltipTrigger>
            <TooltipContent>{{ staleTip(s) }}</TooltipContent>
          </Tooltip>
        </div>
        <span class="shard-actions min-w-[64px] justify-end sm:min-w-[130px]">
          <template v-if="isLive(s)">
            <IconAction variant="destructive" show-label="sm" icon="stop" label="停止" :disabled="rooms.starting" @click="proc.stop(s.shard)" />
            <IconAction variant="outline" show-label="sm" icon="restart" label="重启" :disabled="rooms.starting || system.installing" @click="proc.restart(s.shard)" />
          </template>
          <IconAction v-else variant="outline" show-label="sm" :icon="system.loaded && !system.installed ? 'download' : 'play'" :label="rooms.starting ? '请稍候…' : (system.loaded && !system.installed ? '安装并启动' : '启动')" :reserve-labels="['启动', '请稍候…']" :disabled="rooms.starting" @click="proc.start(s.shard)" />
        </span>
      </div>
      <WorldState :snapshot="s.snapshot" :loading="loadingSnapshots" :error="snapshotError" />
      <div
        class="flex min-h-6 flex-wrap items-center gap-x-related gap-y-tight border-t border-border/60 pt-related text-2xs text-muted-foreground tabular-nums"
      >
        <span class="inline-block min-w-[8.5ch]">CPU {{ isLive(s) ? cpuText(s) : '—' }}</span>
        <span class="inline-block min-w-[10.5ch]">内存 {{ isLive(s) ? memText(s) : '—' }}</span>
        <span v-if="s.port || s.configuredPort">端口 {{ s.port || s.configuredPort }}</span>
      </div>
    </div>
  </section>
</template>
