<script setup>
import { computed, onMounted, ref } from 'vue';
import iconUrl from '@/assets/icon.png';
import {
  PhArchive, PhCaretUpDown, PhDesktop, PhFolder, PhGear, PhGlobe, PhHardDrives,
  PhMoon, PhPackage, PhShieldCheck, PhSignOut, PhSquaresFour, PhStack, PhSun,
  PhTerminalWindow, PhUser, PhUsers,
} from '@phosphor-icons/vue';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarSeparator, SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { useAuthStore } from '@/stores/auth.js';
import { useRoomsStore } from '@/stores/rooms.js';
import { useSystemStore } from '@/stores/system.js';
import { useUiStore } from '@/stores/ui.js';
import { useTheme } from '@/composables/useTheme.js';
import { guard, toast } from '@/lib/toast.js';

const auth = useAuthStore();
const rooms = useRoomsStore();
const ui = useUiStore();
const system = useSystemStore();
const theme = useTheme();
const { isMobile, setOpenMobile, state } = useSidebar();

const menuOpen = ref(false);
const loggingOut = ref(false);

const icons = {
  dashboard: PhSquaresFour, terminal: PhTerminalWindow, server: PhStack, globe: PhGlobe,
  package: PhPackage, users: PhUsers, archive: PhArchive, folder: PhFolder,
  settings: PhGear,
};

const themeOptions = [
  { key: 'auto', label: '自动', icon: PhDesktop },
  { key: 'light', label: '浅色', icon: PhSun },
  { key: 'dark', label: '深色', icon: PhMoon },
];

const displayName = computed(() => auth.username?.trim() || 'admin');
const avatarLetter = computed(() => displayName.value.slice(0, 1).toUpperCase());
const securityStatusText = computed(() => {
  if (auth.envManaged) return '启动参数鉴权';
  return auth.enabled ? '已开启密码保护' : '本地免密模式';
});
const panelVersion = computed(() => rooms.meta?.panelVersion || '');

onMounted(() => guard(() => system.refresh()));

function navigate(key) {
  ui.select(key);
  setOpenMobile(false);
}

function openSettingsSection(section) {
  menuOpen.value = false;
  ui.openSettings(section);
  setOpenMobile(false);
}

function selectTheme(mode) {
  theme.set(mode);
  toast(`主题：${theme.label.value}`);
}

async function onLogout() {
  if (loggingOut.value) return;
  loggingOut.value = true;
  try {
    menuOpen.value = false;
    await guard(() => auth.logout(), { success: '已退出登录' });
    setOpenMobile(false);
  } finally {
    loggingOut.value = false;
  }
}
</script>

<template>
  <Sidebar collapsible="icon" class="shrink-0 border-none">
    <SidebarHeader class="h-12 shrink-0 justify-center border-b border-sidebar-border px-group py-0 md:mt-related md:border-none group-data-[collapsible=icon]:px-related">
      <div class="flex min-w-0 items-center gap-related group-data-[collapsible=icon]:justify-center">
        <img
          :src="iconUrl"
          alt="DST"
          width="28"
          height="28"
          class="size-7 shrink-0 rounded-lg object-cover shadow-xs ring-1 ring-border"
        />
        <span class="truncate text-sm font-semibold tracking-tight text-sidebar-foreground group-data-[collapsible=icon]:hidden">
          DST 开服控制台
        </span>
        <SidebarTrigger
          class="ml-auto size-7 shrink-0 md:hidden"
          aria-controls="app-navigation"
          aria-label="收起导航"
          size="icon-sm"
        />
      </div>
    </SidebarHeader>

    <SidebarContent class="pt-tight">
      <nav id="app-navigation" aria-label="主导航" class="flex flex-1 flex-col">
        <template v-for="(group, index) in ui.navGroups" :key="group.key">
          <SidebarSeparator v-if="index > 0" class="my-related hidden group-data-[collapsible=icon]:block" />
          <SidebarGroup :class="index === 0 ? 'pt-tight pb-related' : 'pt-related pb-related'">
            <SidebarGroupLabel class="h-7 px-related text-2xs font-medium tracking-wider text-muted-foreground whitespace-nowrap overflow-hidden group-data-[collapsible=icon]:hidden">
              {{ group.label }}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu class="gap-tight">
                <SidebarMenuItem v-for="tab in group.items" :key="tab.key">
                  <SidebarMenuButton
                    class="h-8.5 gap-related rounded-lg px-related text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground [&_svg]:text-muted-foreground hover:[&_svg]:text-sidebar-foreground data-active:[&_svg]:text-sidebar-accent-foreground"
                    :is-active="ui.activeTab === tab.key"
                    :aria-current="ui.activeTab === tab.key ? 'page' : undefined"
                    :tooltip="tab.label"
                    @click="navigate(tab.key)"
                  >
                    <component :is="icons[tab.icon]" aria-hidden="true" />
                    <span>{{ tab.label }}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </template>
      </nav>
    </SidebarContent>

    <SidebarFooter class="px-related pt-tight pb-group md:pb-related group-data-[collapsible=icon]:items-center">
      <Popover v-model:open="menuOpen">
        <PopoverTrigger as-child>
          <button
            type="button"
            class="group/user flex w-full cursor-pointer items-center gap-related rounded-xl border border-sidebar-border bg-background p-related text-left shadow-xs transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring data-[state=open]:bg-background dark:bg-card dark:hover:bg-card dark:data-[state=open]:bg-card group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:rounded-lg group-data-[collapsible=icon]:p-0"
            :aria-label="`当前用户：${displayName}（${securityStatusText}）`"
            :title="state === 'collapsed' && !isMobile ? `${displayName} · ${securityStatusText}` : undefined"
          >
            <span
              class="relative flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary transition-colors group-data-[collapsible=icon]:size-full group-data-[collapsible=icon]:rounded-md"
            >
              <span v-if="avatarLetter" aria-hidden="true">{{ avatarLetter }}</span>
              <PhUser v-else class="size-4" aria-hidden="true" />
              <span
                v-if="auth.enabled"
                aria-hidden="true"
                class="absolute -top-0.5 -right-0.5 hidden size-2 rounded-full bg-success ring-2 ring-background dark:ring-card group-data-[collapsible=icon]:block"
              />
            </span>
            <span class="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
              <span class="block truncate text-xs font-medium leading-tight text-foreground">
                {{ displayName }}
              </span>
              <span class="mt-tight block truncate text-2xs leading-tight text-muted-foreground">
                {{ securityStatusText }}
              </span>
            </span>
            <PhCaretUpDown
              aria-hidden="true"
              class="size-3.5 shrink-0 text-muted-foreground/50 transition-colors group-hover/user:text-foreground group-data-[collapsible=icon]:hidden"
            />
          </button>
        </PopoverTrigger>

        <PopoverContent
          :side="state === 'collapsed' && !isMobile ? 'right' : 'top'"
          :align="state === 'collapsed' && !isMobile ? 'end' : 'start'"
          :side-offset="8"
          class="w-56 gap-0 rounded-xl p-related"
        >
          <div class="flex items-center gap-related px-related py-related">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
              <span v-if="avatarLetter" aria-hidden="true">{{ avatarLetter }}</span>
              <PhUser v-else class="size-4" aria-hidden="true" />
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-tight">
                <span class="truncate text-xs font-semibold text-foreground">{{ displayName }}</span>
                <Badge v-if="panelVersion" variant="secondary" class="h-4 px-tight font-mono text-2xs font-normal">
                  {{ panelVersion }}
                </Badge>
              </div>
              <p class="mt-tight truncate text-2xs text-muted-foreground">
                {{ securityStatusText }}
              </p>
            </div>
          </div>

          <Separator class="my-related" />

          <!-- 外观主题快切 -->
          <div class="px-related py-tight">
            <div class="mb-tight text-2xs font-medium text-muted-foreground">外观主题</div>
            <div class="grid grid-cols-3 gap-tight rounded-lg bg-muted/60 p-tight" role="group" aria-label="外观主题">
              <button
                v-for="opt in themeOptions"
                :key="opt.key"
                type="button"
                :aria-pressed="theme.mode.value === opt.key"
                class="flex cursor-pointer items-center justify-center gap-tight rounded-md py-tight text-2xs font-medium transition-colors"
                :class="theme.mode.value === opt.key
                  ? 'bg-background text-foreground shadow-xs dark:bg-card'
                  : 'text-muted-foreground hover:text-foreground'"
                @click="selectTheme(opt.key)"
              >
                <component :is="opt.icon" class="size-3 shrink-0" aria-hidden="true" />
                <span>{{ opt.label }}</span>
              </button>
            </div>
          </div>

          <Separator class="my-related" />

          <div role="menu" aria-label="用户功能菜单" class="grid gap-tight">
            <button
              type="button"
              role="menuitem"
              class="flex w-full cursor-pointer items-center gap-related rounded-lg px-related py-related text-left text-xs text-popover-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:outline-none"
              @click="openSettingsSection('system')"
            >
              <PhShieldCheck class="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>{{ auth.enabled ? '账号与密码安全' : '开启密码保护' }}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              class="flex w-full cursor-pointer items-center gap-related rounded-lg px-related py-related text-left text-xs text-popover-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:outline-none"
              @click="openSettingsSection('server')"
            >
              <PhHardDrives class="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>服务器与创意工坊</span>
            </button>
            <button
              type="button"
              role="menuitem"
              class="flex w-full cursor-pointer items-center gap-related rounded-lg px-related py-related text-left text-xs text-popover-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:outline-none"
              @click="openSettingsSection('maintenance')"
            >
              <PhGear class="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>自动维护与系统设置</span>
            </button>

            <template v-if="auth.enabled">
              <Separator class="my-tight" />
              <button
                type="button"
                role="menuitem"
                :disabled="loggingOut"
                class="flex w-full cursor-pointer items-center gap-related rounded-lg px-related py-related text-left text-xs text-destructive transition-colors hover:bg-destructive/10 focus-visible:bg-destructive/10 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                @click="onLogout"
              >
                <PhSignOut class="size-3.5" aria-hidden="true" />
                <span>{{ loggingOut ? '正在退出…' : '退出登录' }}</span>
              </button>
            </template>
          </div>
        </PopoverContent>
      </Popover>
    </SidebarFooter>
  </Sidebar>
</template>
