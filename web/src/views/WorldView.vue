<script setup>
// 世界配置：普通文件整表保存并保留未知项，leveldata 仅更新点名的规则。
// 恢复默认也属于修改，必须显式提交；已有存档的生成项始终只读。
//
// 世界规则（settings）与世界生成（worldgen）分开成两个标签页展示；
// 服务器运行中整个页面冻结——游戏只在启动时读这份文件，改了也不生效。

import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useElementSize } from '@vueuse/core';
import { PhFloppyDisk, PhFunnel, PhLockSimple } from '@phosphor-icons/vue';
import { PopoverClose, PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger, TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';

import Icon from '@/components/ui/Icon.vue';
import UiCard from '@/components/ui/UiCard.vue';
import { Empty, EmptyContent, EmptyDescription } from '@/components/ui/empty';
import { Field, FieldLabel } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import IconAction from '@/components/ui/IconAction.vue';
import UiFloatingSearch from '@/components/ui/UiFloatingSearch.vue';
import UiOutline from '@/components/ui/UiOutline.vue';
import UiToolbar from '@/components/ui/UiToolbar.vue';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import OptionGroupPanel from '@/components/world/OptionGroupPanel.vue';
import { useSlidingIndicator } from '@/composables/useSlidingIndicator.js';
import { worldApi } from '@/lib/api.js';
import { iconOf, preloadIconUrls } from '@/lib/worldIcons.js';
import { useRoomsStore } from '@/stores/rooms.js';
import { useUiStore } from '@/stores/ui.js';
import { guard, toast } from '@/lib/toast.js';
import { WORLD_TYPE_LABEL, MOD_LABEL, shardLabel } from '@/lib/format.js';

const rooms = useRoomsStore();
const ui = useUiStore();

const shard = ref('');
const loadedShard = ref('');
const displayedShard = ref('');
const view = ref(null);
const loading = ref(false);
const saving = ref(false);
const loadError = ref('');
const isInitialLoading = computed(() => !rooms.loaded || (loading.value && !view.value));
const SKELETON_NAV_WIDTHS = ['w-9', 'w-9', 'w-12', 'w-9', 'w-16', 'w-24', 'w-9', 'w-16', 'w-9', 'w-16'];
const SKELETON_OPT_WIDTHS = ['w-12', 'w-10', 'w-14', 'w-16', 'w-20', 'w-14', 'w-16', 'w-24', 'w-20', 'w-16', 'w-20', 'w-14'];

const enabled = ref(true);
const worldgenPreset = ref('');
const settingsPreset = ref('');

/** 待保存增量：相对载入值记录，包含显式恢复的默认值 */
const draft = reactive({});
/** 载入时的原始值，用于判断有没有未保存的改动 */
const original = reactive({ enabled: true, worldgenPreset: '', settingsPreset: '' });
const originalOverrides = ref({});
/** 按分片缓存视图与未保存草稿，切分片不丢改动 */
const shardCache = reactive({});
let loadSeq = 0;

const keyword = ref('');
const onlyChanged = ref(false);
const toolbarRef = ref(null);
const scroller = ref(null);
const sectionEls = ref({});
const spyId = ref('');
const shardTabsRef = ref(null);
const categorySegRef = ref(null);
const { height: toolbarHeight } = useElementSize(toolbarRef, { width: 0, height: 60 }, { box: 'border-box' });
let spyRafId = 0;

/** 选项标签页：世界规则 / 世界生成 */
const category = ref('settings');

/** 用户手动选过类别后，不再自动跳转 */
const categoryPinned = ref(false);

/** 手动切换类别：记住用户的选择，不再自动回落。 */
function pickCategory(key) {
  categoryPinned.value = true;
  category.value = key;
}

/* ---------- 派生状态 ---------- */

/**
 * 分片标签。取存档里读到的 location；还没读到（切分片的请求未回）时
 * 用房间列表里那一份，避免先闪一下目录名。
 */
const labelOf = name => {
  const locs = (rooms.current && rooms.current.locations) || {};
  return shardLabel(name, locs[name]);
};

/**
 * 当前分片的世界类型。
 * 优先用后端从存档 leveldataoverride.lua 读到的 location：房间配置里的
 * WorldType 可能是旧数据（例如海难分片还写着 forest），按它过滤会掉走整批模组选项。
 */
const shardType = computed(() => {
  if (view.value && view.value.location) return view.value.location;
  const list = (rooms.current && rooms.current.shards) || [];
  const found = list.find(x => x.name === shard.value);
  return (found && found.worldType) || 'forest';
});

const typeLabel = computed(() => WORLD_TYPE_LABEL[shardType.value] || shardType.value);
const modLabel = computed(() => (view.value && view.value.mod ? MOD_LABEL[view.value.mod] : ''));

const shardHint = computed(() =>
  `${labelOf(shard.value)} (${modLabel.value || typeLabel.value})`);

/** 提示文案用的世界描述：“岛屿冒险（海难）”比只写模组名更清楚。 */
const worldLabel = computed(() =>
  modLabel.value ? `${modLabel.value}（${typeLabel.value}）` : typeLabel.value);

/** 服务器运行中冻结全部修改：游戏只在启动时读配置，改了也不生效 */
const frozen = computed(() => rooms.running);

/**
 * 世界已生成的房间冻结「世界生成」类配置：
 * 这些选项只在生成世界时被读取，已有地图不会重建，改了纯属误导。
 *
 * 使用 leveldataoverride.lua 的存档（客户端生成过世界）天然就是这种状态：
 * 游戏只认它里面的完整世界定义，面板也只能改世界规则。
 */
const worldGenerated = computed(() => !!(view.value?.hasSave || view.value?.levelDataInUse));
const worldgenFrozen = computed(() => frozen.value || worldGenerated.value);

/** 存档用的是游戏自己的 leveldataoverride.lua：预设与“启用本文件”由游戏固定，不展示开关。 */
const levelDataInUse = computed(() => !!view.value?.levelDataInUse);

/** 候选定义不丢弃，显隐仅影响展示；缺省开关取源码默认值。 */
const displayGroups = computed(() => {
  const groups = view.value?.groups || [];
  const island = groups.flatMap(g => g.options).find(o => o.name === 'volcanoisland');
  if (island && valueOf(island) !== 'none') return groups;
  const hidden = new Set(view.value?.volcanoIslandOnly || []);
  return groups.map(g => ({ ...g, options: g.options.filter(o => !hidden.has(o.name)) }))
    .filter(g => g.options.length > 0);
});

const changedCount = computed(() =>
  displayGroups.value.reduce((n, g) => n + g.options.filter(isChanged).length, 0));

const settingsChanged = computed(() =>
  enabled.value !== original.enabled
  || worldgenPreset.value !== original.worldgenPreset
  || settingsPreset.value !== original.settingsPreset);

const currentDirty = computed(() => Object.keys(draft).length > 0 || settingsChanged.value);
const otherShardsDirty = computed(() =>
  Object.entries(shardCache).some(([s, st]) => s !== shard.value && isShardStateDirty(st)));
const dirty = computed(() => currentDirty.value || otherShardsDirty.value);
const canReset = computed(() => settingsChanged.value || displayGroups.value.some(g =>
  !(worldgenFrozen.value && g.category === 'worldgen') && g.options.some(isChanged)));

function isShardDirty(name) {
  if (name === shard.value) return currentDirty.value;
  return isShardStateDirty(shardCache[name]);
}

const worldgenPresets = computed(() => view.value?.presets?.worldgen || []);
const settingsPresets = computed(() => view.value?.presets?.settings || []);

/**
 * 预设与分片类型不一致。
 *
 * 引擎只按预设生成世界，既不看分片叫什么，也不看面板里的类型：
 * 洞穴型分片配成 SURVIVAL_TOGETHER 就会长出第二张地表型地图。
 * 世界生成不可逆，所以这里必须显式提醒，而不是等玩家下去才发现。
 *
 * 模组世界不套这个规则：海难与火山的预设本来就不同名，也不带 CAVE 字样。
 */
const presetMismatch = computed(() => {
  if (view.value?.mod) return false;
  const p = worldgenPreset.value || '';
  if (!p) return false;
  const isCavePreset = p.toUpperCase().includes('CAVE');
  return (shardType.value === 'cave') !== isCavePreset;
});

/** 按类别拆分分组 */
const settingsGroups = computed(() =>
  displayGroups.value.filter(g => g.category !== 'worldgen'));
const worldgenGroups = computed(() =>
  displayGroups.value.filter(g => g.category === 'worldgen'));

const activeGroups = computed(() =>
  category.value === 'worldgen' ? worldgenGroups.value : settingsGroups.value);

const categoryCounts = computed(() => ({
  settings: settingsGroups.value.reduce((n, g) => n + g.options.length, 0),
  worldgen: worldgenGroups.value.reduce((n, g) => n + g.options.length, 0),
}));

/**
 * 默认停在有内容的标签。
 * 存档使用 leveldataoverride.lua 时世界生成全是只读的，若当前标签一篇空白，
 * 用户会以为配置丢了。仅在用户未手动切换时调整。
 */
watch(
  categoryCounts,
  counts => {
    if (categoryPinned.value || !view.value) return;
    if (counts[category.value] === 0) {
      const other = category.value === 'settings' ? 'worldgen' : 'settings';
      if (counts[other] > 0) category.value = other;
    }
  },
  { immediate: true },
);

const visibleGroups = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw && !onlyChanged.value) return activeGroups.value;

  return activeGroups.value
    .map(g => ({
      ...g,
      options: g.options.filter(o => {
        if (onlyChanged.value && !isChanged(o)) return false;
        if (!kw) return true;
        return o.name.toLowerCase().includes(kw)
          || (o.label || '').toLowerCase().includes(kw)
          || (o.values || []).some(v => (v.label || '').toLowerCase().includes(kw));
      }),
    }))
    .filter(g => g.options.length > 0);
});

const activeAnchorId = computed(() => {
  if (visibleGroups.value.some(g => g.id === spyId.value)) return spyId.value;
  return visibleGroups.value[0]?.id || '';
});

const outlineItems = computed(() => {
  const visibleIds = new Set(visibleGroups.value.map(group => group.id));
  return activeGroups.value.map(group => {
    const changed = group.options.filter(isChanged).length;
    return {
      id: group.id,
      label: group.label || group.id,
      disabled: !visibleIds.has(group.id),
      badge: changed > 0 ? changed : undefined,
      badgeTone: 'success',
      badgeAriaLabel: changed > 0 ? `${changed} 项已修改` : undefined,
      group,
    };
  });
});

function onOutlinePreload(item) {
  if (item?.group) preloadIcons([item.group]);
}

const hasActiveFilter = computed(() => !!keyword.value.trim() || onlyChanged.value);

const shardIndicator = useSlidingIndicator(
  shardTabsRef,
  '.shard-tab[data-state="active"]',
  () => [shard.value, rooms.shards.join(','), rooms.shards.map(s => isShardDirty(s)).join(',')],
);
const categoryIndicator = useSlidingIndicator(
  categorySegRef,
  '.seg-btn.is-active',
  () => [category.value, !!view.value, worldGenerated.value, categoryCounts.value.settings, categoryCounts.value.worldgen],
);

function setSectionRef(id, el) {
  if (el) sectionEls.value[id] = el;
  else delete sectionEls.value[id];
}

function updateSpy() {
  const el = scroller.value;
  const groups = visibleGroups.value;
  if (!el || !groups.length) return;
  const threshold = el.getBoundingClientRect().top + (toolbarHeight.value || 60) + 48;
  let current = groups[0].id;
  for (const g of groups) {
    const node = sectionEls.value[g.id];
    if (!node) continue;
    if (node.getBoundingClientRect().top <= threshold) current = g.id;
  }
  spyId.value = current;
}

function onScroll() {
  if (spyRafId) return;
  spyRafId = requestAnimationFrame(() => {
    spyRafId = 0;
    updateSpy();
  });
}

function jumpToGroup(id) {
  const el = scroller.value;
  const target = sectionEls.value[id];
  if (!el || !target) return;
  spyId.value = id;
  const offset = (toolbarHeight.value || 60) + 12;
  const top = target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - offset;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollTo({ top: Math.max(0, top), behavior: reduced ? 'auto' : 'smooth' });
}

watch([shard, category], () => {
  spyId.value = '';
  sectionEls.value = {};
  nextTick(() => {
    scroller.value?.scrollTo({ top: 0 });
  });
});
watch(visibleGroups, groups => {
  if (groups.length) preloadIcons(groups.slice(0, 3));
}, { immediate: true });

function clearFilters() {
  keyword.value = '';
  onlyChanged.value = false;
}

/* ---------- 取值读写 ---------- */

function isChanged(o) {
  return valueOf(o) !== o.default;
}

function valueOf(o) {
  return o.name in draft ? draft[o.name] : (originalOverrides.value[o.name] ?? o.default);
}

function onOptionChange(o, value) {
  if (frozen.value) return;
  // 世界已生成时，世界生成类选项锁死（与控件 disabled 双保险）
  if (worldgenFrozen.value && worldsettingsCategory.value[o.name] === 'worldgen') return;
  // 回到载入值才算撤销；恢复默认仍需点名写回。
  if (value === (originalOverrides.value[o.name] ?? o.default)) delete draft[o.name];
  else draft[o.name] = value;
}

/* ---------- 加载与保存 ---------- */

function isShardStateDirty(st) {
  if (!st) return false;
  return Object.keys(st.draft).length > 0
    || st.enabled !== st.original.enabled
    || st.worldgenPreset !== st.original.worldgenPreset
    || st.settingsPreset !== st.original.settingsPreset;
}

function syncToCache() {
  const cur = loadedShard.value;
  if (!cur || !shardCache[cur]) return;
  shardCache[cur].enabled = enabled.value;
  shardCache[cur].worldgenPreset = worldgenPreset.value;
  shardCache[cur].settingsPreset = settingsPreset.value;
  shardCache[cur].draft = { ...draft };
}

function restoreFromCache(name) {
  const st = shardCache[name];
  if (!st) return false;
  loadedShard.value = name;
  displayedShard.value = name;
  view.value = st.view;
  originalOverrides.value = { ...st.originalOverrides };
  original.enabled = st.original.enabled;
  original.worldgenPreset = st.original.worldgenPreset;
  original.settingsPreset = st.original.settingsPreset;
  enabled.value = st.enabled;
  worldgenPreset.value = st.worldgenPreset;
  settingsPreset.value = st.settingsPreset;
  Object.keys(draft).forEach(k => delete draft[k]);
  Object.assign(draft, st.draft);
  return true;
}

function clearShardCache() {
  loadedShard.value = '';
  displayedShard.value = '';
  Object.keys(shardCache).forEach(k => delete shardCache[k]);
}

function applyView(name, data) {
  // leveldataoverride.lua 里没有 override_enabled / 预设字段：它本身就是完整定义，
  // 游戏恒定按它生效，所以开关与预设固定为启用、无预设。
  const levelData = !!data.levelDataInUse;
  const initEnabled = levelData ? true : data.config.overrideEnabled;
  const initWorldgen = data.config.worldgenPreset || '';
  const initSettings = data.config.settingsPreset || '';
  // 原配置另存快照：未知键与隐藏项不计为待保存改动，也不会丢失。
  shardCache[name] = {
    view: data,
    originalOverrides: { ...data.config.overrides },
    original: {
      enabled: initEnabled,
      worldgenPreset: initWorldgen,
      settingsPreset: initSettings,
    },
    enabled: initEnabled,
    worldgenPreset: initWorldgen,
    settingsPreset: initSettings,
    draft: {},
  };
  if (shard.value === name) restoreFromCache(name);
}

async function load(target = shard.value) {
  const roomId = rooms.currentId;
  if (!roomId || !target) {
    view.value = null;
    loadedShard.value = '';
    displayedShard.value = '';
    return;
  }
  const seq = ++loadSeq;
  loading.value = true;
  loadError.value = '';
  try {
    const data = await worldApi.get(roomId, target);
    if (rooms.currentId !== roomId) return;
    applyView(target, data);
  } catch (err) {
    if (seq === loadSeq) {
      loadError.value = err.message;
      view.value = null;
      loadedShard.value = '';
      displayedShard.value = '';
    }
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

/**
 * 切换要编辑的世界。
 *
 * 分片名可以由用户自定义（主分片也可能不叫 Master），所以不能硬编码默认值，
 * 一律以房间当前的启用分片列表为准；列表为空（还没建房间）时什么也不做。
 */
function selectShard(name) {
  if (!name || name === shard.value) return;
  syncToCache();
  loadedShard.value = '';
  shard.value = name;
  if (restoreFromCache(name)) {
    ++loadSeq;
    loading.value = false;
    loadError.value = '';
    return;
  }
  load(name);
}

/**
 * 预解码一组图标并保留引用，切换分组/分类/分片时新挂载的 <img> 可直接命中已解码位图，
 * 避免第一帧空白闪烁。当前展示组立即预热，其余分组在空闲分批暖进缓存。
 */
let idlePreloadTimer = null;

function cancelIdlePreload() {
  if (idlePreloadTimer == null) return;
  if (typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
    window.cancelIdleCallback(idlePreloadTimer);
  } else {
    clearTimeout(idlePreloadTimer);
  }
  idlePreloadTimer = null;
}

function collectIconUrls(groups) {
  const urls = new Set();
  for (const g of groups) {
    for (const o of g.options) {
      const url = iconOf(o.name);
      if (url) urls.add(url);
    }
  }
  return [...urls];
}

function preloadIcons(groups) {
  preloadIconUrls(collectIconUrls(groups));
}

function scheduleBackgroundIconWarmup(groups) {
  cancelIdlePreload();
  const queue = collectIconUrls(groups);
  if (!queue.length) return;
  let offset = 0;
  const BATCH = 16;
  const step = () => {
    idlePreloadTimer = null;
    preloadIconUrls(queue.slice(offset, offset + BATCH));
    offset += BATCH;
    if (offset < queue.length) enqueue();
  };
  const enqueue = () => {
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      idlePreloadTimer = window.requestIdleCallback(step, { timeout: 300 });
    } else {
      idlePreloadTimer = setTimeout(step, 40);
    }
  };
  enqueue();
}

watch(displayGroups, groups => {
  scheduleBackgroundIconWarmup([...activeGroups.value, ...groups]);
}, { immediate: true });

onUnmounted(() => {
  cancelIdlePreload();
  if (spyRafId) window.cancelAnimationFrame(spyRafId);
});

function buildSavePayload(roomId, shardName, st) {
  const levelData = !!st.view?.levelDataInUse;
  return {
    room: roomId,
    shard: shardName,
    overrideEnabled: st.enabled,
    worldgenPreset: st.worldgenPreset,
    settingsPreset: st.settingsPreset,
    overrides: onlySettingsFor(st.view, levelData
      ? { ...st.draft }
      : { ...st.originalOverrides, ...st.draft }),
  };
}

async function save() {
  if (frozen.value) {
    toast('服务器运行中，请先关闭服务器再保存', 'warn');
    return;
  }
  syncToCache();
  const roomId = rooms.currentId;
  const currentShard = shard.value;
  const ordered = [
    ...rooms.shards.filter(s => s in shardCache),
    ...Object.keys(shardCache).filter(s => !rooms.shards.includes(s)),
  ];
  const targets = ordered.filter(s => isShardStateDirty(shardCache[s]));
  if (!targets.length) return;

  saving.value = true;
  const { ok, data } = await guard(
    async () => {
      let needRestart = false;
      for (const s of targets) {
        const res = await worldApi.save(buildSavePayload(roomId, s, shardCache[s]));
        if (res && res.needRestart) needRestart = true;
        if (s !== currentShard) delete shardCache[s];
      }
      return { needRestart };
    },
    { success: '世界配置已保存' },
  );
  saving.value = false;
  if (!ok) return;
  // 游戏只在启动时读这个文件，运行中的分片感知不到改动
  if (data && data.needRestart) toast('有分片正在运行，重启后才会生效');
  await load(currentShard);
}

function resetGroup(group) {
  if (!group || frozen.value) return;
  if (worldgenFrozen.value && group.category === 'worldgen') return;
  for (const o of group.options) onOptionChange(o, o.default);
}

function resetAll() {
  for (const g of displayGroups.value) {
    if (worldgenFrozen.value && g.category === 'worldgen') continue;
    for (const o of g.options) onOptionChange(o, o.default);
  }
  enabled.value = original.enabled;
  worldgenPreset.value = original.worldgenPreset;
  settingsPreset.value = original.settingsPreset;
}

/** leveldata 只提交规则增量；普通文件整表保存，必须保留只读生成原值。 */
function onlySettingsFor(viewData, overrides) {
  if (!viewData?.levelDataInUse) return overrides;
  const categoryOf = {};
  for (const g of viewData.groups || []) {
    for (const o of g.options) categoryOf[o.name] = g.category;
  }
  const out = {};
  for (const [k, v] of Object.entries(overrides)) {
    if (categoryOf[k] !== 'worldgen') out[k] = v;
  }
  return out;
}

const worldsettingsCategory = computed(() => {
  const out = {};
  for (const g of view.value?.groups || []) {
    for (const o of g.options) out[o.name] = g.category;
  }
  return out;
});
/* ---------- 生命周期 ---------- */

watch(() => rooms.currentId, () => {
  clearShardCache();
  shard.value = '';
  selectShard(rooms.shards[0]);
});
// 分片被停用或删除后，当前选中的世界会失效，回落到列表第一个
watch(() => rooms.shards.join(','), () => {
  for (const k of Object.keys(shardCache)) {
    if (!rooms.shards.includes(k)) delete shardCache[k];
  }
  if (rooms.shards.includes(shard.value)) return;
  loadedShard.value = '';
  shard.value = '';
  selectShard(rooms.shards[0]);
});

onMounted(() => selectShard(rooms.shards[0]));
</script>

<template>
  <TabsRoot :model-value="shard" as-child @update:model-value="selectShard">
    <UiCard
      flush
      fill
      class="world-options-card"
      aria-label="世界配置"
      :aria-busy="loading"
      :style="{ '--world-toolbar-height': `${toolbarHeight || 60}px` }"
    >
      <h2 class="sr-only">世界配置</h2>
      <UiToolbar ref="toolbarRef" overlay aria-label="世界配置工具栏" leading-class="overflow-hidden">
        <template #default="{ width }">
          <template v-if="rooms.shards.length">
            <TabsList
              v-if="width >= 900"
              ref="shardTabsRef"
              class="world-shard-tabs shrink-0"
              :class="{ 'has-indicator': shardIndicator.ready.value }"
              aria-label="配置分片"
            >
              <span
                aria-hidden="true"
                class="tab-pill-indicator"
                :class="{ 'is-animated': shardIndicator.animated.value }"
                :style="shardIndicator.style.value"
              />
              <TabsTrigger v-for="s in rooms.shards" :key="s" :value="s" class="shard-tab" :disabled="saving">
                <span>{{ labelOf(s) }}</span>
                <span v-if="isShardDirty(s)" class="shard-tab-dirty" aria-hidden="true" />
              </TabsTrigger>
            </TabsList>
            <Select v-else :model-value="shard" :disabled="saving" @update:model-value="selectShard">
              <SelectTrigger aria-label="配置分片" class="h-8 w-auto min-w-[84px] max-w-[180px] shrink-0 rounded-lg px-related text-xs shadow-none">
                <SelectValue as-child>
                  <span class="flex min-w-0 items-center gap-related">
                    <span v-if="isShardDirty(shard)" class="shard-tab-dirty" aria-hidden="true" />
                    <span class="truncate font-medium">{{ labelOf(shard) }}</span>
                    <span v-if="view && width >= 680" class="truncate text-2xs text-muted-foreground">· {{ worldLabel }}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                <SelectGroup>
                  <SelectItem v-for="s in rooms.shards" :key="s" :value="s">
                    <span class="flex items-center gap-2">
                      <span>{{ labelOf(s) }}</span>
                      <span v-if="isShardDirty(s)" class="shard-tab-dirty" aria-hidden="true" />
                    </span>
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </template>
          <Skeleton v-else-if="isInitialLoading" class="h-8 w-28 shrink-0 rounded-lg" aria-hidden="true" />

          <template v-if="view">
            <Badge v-if="width >= 900" variant="outline" class="world-type-label shrink-0 rounded-md">{{ worldLabel }}</Badge>

            <template v-if="!loadError">
              <div
                v-if="width >= 640"
                ref="categorySegRef"
                class="seg shrink-0"
                :class="{ 'has-indicator': categoryIndicator.ready.value }"
                role="group"
                aria-label="配置类别"
              >
                <span
                  aria-hidden="true"
                  class="tab-pill-indicator"
                  :class="{ 'is-animated': categoryIndicator.animated.value }"
                  :style="categoryIndicator.style.value"
                />
                <button
                  class="seg-btn"
                  :class="{ 'is-active': category === 'settings' }"
                  :aria-pressed="category === 'settings'"
                  type="button"
                  @pointerenter="preloadIcons(settingsGroups.slice(0, 2))"
                  @focus="preloadIcons(settingsGroups.slice(0, 2))"
                  @click="pickCategory('settings')"
                >
                  <span>世界规则</span>
                  <span class="seg-count">{{ categoryCounts.settings }}</span>
                </button>
                <button
                  class="seg-btn"
                  :class="{ 'is-active': category === 'worldgen', 'has-icon': worldGenerated }"
                  :aria-pressed="category === 'worldgen'"
                  type="button"
                  @pointerenter="preloadIcons(worldgenGroups.slice(0, 2))"
                  @focus="preloadIcons(worldgenGroups.slice(0, 2))"
                  @click="pickCategory('worldgen')"
                >
                  <PhLockSimple v-if="worldGenerated" class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span>世界生成</span>
                  <span class="seg-count">{{ categoryCounts.worldgen }}</span>
                </button>
              </div>
              <Select v-else :model-value="category" @update:model-value="pickCategory">
                <SelectTrigger aria-label="配置类别" class="h-8 w-auto shrink-0 rounded-lg px-related text-xs shadow-none">
                  <SelectValue as-child>
                    <span class="flex items-center gap-tight whitespace-nowrap">
                      <PhLockSimple v-if="worldGenerated && category === 'worldgen'" class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span>{{ category === 'settings' ? '世界规则' : '世界生成' }}</span>
                      <span class="text-2xs text-muted-foreground tabular-nums">{{ categoryCounts[category] }}</span>
                    </span>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  <SelectGroup>
                    <SelectItem value="settings">世界规则（{{ categoryCounts.settings }}）</SelectItem>
                    <SelectItem value="worldgen">{{ worldGenerated ? '世界生成（只读 · ' : '世界生成（' }}{{ categoryCounts.worldgen }}）</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>

              <label v-if="width >= 820" class="world-only-changed shrink-0">
                <Switch v-model="onlyChanged" aria-label="只看已改动" />
                <span>只看已改动</span>
              </label>
              <Tooltip v-else>
                <TooltipTrigger as-child>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    class="size-8 shrink-0 rounded-lg shadow-none"
                    :class="onlyChanged ? 'world-filter-active' : 'text-muted-foreground'"
                    aria-label="只看已改动"
                    :aria-pressed="onlyChanged"
                    @click="onlyChanged = !onlyChanged"
                  >
                    <PhFunnel class="size-3.5" aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{{ onlyChanged ? '仅显示已改动项（点击显示全部）' : '只看已改动项' }}</TooltipContent>
              </Tooltip>
            </template>
          </template>
          <template v-else-if="isInitialLoading">
            <Skeleton v-if="width >= 900" class="h-5 w-14 shrink-0 rounded-md" aria-hidden="true" />
            <Skeleton class="h-8 shrink-0 rounded-lg" :class="width >= 640 ? 'w-44' : 'w-24'" aria-hidden="true" />
            <Skeleton class="shrink-0 rounded-lg" :class="width >= 820 ? 'h-5 w-24' : 'size-8'" aria-hidden="true" />
          </template>
        </template>

        <template #actions="{ width }">
          <template v-if="view">
            <PopoverRoot :key="shard">
              <PopoverTrigger as-child>
                <Button variant="ghost" size="icon-sm" class="size-8 shrink-0 rounded-lg text-muted-foreground hover:text-foreground" aria-label="路径与说明" title="路径与说明">
                  <Icon name="info" size="16" />
                </Button>
              </PopoverTrigger>
              <PopoverPortal>
                <PopoverContent class="world-details-popover" align="end" :side-offset="8" :collision-padding="12" aria-labelledby="world-details-title">
                  <div class="flex items-center justify-between gap-3">
                    <h3 id="world-details-title" class="text-sm font-semibold">路径与说明</h3>
                    <PopoverClose as-child>
                      <Button variant="ghost" size="icon-sm" aria-label="关闭路径与说明"><Icon name="x" size="14" /></Button>
                    </PopoverClose>
                  </div>
                  <code class="world-details-path block break-all text-xs">{{ view.file }}</code>
                  <p class="text-xs leading-relaxed text-muted-foreground">世界规则在重启后生效；世界生成只在建图时读取，已有地图不会重新生成。</p>
                  <p v-if="levelDataInUse" class="text-xs leading-relaxed text-muted-foreground">此存档使用游戏生成的 leveldataoverride.lua，仅保存修改过的世界规则。</p>
                  <p v-else class="text-xs leading-relaxed text-muted-foreground">使用 worldgenoverride.lua 覆写世界规则与生成项；预设与启用开关已直接展示在下方配置栏。</p>
                </PopoverContent>
              </PopoverPortal>
            </PopoverRoot>
            <IconAction variant="outline" :show-label="width >= 960" icon="undo" label="重置" :disabled="!canReset || frozen || loading || saving" @click="resetAll" />
            <Button size="sm" class="h-8 shrink-0 gap-related rounded-lg px-group text-xs" :disabled="!dirty || frozen || loading || saving" @click="save">
              <PhFloppyDisk class="size-3.5" aria-hidden="true" />
              <span class="button-labels">
                <span>{{ saving ? '保存中…' : '保存' }}</span>
                <span aria-hidden="true" data-hidden>保存中…</span>
              </span>
              <span
                class="world-save-count tabular-nums"
                :class="{ 'invisible': !(changedCount > 0 && !saving) }"
                :aria-hidden="!(changedCount > 0 && !saving) || undefined"
              >{{ changedCount > 0 ? changedCount : 0 }}</span>
            </Button>
          </template>
          <template v-else-if="isInitialLoading">
            <Skeleton class="size-8 shrink-0 rounded-lg" aria-hidden="true" />
            <Skeleton class="h-7 shrink-0 rounded-md" :class="width >= 960 ? 'w-[60px]' : 'w-7'" aria-hidden="true" />
            <Skeleton class="h-8 w-[100px] shrink-0 rounded-lg" aria-hidden="true" />
          </template>
        </template>
      </UiToolbar>

      <TabsContent :value="shard" class="flex min-h-0 flex-1 flex-col overflow-hidden outline-none" aria-label="世界配置列表">
        <div v-if="isInitialLoading" role="status" aria-label="正在加载世界配置" class="world-flow-layout">
          <span class="sr-only">正在加载世界配置…</span>
          <UiOutline title="目录" loading :skeleton-widths="SKELETON_NAV_WIDTHS" />
          <div class="world-scroller-stage">
            <div class="world-scroller" aria-hidden="true">
              <div class="opt-group-head">
                <div class="opt-group-meta">
                  <Skeleton class="h-4 w-10 rounded-sm" />
                  <Skeleton class="h-3 w-12 rounded-sm" />
                </div>
                <Skeleton class="h-4 w-[84px] rounded-sm" />
              </div>
              <div class="opt-group-body">
                <div v-for="(w, idx) in SKELETON_OPT_WIDTHS" :key="idx" class="opt-row">
                  <Skeleton class="size-14 shrink-0 rounded-sm" />
                  <div class="opt-row-main">
                    <Skeleton class="h-3.5 rounded-sm" :class="w" />
                    <Skeleton class="h-4 w-12 rounded-sm" />
                    <Skeleton class="mt-tight h-[2.5px] w-[84px] max-w-full rounded-full" />
                  </div>
                  <Skeleton class="h-[29px] w-[85px] shrink-0 rounded-sm" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-else-if="!rooms.current" class="world-empty-state">
          <Empty>
            <EmptyDescription>还没有可配置的房间，请先在「房间管理」新建一个房间。</EmptyDescription>
            <EmptyContent>
              <Button size="sm" variant="outline" @click="ui.openRoomEditor()">前往新建房间</Button>
            </EmptyContent>
          </Empty>
        </div>

        <div v-else-if="loadError" role="alert" class="world-error-state">
          <Icon name="alert" size="18" class="text-destructive" />
          <p class="text-sm font-medium text-destructive">读取失败：{{ loadError }}</p>
          <p class="text-xs text-muted-foreground">检查面板服务与存档目录权限后可重试读取当前分片配置。</p>
          <Button size="sm" variant="outline" class="mt-1" @click="load(shard)">重新加载</Button>
        </div>

        <div
          v-else-if="view"
          class="world-flow-layout transition-opacity duration-150"
          :class="{ 'opacity-65': loading && loadedShard !== shard }"
        >
          <UiOutline
            v-if="outlineItems.length"
            title="目录"
            aria-label="配置分组目录"
            :items="outlineItems"
            :active-id="activeAnchorId"
            @select="jumpToGroup"
            @preload="onOutlinePreload"
          />

          <div class="world-scroller-stage">
            <div
              ref="scroller"
              data-slot="page-scroll"
              class="world-scroller"
              tabindex="0"
              role="region"
              aria-label="世界配置选项"
              @scroll="onScroll"
            >
              <div v-if="!levelDataInUse" role="region" aria-label="预设与启用" class="world-presets-bar mb-panel">
                <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
                  <Field class="min-w-[180px] flex-1 max-w-xs gap-tight">
                    <FieldLabel for="w-worldgen">世界生成预设</FieldLabel>
                    <Select v-model="worldgenPreset" :disabled="worldgenFrozen || loading || saving">
                      <SelectTrigger id="w-worldgen" class="h-8 w-full bg-card text-xs"><SelectValue :placeholder="worldgenPreset || '选择预设'" /></SelectTrigger>
                      <SelectContent position="popper" align="start">
                        <SelectGroup>
                          <SelectItem v-for="p in worldgenPresets" :key="p.data" :value="p.data">{{ p.label ? p.label + '（' + p.data + '）' : p.data }}</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field class="min-w-[180px] flex-1 max-w-xs gap-tight">
                    <FieldLabel for="w-settings">世界规则预设</FieldLabel>
                    <Select v-model="settingsPreset" :disabled="frozen || loading || saving">
                      <SelectTrigger id="w-settings" class="h-8 w-full bg-card text-xs"><SelectValue :placeholder="settingsPreset || '选择预设'" /></SelectTrigger>
                      <SelectContent position="popper" align="start">
                        <SelectGroup>
                          <SelectItem v-for="p in settingsPresets" :key="p.data" :value="p.data">{{ p.label ? p.label + '（' + p.data + '）' : p.data }}</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <label class="world-enabled flex h-8 items-center gap-2 text-xs font-medium">
                    <Switch v-model="enabled" aria-label="启用本文件" :disabled="frozen || loading || saving" />
                    <span>启用本文件</span>
                  </label>
                </div>
              </div>

              <div v-if="frozen || (!enabled && !levelDataInUse) || presetMismatch" class="world-notices mb-panel">
                <div v-if="frozen" role="status" class="world-notice">
                  <Icon name="alert" size="15" class="shrink-0" />
                  <span class="min-w-0 flex-1">服务器运行中，配置已冻结。请先在「概览」关闭服务器再修改。</span>
                  <Button size="sm" variant="outline" class="h-6 shrink-0 px-2 text-xs" @click="ui.select('overview')">前往概览</Button>
                </div>
                <div v-if="!enabled && !levelDataInUse" class="world-notice">
                  <Icon name="info" size="15" class="shrink-0" />
                  <span>已关闭 override_enabled，本文件中的设置不会应用。</span>
                </div>
                <div v-if="presetMismatch" role="alert" class="world-notice world-notice-danger">
                  <Icon name="alert" size="15" class="shrink-0" />
                  <span>
                    预设 {{ worldgenPreset }} 与 {{ shardHint }} 类型不一致。
                    {{ worldGenerated ? '地图已生成，修改预设不会重建地图。' : '请在上方「世界生成预设」中选择匹配的预设后再启动。' }}
                  </span>
                </div>
              </div>

              <Empty v-if="!visibleGroups.length" class="py-12">
                <EmptyDescription>{{ onlyChanged && keyword.trim() ? '当前搜索条件下没有已改动的选项' : onlyChanged ? '当前分类下还没有已改动的选项' : '没有找到匹配的配置项' }}</EmptyDescription>
                <EmptyContent v-if="hasActiveFilter" class="flex-row flex-wrap justify-center gap-2">
                  <Button v-if="keyword.trim()" size="sm" variant="outline" @click="keyword = ''">清空搜索</Button>
                  <Button v-if="onlyChanged" size="sm" variant="outline" @click="onlyChanged = false">显示全部选项</Button>
                  <Button v-if="keyword.trim() && onlyChanged" size="sm" variant="ghost" @click="clearFilters">重置筛选</Button>
                </EmptyContent>
              </Empty>
              <div v-else class="flex flex-col gap-8">
                <div
                  v-for="g in visibleGroups"
                  :key="`${displayedShard}:${category}:${g.id}`"
                  :ref="(el) => setSectionRef(g.id, el)"
                  class="world-flow-section"
                >
                  <OptionGroupPanel
                    :group="g"
                    :value-of="valueOf"
                    :is-changed="isChanged"
                    :disabled="loading || saving || frozen || (worldGenerated && category === 'worldgen')"
                    @change="onOptionChange"
                    @reset-group="resetGroup"
                  />
                </div>
              </div>
            </div>

            <UiFloatingSearch
              v-model="keyword"
              label="搜索世界配置"
              placeholder="搜索选项（中英文均可）"
            />
          </div>
        </div>
      </TabsContent>
    </UiCard>
  </TabsRoot>
</template>
