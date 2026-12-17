<script setup>
import { computed, onUnmounted, ref, watch } from 'vue';
import { useTimeoutPoll } from '@vueuse/core';
import { PhUsers } from '@phosphor-icons/vue';
import {
  DialogRoot, DialogPortal, DialogOverlay, DialogContent,
  DialogTitle, DialogDescription, DialogClose,
} from 'reka-ui';

import UiCard from '@/components/ui/UiCard.vue';
import IconAction from '@/components/ui/IconAction.vue';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { adminApi, playerApi } from '@/lib/api.js';
import { confirmAction } from '@/lib/confirm.js';
import { CHARACTERS, shardLabel } from '@/lib/format.js';
import { toast } from '@/lib/toast.js';
import { useRoomsStore } from '@/stores/rooms.js';

const rooms = useRoomsStore();
const queryableShards = computed(() => rooms.statusLoaded ? rooms.statuses
  .filter(status => status.state === 'running' && status.playersReady && rooms.shards.includes(status.shard))
  .map(status => status.shard).sort().join(',') : '');
const canQuery = computed(() => !!rooms.current && !!queryableShards.value);
const players = ref([]);
const errors = ref({});
const loading = ref(false);
const loadError = ref('');
const actionError = ref('');
const busy = ref(false);
const teleport = ref(null);
const targetId = ref('');
let requestId = 0;
let disposed = false;

const labelOf = name => shardLabel(name, rooms.current?.locations?.[name]);

const initialLoading = computed(() => !rooms.loaded && !rooms.current);

const emptyState = computed(() => {
  if (initialLoading.value) return null;
  if (!rooms.current) return { title: '请先选择房间', desc: '在房间管理中创建或切换一个房间' };
  if (!rooms.statusLoaded) return { title: '等待分片状态', desc: '正在同步当前房间的运行状态' };
  if (!canQuery.value && rooms.statuses.some(status => status.state === 'running')) {
    return { title: '等待玩家进入世界', desc: '分片正在初始化世界，就绪后自动查询' };
  }
  if (!canQuery.value) {
    return rooms.running
      ? { title: '等待分片启动', desc: '分片完成启动后将自动拉取在线玩家' }
      : { title: '房间未运行', desc: '启动分片后可在此查看并管理在线玩家' };
  }
  if (!loading.value && !loadError.value && !players.value.length && !Object.keys(errors.value).length) {
    return { title: '暂无在线玩家', desc: '有玩家进入世界后将实时展示并支持快捷操作' };
  }
  return null;
});

const LABELS = { kick: '踢出', ban: '封禁', revive: '复活', teleport: '传送', admin: '设为管理员' };
const targets = computed(() => teleport.value ? players.value.filter(player =>
  player.shard === teleport.value.shard && player.userid !== teleport.value.userid && player.inWorld) : []);
const validTarget = computed(() => targets.value.some(player => player.userid === targetId.value));
const teleportOpen = computed({
  get: () => !!teleport.value,
  set: value => { if (!value && !busy.value) teleport.value = null; },
});

function canTeleport(player) {
  return player.inWorld && players.value.some(target =>
    target.shard === player.shard && target.userid !== player.userid && target.inWorld);
}

async function load() {
  const req = ++requestId;
  const roomId = rooms.currentId;
  if (!canQuery.value) {
    loading.value = false;
    pausePoll();
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    const data = await playerApi.list(roomId);
    if (disposed || req !== requestId || roomId !== rooms.currentId) return;
    players.value = data.players || [];
    errors.value = data.errors || {};
  } catch (err) {
    if (disposed || req !== requestId || roomId !== rooms.currentId) return;
    players.value = [];
    errors.value = {};
    loadError.value = err.message;
  } finally {
    if (!disposed && req === requestId) {
      loading.value = false;
    }
  }
}

const { pause: pausePoll, resume: resumePoll } = useTimeoutPoll(load, 15000, { immediate: false });

async function reload() {
  pausePoll();
  await load();
  if (!disposed && canQuery.value) resumePoll();
}

watch([() => rooms.current?.id, queryableShards], () => {
  pausePoll();
  players.value = [];
  errors.value = {};
  loadError.value = '';
  actionError.value = '';
  teleport.value = null;
  targetId.value = '';
  reload();
}, { immediate: true });
onUnmounted(() => {
  disposed = true;
  requestId++;
});

async function act(player, action, target = '') {
  if (busy.value || !rooms.current) return;
  const roomId = rooms.currentId;
  const roomName = rooms.current.name;
  const name = player.name || player.userid;
  const label = LABELS[action];
  busy.value = true;
  actionError.value = '';
  try {
    if (action !== 'teleport') {
      const description = action === 'ban' ? '封禁后该玩家将无法重新加入此房间。'
        : action === 'kick' ? '玩家会断开连接，之后仍可重新加入。'
          : action === 'admin' ? '写入房间管理员名单，下次重启房间后生效。'
            : '将当前分片中的幽灵玩家复活。';
      if (!await confirmAction({
        title: `${label}「${name}」？`,
        description: `${player.userid}（房间「${roomName}」 ${labelOf(player.shard)}）。${description}`,
        destructive: action === 'kick' || action === 'ban',
      })) return;
    }
    // A confirmation opened for an old room must never submit after switching rooms.
    if (disposed || roomId !== rooms.currentId) return;
    if (action === 'admin') {
      await adminApi.add(roomId, player.userid);
    } else {
      await playerApi.act(roomId, { shard: player.shard, userid: player.userid, action, ...(target ? { target } : {}) });
    }
    if (disposed || roomId !== rooms.currentId) return;
    teleport.value = null;
    toast(action === 'admin' ? '管理员已保存，下次重启房间后生效' : `${label}指令已执行`);
    await reload();
  } catch (err) {
    if (!disposed && roomId === rooms.currentId) actionError.value = err.message;
  } finally {
    busy.value = false;
  }
}

function openTeleport(player) {
  teleport.value = player;
  targetId.value = '';
}

function submitTeleport() {
  if (teleport.value && validTarget.value) act(teleport.value, 'teleport', targetId.value);
}

function preventWhileBusy(event) {
  if (busy.value) event.preventDefault();
}
</script>

<template>
  <section aria-label="在线玩家" class="flex h-full min-w-0 flex-col">
    <UiCard class="h-full" fill>
      <template #title>
        <span class="inline-flex items-center gap-2">
          <span>在线玩家</span>
          <Badge variant="secondary" class="h-5 min-w-[3.5rem] justify-center px-related text-2xs font-medium tabular-nums">
            {{ canQuery ? `${players.length} 人` : '—' }}
          </Badge>
        </span>
      </template>
      <template #actions>
        <IconAction variant="outline" icon="refresh" :label="loading ? '查询中…' : '刷新玩家'" :disabled="!canQuery || loading || busy" @click="reload" />
      </template>

      <div v-if="initialLoading" role="status" aria-label="正在加载玩家状态" class="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-5 text-center">
        <Skeleton class="size-9 rounded-full" />
        <div class="grid justify-items-center gap-tight">
          <Skeleton class="h-4 w-24 rounded-sm" />
          <Skeleton class="h-3 w-44 rounded-sm" />
        </div>
      </div>

      <div v-else-if="emptyState" class="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-5 text-center">
        <span class="grid size-9 place-items-center rounded-full bg-muted text-muted-foreground">
          <PhUsers class="size-4" aria-hidden="true" />
        </span>
        <div class="grid gap-tight">
          <p class="text-sm font-medium text-foreground">{{ emptyState.title }}</p>
          <p class="text-xs text-muted-foreground">{{ emptyState.desc }}</p>
        </div>
      </div>

      <div v-else-if="loading && !players.length" role="status" aria-label="正在查询玩家" class="flex-1 divide-y divide-border pr-tight">
        <div v-for="i in 3" :key="i" class="flex min-w-0 flex-wrap items-center justify-between gap-group py-related first:pt-0 last:pb-0">
          <div class="grid gap-tight">
            <div class="flex h-5 items-center"><Skeleton class="h-3.5 w-32 rounded-sm" /></div>
            <div class="flex h-4 items-center"><Skeleton class="h-3 w-44 rounded-sm" /></div>
          </div>
          <div class="flex gap-1">
            <Skeleton v-for="btn in 5" :key="btn" class="size-7 rounded-md" />
          </div>
        </div>
      </div>

      <template v-else>
        <p v-if="loadError" role="alert" class="mb-2 break-words text-sm text-destructive">{{ loadError }}</p>
        <div v-if="Object.keys(errors).length" role="status" class="mb-2 grid gap-1 break-words text-sm text-warning">
          <p v-for="(message, shard) in errors" :key="shard">{{ labelOf(shard) }}：{{ message }}</p>
        </div>
        <p v-if="actionError && !teleportOpen" role="alert" class="mb-2 break-words text-sm text-destructive">{{ actionError }}</p>

        <div v-if="players.length" class="max-h-96 flex-1 divide-y divide-border overflow-y-auto overscroll-contain pr-tight" style="scrollbar-gutter: stable">
          <article
            v-for="player in players" :key="`${player.shard}:${player.userid}`"
            :aria-label="`${player.name || player.userid} ${player.userid} ${labelOf(player.shard)}`"
            class="flex min-w-0 flex-wrap items-center justify-between gap-group py-related first:pt-0 last:pb-0"
          >
            <div class="min-w-0 flex-1 basis-44">
              <div class="flex flex-wrap items-baseline gap-x-2 gap-y-tight text-sm">
                <strong class="break-all font-medium">{{ player.name || player.userid }}</strong>
                <span class="break-all font-mono text-xs text-muted-foreground">{{ player.userid }}</span>
                <span v-if="player.admin" class="rounded-sm bg-primary/10 px-related py-tight text-xs font-medium text-primary">管理员</span>
                <span v-else-if="player.adminSaved" class="text-xs text-muted-foreground">管理员待重启生效</span>
              </div>
              <p class="mt-tight flex flex-wrap items-center gap-x-2 gap-y-tight text-xs text-muted-foreground tabular-nums">
                <span>{{ labelOf(player.shard) }}</span>
                <span>{{ CHARACTERS[player.prefab] || player.prefab || '选角中' }}</span>
                <span>{{ player.days == null ? '天数未知' : player.days + ' 天' }}</span>
                <span v-if="player.ghost" class="font-medium text-destructive">幽灵</span>
              </p>
            </div>
            <div class="flex max-w-full flex-wrap gap-1">
              <IconAction variant="outline" icon="logout" label="踢出" :disabled="busy" @click="act(player, 'kick')" />
              <IconAction variant="destructive" icon="ban" label="封禁" :disabled="busy" @click="act(player, 'ban')" />
              <IconAction variant="outline" icon="heart" label="复活" :disabled="busy || !player.inWorld || !player.ghost" @click="act(player, 'revive')" />
              <IconAction variant="outline" icon="pin" label="传送" :disabled="busy || !canTeleport(player)" @click="openTeleport(player)" />
              <IconAction variant="outline" icon="users" label="设为管理员" :disabled="busy || player.admin || player.adminSaved || !/^KU_[A-Za-z0-9_-]{1,32}$/.test(player.userid)" @click="act(player, 'admin')" />
            </div>
          </article>
        </div>
      </template>
    </UiCard>

    <DialogRoot v-model:open="teleportOpen">
      <DialogPortal>
        <DialogOverlay class="fixed inset-0 z-50 bg-black/10" />
        <DialogContent
          class="fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-popover p-6 text-popover-foreground shadow-lg"
          @escape-key-down="preventWhileBusy" @interact-outside="preventWhileBusy"
        >
          <DialogTitle class="break-all text-lg font-semibold">传送「{{ teleport?.name || teleport?.userid }}」</DialogTitle>
          <DialogDescription class="text-sm text-muted-foreground">将玩家移动到所选同分片玩家的位置。</DialogDescription>
          <form class="grid gap-4" @submit.prevent="submitTeleport">
            <Select v-model="targetId" :disabled="busy">
              <SelectTrigger aria-label="传送目标" class="w-full"><SelectValue placeholder="选择目标玩家" /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="target in targets" :key="target.userid" :value="target.userid">{{ target.name || target.userid }} ({{ target.userid }})</SelectItem>
              </SelectContent>
            </Select>
            <p :role="actionError ? 'alert' : undefined" class="min-h-5 break-words text-sm leading-5 text-destructive">{{ actionError || '' }}</p>
            <div class="flex justify-end gap-2">
              <DialogClose as-child><IconAction type="button" variant="outline" show-label icon="x" label="取消" :disabled="busy" /></DialogClose>
              <IconAction type="submit" show-label icon="pin" :label="busy ? '执行中…' : '确认传送'" :reserve-labels="['确认传送', '执行中…']" :disabled="busy || !validTarget" />
            </div>
          </form>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  </section>
</template>
