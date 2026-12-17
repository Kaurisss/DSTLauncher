<script setup>
// 存档管理：列出磁盘上的全部存档目录（Cluster_*）。
//
// 删除房间只删定义、不删存档，所以这里会看到一批「房间已删除」的孤儿存档。
// 只有孤儿能在这里删——房间还在的存档必须先到「房间」页删房间，
// 否则就太容易把正在玩的存档误删了。

import { computed, h, onMounted, ref } from 'vue';
import { useClipboard } from '@vueuse/core';
import {
  createFilteredRowModel, createPaginatedRowModel, createSortedRowModel,
  filterFn_includesString, FlexRender, globalFilteringFeature,
  rowPaginationFeature, rowSortingFeature, sortFn_alphanumeric, sortFn_basic,
  tableFeatures, useTable,
} from '@tanstack/vue-table';

import UiCard from '@/components/ui/UiCard.vue';
import UiToolbar from '@/components/ui/UiToolbar.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import IconAction from '@/components/ui/IconAction.vue';
import UiFloatingSearch from '@/components/ui/UiFloatingSearch.vue';
import { Skeleton } from '@/components/ui/skeleton';
import SavedMapDialog from '@/components/rooms/SavedMapDialog.vue';
import {
  Table, TableBody, TableCaption, TableCell, TableEmpty,
  TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { savesApi } from '@/lib/api.js';
import { guard, toast } from '@/lib/toast.js';
import { confirmAction } from '@/lib/confirm.js';
import { fmtSize, fmtTime } from '@/lib/format.js';

const items = ref([]);
const root = ref('');
const loading = ref(false);
const loadError = ref('');

const totalSize = computed(() => items.value.reduce((n, x) => n + (x.size || 0), 0));
const orphans = computed(() => items.value.filter(x => !x.roomExists));
const orphanSize = computed(() => orphans.value.reduce((n, x) => n + (x.size || 0), 0));

const columns = [
  {
    accessorKey: 'cluster', header: '存档目录', sortFn: 'alphanumeric',
    cell: ({ row }) => h('div', { class: 'flex items-center gap-2' }, [
      h('code', {}, row.original.cluster),
      row.original.running ? h(Badge, { variant: 'secondary' }, () => '运行中') : null,
    ]),
  },
  {
    id: 'room', header: '房间',
    accessorFn: item => item.roomExists ? item.roomName : '房间已删除',
    cell: ({ row, getValue }) => h('span', {
      class: row.original.roomExists ? '' : 'text-warning',
    }, getValue()),
  },
  { id: 'shards', header: '分片', accessorFn: item => item.hasSave ? shardNames(item) : '未生成世界' },
  { accessorKey: 'size', header: '大小', enableGlobalFilter: false, cell: ({ getValue }) => fmtSize(getValue()) },
  {
    id: 'modTime', header: '最后修改', enableGlobalFilter: false,
    accessorFn: item => new Date(item.modTime).getTime(),
    cell: ({ row }) => fmtTime(row.original.modTime),
  },
  {
    id: 'actions', header: '操作', enableSorting: false,
    cell: ({ row }) => h(IconAction, {
      variant: 'destructive', icon: 'trash', label: '删除',
      disabled: row.original.roomExists || row.original.running,
      tip: row.original.roomExists ? '房间还在，请先在房间页删除房间'
        : (row.original.running ? '正在运行，请先停服' : '永久删除这份存档'),
      onClick: () => remove(row.original),
    }),
  },
];

const table = useTable({
  features: tableFeatures({
    globalFilteringFeature, rowSortingFeature, rowPaginationFeature,
    filteredRowModel: createFilteredRowModel(),
    sortedRowModel: createSortedRowModel(),
    paginatedRowModel: createPaginatedRowModel(),
    filterFns: { includesString: filterFn_includesString },
    sortFns: { basic: sortFn_basic, alphanumeric: sortFn_alphanumeric },
  }),
  get data() { return items.value; },
  columns,
  getRowId: item => item.cluster,
  defaultColumn: { sortFn: 'basic' },
  globalFilterFn: 'includesString',
  initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
});

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    const data = (await savesApi.list()) || {};
    items.value = data.items || [];
    root.value = data.root || '';
  } catch (err) {
    loadError.value = err.message;
    items.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(load);

const { copy, isSupported: clipboardSupported } = useClipboard({ legacy: true });

async function copyRoot() {
  if (!clipboardSupported.value) {
    toast('当前连接不支持剪贴板访问，请手动复制目录路径', 'err');
    return;
  }
  await guard(() => copy(root.value), { success: '目录路径已复制' });
}

function shardNames(item) {
  return (item.shards || []).map(s => s.name).join('、') || '—';
}

async function remove(item) {
  if (item.roomExists) {
    toast('该房间还在面板里，请先在「房间」页删除房间', 'warn');
    return;
  }
  if (item.running) {
    toast('该存档仍被运行中的进程占用，请先停服', 'warn');
    return;
  }

  const ok = await confirmAction(
    `永久删除 ${item.cluster}？\n\n`
    + `分片：${shardNames(item)}\n`
    + `占用：${fmtSize(item.size)}\n`
    + `最后修改：${fmtTime(item.modTime)}\n\n`
    + '删除后无法恢复。想保留的话请先取消，把上面显示的目录整个复制到别处。',
  );
  if (!ok) return;

  const { ok: done } = await guard(
    () => savesApi.remove(item.cluster),
    { success: '存档已删除' },
  );
  if (done) load();
}
</script>

<template>
  <UiCard flush fill>
    <div data-slot="page-scroll" class="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain" tabindex="0" role="region" aria-label="存档列表">
      <UiToolbar aria-label="存档工具栏" leading-class="min-h-7 overflow-hidden">
        <template #default="{ width }">
          <Badge variant="secondary" class="shrink-0 whitespace-nowrap tabular-nums">共 {{ items.length }} 个存档<template v-if="width >= 560">（{{ fmtSize(totalSize) }}）</template></Badge>
          <Badge v-if="orphans.length && width >= 480" variant="outline" class="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums">{{ width >= 660 ? `孤儿存档 ${orphans.length} 个（${fmtSize(orphanSize)}）` : `孤儿 ${orphans.length}` }}</Badge>
          <IconAction v-if="root" variant="ghost" class="shrink-0 text-muted-foreground" icon="folder" label="复制存档根目录" :tip="root" @click="copyRoot" />
        </template>
        <template #actions>
          <SavedMapDialog />
          <IconAction variant="outline" icon="refresh" label="刷新" :disabled="loading" @click="load" />
        </template>
      </UiToolbar>

      <div class="px-panel pb-16 pt-related">
        <div class="grid min-w-0 gap-4">
          <div class="min-w-0 overflow-hidden rounded-md border" :aria-busy="loading">
            <Table class="min-w-[760px] table-fixed">
              <TableCaption class="sr-only">存档列表</TableCaption>
              <TableHeader>
                <TableRow v-for="group in table.getHeaderGroups()" :key="group.id">
                  <TableHead
                    v-for="header in group.headers"
                    :key="header.id"
                    :class="{
                      'w-[20%]': header.column.id === 'cluster',
                      'w-[24%]': header.column.id === 'room',
                      'w-[18%]': header.column.id === 'shards' || header.column.id === 'modTime',
                      'w-[12%]': header.column.id === 'size',
                      'w-[8%] text-right': header.column.id === 'actions',
                    }"
                    :aria-sort="header.column.getIsSorted() === 'asc' ? 'ascending'
                      : header.column.getIsSorted() === 'desc' ? 'descending' : undefined"
                  >
                    <Button
                      v-if="header.column.getCanSort()"
                      variant="ghost" size="sm" class="-ml-2"
                      @click="header.column.toggleSorting()"
                    >
                      <FlexRender :header="header" />
                      <span aria-hidden="true">{{ header.column.getIsSorted() === 'asc' ? '↑' : header.column.getIsSorted() === 'desc' ? '↓' : '↕' }}</span>
                    </Button>
                    <FlexRender v-else :header="header" />
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <template v-if="loading && !items.length">
                  <TableRow v-for="i in 4" :key="`skeleton-${i}`" role="status" aria-label="加载中">
                    <TableCell><Skeleton class="h-4 w-28 max-w-full" /></TableCell>
                    <TableCell><Skeleton class="h-4 w-32 max-w-full" /></TableCell>
                    <TableCell><Skeleton class="h-4 w-24 max-w-full" /></TableCell>
                    <TableCell><Skeleton class="h-4 w-16 max-w-full" /></TableCell>
                    <TableCell><Skeleton class="h-4 w-32 max-w-full" /></TableCell>
                    <TableCell class="text-right"><div class="flex justify-end"><Skeleton class="size-7 shrink-0 rounded-md" /></div></TableCell>
                  </TableRow>
                </template>
                <TableEmpty v-else-if="loadError" :colspan="columns.length">
                  <span role="alert" class="text-destructive">读取失败：{{ loadError }}</span>
                </TableEmpty>
                <template v-else-if="table.getRowModel().rows.length">
                  <TableRow v-for="row in table.getRowModel().rows" :key="row.id">
                    <TableCell
                      v-for="cell in row.getAllCells()" :key="cell.id"
                      :class="cell.column.id === 'actions' ? 'text-right' : cell.column.id === 'size' ? 'font-mono tabular-nums' : cell.column.id === 'modTime' ? 'tabular-nums' : ''"
                    >
                      <FlexRender :cell="cell" />
                    </TableCell>
                  </TableRow>
                </template>
                <TableEmpty v-else :colspan="columns.length">
                  {{ items.length ? '没有匹配的存档' : '磁盘上还没有任何存档' }}
                </TableEmpty>
              </TableBody>
            </Table>
          </div>

          <nav v-if="!loadError && (loading || items.length)" aria-label="存档分页" class="flex flex-wrap items-center justify-end gap-2">
            <Skeleton v-if="loading && !items.length" class="mr-2 h-4 w-20" />
            <span v-else class="mr-2 text-sm text-muted-foreground tabular-nums" aria-live="polite">第 {{ table.atoms.pagination.get().pageIndex + 1 }} / {{ Math.max(1, table.getPageCount()) }} 页</span>
            <IconAction variant="outline" icon="chevron" icon-class="rotate-180" label="上一页" :disabled="!table.getCanPreviousPage()" @click="table.previousPage()" />
            <IconAction variant="outline" icon="chevron" label="下一页" :disabled="!table.getCanNextPage()" @click="table.nextPage()" />
          </nav>
        </div>
      </div>
    </div>
    <UiFloatingSearch :model-value="table.atoms.globalFilter.get() ?? ''" label="搜索存档" placeholder="搜索存档、房间或分片" @update:model-value="table.setGlobalFilter" />
  </UiCard>
</template>
