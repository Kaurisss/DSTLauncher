<script setup>
// 备份页：整房间备份、回滚、删除。

import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useTimeoutPoll } from '@vueuse/core';

import UiCard from '@/components/ui/UiCard.vue';
import UiToolbar from '@/components/ui/UiToolbar.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Empty, EmptyContent, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import IconAction from '@/components/ui/IconAction.vue';
import BackupTable from '@/components/backups/BackupTable.vue';
import BackupInspectionDialog from '@/components/backups/BackupInspectionDialog.vue';
import RollbackDialog from '@/components/overview/RollbackDialog.vue';
import { useRoomsStore } from '@/stores/rooms.js';
import { useUiStore } from '@/stores/ui.js';
import { backupApi, backupRemoteApi } from '@/lib/api.js';
import { guard, toast } from '@/lib/toast.js';
import { confirmAction } from '@/lib/confirm.js';

const rooms = useRoomsStore();
const ui = useUiStore();

const items = ref([]);
const loading = ref(false);
const loadError = ref('');
const inspection = ref(null);
const remote = ref(null);
const remoteLoaded = ref(false);
const remoteError = ref('');
let disposed = false;
const backupDir = computed(() => (items.value[0]?.path || '').replace(/[\\/][^\\/]+$/, ''));

async function load() {
  const room = rooms.current;
  if (!room) {
    items.value = [];
    loadError.value = '';
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    items.value = (await backupApi.list(room.id)) || [];
  } catch (err) {
    loadError.value = err.message;
  } finally {
    loading.value = false;
  }
}

onMounted(load);
async function refreshRemote() {
  try { const data = await backupRemoteApi.get(); if (!disposed) { remote.value = data; remoteError.value = ''; } }
  catch (err) { if (!disposed && !err.unauthorized) remoteError.value = '读取异地备份状态失败：' + err.message; }
  finally { if (!disposed) remoteLoaded.value = true; }
}
const { pause: pauseRemote, resume: resumeRemote } = useTimeoutPoll(refreshRemote, 3000, { immediate: false });
onMounted(async () => {
  await refreshRemote();
  if (!disposed) resumeRemote();
});
onUnmounted(() => { disposed = true; });
// 用 current 而不是 currentId 做触发（原因见 ModsView）：currentId 刷新后
// 值不变 watch 不到，current 要等房间列表加载完才从 null 变成房间对象
watch(() => rooms.current, () => { items.value = []; load(); });

async function create() {
  const room = rooms.current;
  if (!room) return;
  toast('正在备份…');
  // 备份前后端会先让运行中的分片落盘，可能等好几秒
  const { ok, data } = await guard(() => backupApi.create(room.id));
  if (ok) {
    toast(data.syncError ? '本地备份已完成，异地同步未排队：' + data.syncError : data.syncQueued ? '备份完成，已加入异地同步队列' : '备份完成', data.syncError ? 'err' : undefined);
    load();
  }
}

function restore(name) {
  const room = rooms.current;
  if (!room) return;
  inspection.value = { room, name };
}
async function sync(name) {
  const room = rooms.current;
  if (!room) return;
  await guard(() => backupRemoteApi.sync(room.id, name), { success: '已加入异地同步队列' });
  pauseRemote();
  await refreshRemote();
  if (!disposed) resumeRemote();
}

async function remove(name) {
  const room = rooms.current;
  if (!room) return;
  if (!await confirmAction(`删除备份 ${name}？`)) return;

  const { ok } = await guard(() => backupApi.remove(room.id, name), { success: '已删除' });
  if (ok) load();
}

function exportSave(name) {
  const room = rooms.current;
  if (!room) return;
  // 下载失败时浏览器自己会弹错，这里不拦
  backupApi.download(room.id, name);
}
</script>

<template>
  <UiCard flush fill>
    <div data-slot="page-scroll" class="min-h-0 flex-1 overflow-y-auto overscroll-contain" tabindex="0" role="region" aria-label="备份列表">
      <UiToolbar aria-label="备份工具栏" leading-class="overflow-hidden">
        <template #default="{ width }">
          <Badge variant="secondary" class="shrink-0 whitespace-nowrap tabular-nums">共 {{ items.length }} 个备份</Badge>
          <Tooltip v-if="backupDir && width >= 580">
            <TooltipTrigger as-child><code class="min-w-0 truncate bg-transparent p-0 text-xs text-muted-foreground" tabindex="0" aria-label="备份目录">{{ backupDir }}</code></TooltipTrigger>
            <TooltipContent class="max-w-sm break-all">{{ backupDir }}</TooltipContent>
          </Tooltip>
        </template>
        <template #actions="{ width }">
          <IconAction variant="outline" :show-label="width >= 820" icon="plug" label="异地备份设置" text="异地备份" @click="ui.openSettings('maintenance')" />
          <RollbackDialog show-label="sm" />
          <IconAction :show-label="width >= 540" icon="archive" label="立即备份" :disabled="!rooms.current" @click="create" />
        </template>
      </UiToolbar>

      <div class="px-panel pb-panel pt-related">
        <p v-if="remoteError" role="alert" class="mb-3 text-sm text-destructive">{{ remoteError }}</p>
        <div v-if="!rooms.loaded || !remoteLoaded || (loading && !items.length)" role="status" aria-label="加载中" class="grid min-w-0 gap-4">
          <div class="min-w-0 overflow-hidden rounded-md border">
            <div class="grid min-w-[560px] grid-cols-[46%_22%_32%] items-center border-b bg-muted/60 px-2 h-10">
              <Skeleton class="h-3.5 w-12" />
              <Skeleton class="h-3.5 w-12" />
              <Skeleton class="ml-auto h-3.5 w-12" />
            </div>
            <div v-for="i in 4" :key="i" class="grid min-w-[560px] grid-cols-[46%_22%_32%] items-center border-b px-2 py-2 last:border-b-0">
              <Skeleton class="h-4 w-40" />
              <Skeleton class="h-4 w-16" />
              <div class="flex justify-end gap-2">
                <Skeleton v-for="j in 3" :key="j" class="size-7 rounded-md" />
              </div>
            </div>
          </div>
          <div class="flex items-center justify-end gap-2">
            <Skeleton class="mr-2 h-4 w-20" />
            <Skeleton class="size-7 rounded-md" />
            <Skeleton class="size-7 rounded-md" />
          </div>
        </div>
        <Empty v-else-if="!rooms.current">
          <EmptyDescription>请先在「房间管理」页新建一个房间</EmptyDescription>
          <EmptyContent>
            <Button size="sm" variant="outline" @click="ui.openRoomEditor()">前往新建房间</Button>
          </EmptyContent>
        </Empty>
        <Empty v-else-if="loadError"><EmptyDescription>读取备份失败：{{ loadError }}</EmptyDescription></Empty>
        <Empty v-else-if="!items.length"><EmptyDescription>暂无备份</EmptyDescription></Empty>
        <BackupTable v-else :items="items" :sync-enabled="!!remote?.enabled" :sync-results="(remote?.results || []).filter(item => item.room === rooms.currentId)" @restore="restore" @remove="remove" @export="exportSave" @sync="sync" />
      </div>
    </div>
    <BackupInspectionDialog v-if="inspection" :room="inspection.room" :name="inspection.name" @close="inspection = null" @restored="load" />
  </UiCard>
</template>
