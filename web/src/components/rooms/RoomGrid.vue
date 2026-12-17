<script setup>
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import RoomCard from '@/components/rooms/RoomCard.vue';

defineProps({
  rooms: { type: Array, required: true },
  currentId: { type: Number, default: null },
  loading: { type: Boolean, default: false },
});

defineEmits(['select', 'edit', 'remove', 'upload']);
</script>

<template>
  <div v-if="loading" role="status" aria-label="正在加载房间列表" class="room-grid">
    <div v-for="i in 3" :key="i" class="room-card">
      <div class="room-main">
        <div class="room-identity">
          <Skeleton class="size-[18px] shrink-0 rounded-full" />
          <div class="min-w-0 flex-1 space-y-related">
            <Skeleton class="h-4 w-44 rounded-sm" />
            <Skeleton class="h-3.5 w-60 max-w-full rounded-sm" />
          </div>
        </div>
        <div class="room-shards">
          <Skeleton class="h-6 w-14 rounded-sm" />
          <Skeleton class="h-6 w-14 rounded-sm" />
        </div>
        <div class="room-config">
          <Skeleton class="h-3.5 w-24 rounded-sm" />
        </div>
        <div class="room-actions">
          <Skeleton class="h-7 w-16 rounded-md" />
          <Skeleton class="h-7 w-16 rounded-md" />
          <Skeleton class="size-7 rounded-md" />
          <Skeleton class="size-7 rounded-md" />
        </div>
      </div>
    </div>
  </div>
  <Empty v-else-if="!rooms.length">
    <EmptyDescription>还没有房间，点右上角「新建房间」开始</EmptyDescription>
  </Empty>
  <div v-else class="room-grid">
    <RoomCard
      v-for="r in rooms"
      :key="r.id"
      :room="r"
      :selected="r.id === currentId"
      @select="$emit('select', $event)"
      @edit="$emit('edit', $event)"
      @remove="$emit('remove', $event)"
      @upload="$emit('upload', $event)"
    />
  </div>
</template>
