<script setup>
import { computed, ref, watch } from 'vue';
import { useIntervalFn, useTimestamp } from '@vueuse/core';
import {
  Dialog, DialogTrigger, DialogContent, DialogHeader, DialogFooter,
  DialogTitle, DialogDescription, DialogClose,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import IconAction from '@/components/ui/IconAction.vue';
import { Input } from '@/components/ui/input';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { useRoomsStore } from '@/stores/rooms.js';
import { guard } from '@/lib/toast.js';

defineProps({
  showLabel: { type: [Boolean, String], default: true },
});

const rooms = useRoomsStore();
const open = ref(false);
const count = ref(1);
const now = useTimestamp({ scheduler: fn => useIntervalFn(fn, 1000) });

const remaining = computed(() => Math.max(0, Math.ceil(((rooms.rollbackDeadlines[rooms.currentId] || 0) - now.value) / 1000)));
const maxCount = computed(() => Math.max(0, Math.min(99, (rooms.current?.maxSnapshots || 10) - 1)));
const quickSteps = computed(() => [1, 2, 3, 5].filter(n => n <= maxCount.value));
const allRunning = computed(() => rooms.shards.length > 0 && rooms.shards.every(shard =>
  rooms.statuses.some(status => status.shard === shard && status.state === 'running')));
const valid = computed(() => Number.isInteger(Number(count.value)) && Number(count.value) >= 1 && Number(count.value) <= maxCount.value);
const unavailable = computed(() => {
  if (rooms.starting) return '正在准备开服，请等待世界加载完成。';
  if (!allRunning.value) return '请先启动房间所有启用的世界，等待各世界加载并连接完成。';
  if (!maxCount.value) return '房间仅保留一个存档点，请先增加回档点数并等待产生新存档。';
  return '';
});

watch(() => rooms.currentId, () => { open.value = false; count.value = 1; });
watch(open, value => { if (value) count.value = 1; });

async function submit() {
  if (!valid.value || unavailable.value || rooms.rollingBack || remaining.value) return;
  const name = rooms.current.name;
  const { ok } = await guard(() => rooms.rollback(Number(count.value)), {
    success: `「${name}」回档请求已发送，正在重新加载世界，请前往控制台查看日志确认。`,
  });
  if (ok) {
    now.value = Date.now();
    open.value = false;
    rooms.refreshStatus().catch(() => {});
  }
}

function preventWhileBusy(event) {
  if (rooms.rollingBack) event.preventDefault();
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogTrigger as-child>
      <IconAction variant="outline" :show-label="showLabel" icon="rollback" label-class="tabular-nums" :label="rooms.rollingBack ? '正在请求回档…' : remaining > 0 ? `回档中（${remaining}秒）` : '回档'" :reserve-labels="['回档', '正在请求回档…', '回档中（99秒）']" :disabled="!rooms.current || rooms.rollingBack || remaining > 0" />
    </DialogTrigger>
    <DialogContent
      class="sm:max-w-md overflow-y-auto overscroll-contain"
      :close-disabled="rooms.rollingBack"
      @escape-key-down="preventWhileBusy" @interact-outside="preventWhileBusy"
    >
      <DialogHeader>
        <DialogTitle>游戏存档回档</DialogTitle>
        <DialogDescription>
          回档房间「{{ rooms.current?.name }}」的全部启用世界，各世界将同步重新加载。
        </DialogDescription>
      </DialogHeader>
      <form class="grid gap-4" @submit.prevent="submit">
        <div v-if="quickSteps.length" class="grid gap-tight">
          <span class="text-xs font-medium text-muted-foreground">快捷档位</span>
          <div class="flex flex-wrap gap-tight">
            <Button
              v-for="step in quickSteps"
              :key="step"
              type="button"
              size="sm"
              :variant="Number(count) === step ? 'default' : 'outline'"
              class="h-7 px-related text-xs tabular-nums"
              :disabled="rooms.rollingBack"
              @click="count = step"
            >
              回退 {{ step }} 天
            </Button>
          </div>
        </div>
        <Field>
          <FieldLabel for="rollback-count">自定义回退次数</FieldLabel>
          <Input id="rollback-count" v-model="count" type="number" min="1" :max="maxCount || 1" step="1" :disabled="rooms.rollingBack" />
          <FieldDescription class="text-xs">1 表示回到最新存档之前的一个存档点。存档点通常每天产生，手动保存也会产生存档点。</FieldDescription>
        </Field>
        <p class="text-sm text-destructive">当前未保存进度及目标之后的存档点将被丢弃。建议先到备份页保留一份整房间备份。</p>
        <p
          :role="unavailable ? 'status' : !valid ? 'alert' : undefined"
          class="min-h-10 text-sm leading-5"
          :class="unavailable ? 'text-muted-foreground' : 'text-destructive'"
        >
          {{ unavailable || (!valid ? `请输入 1–${maxCount} 之间的整数；实际可回退数量由游戏中保留的存档决定。` : '') }}
        </p>
        <DialogFooter>
          <DialogClose as-child>
            <IconAction type="button" variant="outline" show-label icon="x" label="取消" :disabled="rooms.rollingBack" />
          </DialogClose>
          <IconAction type="submit" variant="destructive" show-label icon="rollback" label-class="tabular-nums" :label="rooms.rollingBack ? '正在请求回档…' : `确认回档 ${valid ? count : ''} 次`" :reserve-labels="['正在请求回档…', '确认回档 99 次']" :disabled="!valid || !!unavailable || rooms.rollingBack || remaining > 0" />
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
