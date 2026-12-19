import { SettingsPage } from "@/components/settings/SettingsPage";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Host, PermissionMode } from "@bb/domain";
import type { SystemMachineProvider } from "@bb/server-contract";
import type { HostPlatform } from "@bb/host-daemon-contract";
import { Button } from "@bb/shared-ui/button";
import { Icon } from "@bb/shared-ui/icon";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { cn } from "@bb/shared-ui/lib/utils";
import {
  ResourceOverflowMenu,
  ResourceRowDetailChevron,
  targetsResourceAction,
} from "@bb/shared-ui/resource-list";
import { AddMachineDialog } from "@/components/dialogs/AddMachineDialog";
import { AttentionBanner } from "@/components/ui/attention-banner";
import { appToast } from "@/components/ui/app-toast";
import { machineActions } from "@/components/machines/machine-actions";
import { MachineReconnectDialog } from "@/components/machines/MachineReconnectDialog";
import { MachineRemoveDialog } from "@/components/machines/MachineRemoveDialog";
import { MachineStatusDot } from "@/components/machines/MachineStatusDot";
import { MoveServerDialog } from "@/components/machines/MoveServerDialog";
import {
  machineStatusLabel,
  machineStatusTone,
} from "@/components/machines/machine-status";
import { canMoveServerHere } from "@/components/machines/server-move";
import { MachineRenameDialog } from "@/components/settings/MachineRenameDialog";
import { MachineLabel } from "@/components/machines/MachineLabel";
import {
  SettingsBadge,
  SettingsRow,
  SettingsRowList,
  SettingsSection,
} from "@bb/shared-ui/settings-section";
import {
  useRenameHost,
  useResumeHost,
  useRetryHostCleanup,
  useRetryHostUpdate,
  useSuspendHost,
} from "@/hooks/mutations/host-mutations";
import { useHosts } from "@/hooks/queries/host-queries";
import { useSystemMachineProviders } from "@/hooks/queries/machine-provider-queries";
import { useServerMoveStatus } from "@/hooks/queries/server-move-queries";
import { useSidebarNavigation } from "@/hooks/queries/sidebar-navigation-query";
import { useSystemConfig } from "@/hooks/queries/system-queries";
import { machineAttentionIssue } from "@/hooks/useMachineAttention";
import { useHostDaemon } from "@/hooks/useHostDaemon";
import { PERMISSION_MODE_OPTIONS } from "@/lib/permission-mode-options";
import { getMutationErrorMessage } from "@/lib/mutation-errors";
import { getSettingsTargetPath } from "@/components/settings/settings-sections";
import { SettingsInfoNote } from "./SettingsInfoNote";

const PERMISSION_MODE_PRESENTATION: Record<
  PermissionMode,
  (typeof PERMISSION_MODE_OPTIONS)[number]
> = Object.fromEntries(
  PERMISSION_MODE_OPTIONS.map((option) => [option.value, option]),
) as Record<PermissionMode, (typeof PERMISSION_MODE_OPTIONS)[number]>;

const PLATFORM_LABELS: Record<HostPlatform, string | null> = {
  darwin: "macOS",
  linux: "Linux",
  wsl: "WSL",
  win32: "Windows",
  unknown: null,
};

const machinesSettingsI18n = createAppI18n(
  "components-settings-machines-settings-section",
  {
    en: {
      oneProject: "{count} project",
      manyProjects: "{count} projects",
      openHostAria: "Open {name}",
      thisMachineBadge: "this machine",
      serverBadge: "server",
      viaRoute: "via {route}",
      actionsAria: "{name} actions",
      permAcceptEdits: "Accept Edits",
      permAuto: "Approve for me",
      permFull: "Full Access",
      retryUpdateToast: "Update retry requested for {name}",
      suspendedToast: "{name} suspended",
      resumedToast: "{name} resumed",
      cleanupRetriedToast: "Cleanup retried for {name}",
      addMachine: "Add a machine",
      manyOfflineBanner: "{count} machines are offline",
      manyAttentionBanner: "{count} machines need attention",
      offline: "Offline",
      cleanupFailed: "Cleanup failed",
      cleanupFailedWithReason: "Cleanup failed: {reason}",
      aboutServerAria: "About the bb server",
      howMachinesConnectTitle: "How machines connect",
      howMachinesConnectBody:
        "All your machines connect to one central bb server, where your threads and settings are stored. Choose a machine that can stay awake and online to run the server.",
      moveServerNotePrefix:
        "To change which machine runs the server, open the ⋯ menu on another machine below and choose",
      moveServerNoteHighlight: "Move server here",
      loading: "Loading…",
      empty: "No machines yet.",
      showFewerMachines: "Show fewer machines",
      showAllMachines: "Show all machines",
      renameFailed: "Couldn't rename the machine.",
    },
    "zh-CN": {
      oneProject: "{count} 个项目",
      manyProjects: "{count} 个项目",
      openHostAria: "打开 {name}",
      thisMachineBadge: "当前机器",
      serverBadge: "服务端",
      viaRoute: "通过 {route}",
      actionsAria: "{name} 操作",
      permAcceptEdits: "自动接受编辑",
      permAuto: "自动批准",
      permFull: "完全访问权限",
      retryUpdateToast: "已请求为 {name} 重试更新",
      suspendedToast: "{name} 已暂停",
      resumedToast: "{name} 已恢复",
      cleanupRetriedToast: "已为 {name} 重试清理",
      addMachine: "添加机器",
      manyOfflineBanner: "{count} 台机器处于离线状态",
      manyAttentionBanner: "{count} 台机器需要关注",
      offline: "离线",
      cleanupFailed: "清理失败",
      cleanupFailedWithReason: "清理失败：{reason}",
      aboutServerAria: "关于 bb 服务端",
      howMachinesConnectTitle: "多机器连接方式",
      howMachinesConnectBody:
        "你的所有机器都会连接到同一个中央 bb 服务端，会话记录与设置均集中存储于此。建议选择一台能持续保持唤醒与在线的机器来运行服务端。",
      moveServerNotePrefix:
        "若要更换运行服务端的机器，请在下方另一台机器的 ⋯ 菜单中选择",
      moveServerNoteHighlight: "将服务端迁移至此",
      loading: "加载中…",
      empty: "暂无机器。",
      showFewerMachines: "收起沙箱机器",
      showAllMachines: "显示全部机器",
      renameFailed: "无法重命名机器。",
    },
    "zh-TW": {
      oneProject: "{count} 個專案",
      manyProjects: "{count} 個專案",
      openHostAria: "開啟 {name}",
      thisMachineBadge: "目前電腦",
      serverBadge: "伺服器",
      viaRoute: "透過 {route}",
      actionsAria: "{name} 操作",
      permAcceptEdits: "自動接受編輯",
      permAuto: "自動核准",
      permFull: "完整存取權限",
      retryUpdateToast: "已要求為 {name} 重試更新",
      suspendedToast: "{name} 已暫停",
      resumedToast: "{name} 已恢復",
      cleanupRetriedToast: "已為 {name} 重試清理",
      addMachine: "新增電腦",
      manyOfflineBanner: "{count} 台電腦處於離線狀態",
      manyAttentionBanner: "{count} 台電腦需要處理",
      offline: "離線",
      cleanupFailed: "清理失敗",
      cleanupFailedWithReason: "清理失敗：{reason}",
      aboutServerAria: "關於 bb 伺服器",
      howMachinesConnectTitle: "多電腦連線方式",
      howMachinesConnectBody:
        "你的所有電腦都會連線至同一個中央 bb 伺服器，對話紀錄與設定皆集中儲存於此。建議選擇一台能保持喚醒與連線的電腦來執行伺服器。",
      moveServerNotePrefix:
        "若要變更執行伺服器的電腦，請在下方另一台電腦的 ⋯ 選單中選擇",
      moveServerNoteHighlight: "將伺服器轉移至此",
      loading: "載入中…",
      empty: "尚無電腦。",
      showFewerMachines: "顯示較少電腦",
      showAllMachines: "顯示所有電腦",
      renameFailed: "無法重新命名電腦。",
    },
  },
);

interface MachineRowProps {
  host: Host;
  isPrimary: boolean;
  isThisMachine: boolean;
  showServerBadge: boolean;
  platformLabel: string | null;
  projectCount: number;
  now: number;
  onRename: () => void;
  onRemove: () => void;
  onReconnect: () => void;
  onRetryUpdate: () => void;
  onSuspend: () => void;
  onResume: () => void;
  onRetryCleanup: () => void;
  canMoveServerHere: boolean;
  onMoveServerHere: () => void;
  serverMoveEnabled: boolean;
  lifecycleActionPending: boolean;
  retryUpdatePending: boolean;
  machineProvider: SystemMachineProvider | null;
}

export function MachineRowContent({
  host,
  isPrimary,
  isThisMachine,
  showServerBadge,
  platformLabel,
  projectCount,
  now,
  onRename,
  onRemove,
  onReconnect,
  onRetryUpdate,
  onSuspend,
  onResume,
  onRetryCleanup,
  canMoveServerHere,
  onMoveServerHere,
  serverMoveEnabled,
  lifecycleActionPending,
  retryUpdatePending,
  machineProvider,
}: MachineRowProps) {
  const { locale, t } = machinesSettingsI18n.useTranslate();
  const navigate = useNavigate();
  const detailPath = getSettingsTargetPath({ machineId: host.id });
  const permission = PERMISSION_MODE_PRESENTATION[host.maxPermissionMode];
  const permissionLabel =
    host.maxPermissionMode === "accept-edits"
      ? t("permAcceptEdits")
      : host.maxPermissionMode === "auto"
        ? t("permAuto")
        : t("permFull");
  const projectLabel = t(projectCount === 1 ? "oneProject" : "manyProjects", {
    count: projectCount,
  });
  const connectionLabel = machineStatusLabel({ host, now, locale });

  return (
    <SettingsRow>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div
          data-machine-row
          className="group group/machine -mx-2 flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 py-2 transition-colors hover:bg-state-hover focus-within:bg-state-hover"
          onClick={(event) => {
            if (targetsResourceAction(event)) return;
            void navigate(detailPath);
          }}
        >
          <Link
            to={getSettingsTargetPath({ machineId: host.id })}
            aria-label={t("openHostAria", { name: host.name })}
            className="flex min-w-0 flex-1 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <MachineLabel
                  host={host}
                  machineProvider={machineProvider}
                  nameClassName="text-sm font-medium text-foreground"
                />
                {isThisMachine ? (
                  <SettingsBadge>{t("thisMachineBadge")}</SettingsBadge>
                ) : null}
                {showServerBadge ? (
                  <SettingsBadge>{t("serverBadge")}</SettingsBadge>
                ) : null}
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-subtle-foreground/75">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <MachineStatusDot tone={machineStatusTone(host)} />
                  <span className="min-w-0 truncate">{connectionLabel}</span>
                </span>
                {host.status === "connected" && host.route !== null ? (
                  <span className="truncate">
                    {t("viaRoute", { route: host.route.displayName })}
                  </span>
                ) : null}
                {platformLabel === null ? null : (
                  <span className="truncate">{platformLabel}</span>
                )}
                <span className="shrink-0">{projectLabel}</span>
                <span
                  className={cn(
                    "shrink-0",
                    permission.tone === "warning" && "text-warning-text",
                  )}
                >
                  {permissionLabel}
                </span>
              </div>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <ResourceOverflowMenu
              label={t("actionsAria", { name: host.name })}
              items={machineActions({
                host,
                machineProvider,
                isPrimary,
                canMoveServerHere,
                serverMoveEnabled,
                lifecycleActionPending,
                retryUpdatePending,
                locale,
                onRename,
                onReconnect,
                onRetryUpdate,
                onSuspend,
                onResume,
                onRetryCleanup,
                onMoveServerHere,
                onRemove,
              })}
            />
            <ResourceRowDetailChevron />
          </div>
        </div>
      </div>
    </SettingsRow>
  );
}

export function MachinesSettingsSection({
  children,
}: {
  children?: ReactNode;
}) {
  const { t } = machinesSettingsI18n.useTranslate();
  const systemConfig = useSystemConfig();
  const [openedAt] = useState(Date.now);
  const hostsQuery = useHosts({ includeCreating: true });
  const { providers: machineProviders } = useSystemMachineProviders();
  const { localDaemonHostId, platform: localDaemonPlatform } = useHostDaemon();
  const sidebarNavigationQuery = useSidebarNavigation();
  const renameHost = useRenameHost();
  const retryHostUpdate = useRetryHostUpdate();
  const suspendHost = useSuspendHost();
  const resumeHost = useResumeHost();
  const retryHostCleanup = useRetryHostCleanup();
  const serverMoveStatus = useServerMoveStatus();
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [showAllMachines, setShowAllMachines] = useState(false);
  const [renameTarget, setRenameTarget] = useState<Host | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Host | null>(null);
  const [reconnectTargetId, setReconnectTargetId] = useState<string | null>(
    null,
  );
  const [moveServerTarget, setMoveServerTarget] = useState<Host | null>(null);

  const hosts = hostsQuery.data;
  const serverPrimaryHostId = systemConfig.data?.primaryHostId ?? null;
  const serverMoveEnabled = systemConfig.data?.experiments.serverMove ?? false;
  const serverMove = serverMoveStatus.data?.move ?? null;
  const projects = sidebarNavigationQuery.data?.projects;
  const projectCountByHostId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const project of projects ?? []) {
      const hostIds = new Set(project.sources.map((source) => source.hostId));
      for (const hostId of hostIds) {
        counts.set(hostId, (counts.get(hostId) ?? 0) + 1);
      }
    }
    return counts;
  }, [projects]);

  const now = Math.max(openedAt, hostsQuery.dataUpdatedAt);
  const primaryHostPlatform = systemConfig.data?.primaryHostPlatform ?? null;
  const persistentHosts = hosts?.filter((host) => host.type === "persistent");
  const attentionHosts = (hosts ?? []).flatMap((host) => {
    const issue = machineAttentionIssue(host);
    return issue === null ? [] : [{ host, issue }];
  });
  const allAttentionHostsOffline = attentionHosts.every(
    ({ issue }) => issue.offline,
  );
  const [firstAttentionHost] = attentionHosts;
  const singleAttentionHost =
    attentionHosts.length === 1 ? firstAttentionHost : undefined;
  const sandboxHosts = hosts?.filter((host) => host.type === "ephemeral");
  const visibleHosts =
    showAllMachines && sandboxHosts !== undefined
      ? [...(persistentHosts ?? []), ...sandboxHosts]
      : (persistentHosts ?? []);
  const showThisMachineBadge = (persistentHosts?.length ?? 0) > 1;
  const hasMachineRows =
    persistentHosts !== undefined && persistentHosts.length > 0;
  const machineProviderById = useMemo(
    () =>
      new Map(
        (machineProviders ?? []).map((provider) => [provider.id, provider]),
      ),
    [machineProviders],
  );
  const renderMachineRows = (rows: readonly Host[]) => (
    <SettingsRowList>
      {rows.map((host) => (
        <MachineRowContent
          key={host.id}
          host={host}
          isPrimary={host.id === serverPrimaryHostId}
          isThisMachine={showThisMachineBadge && host.id === localDaemonHostId}
          showServerBadge={host.id === serverPrimaryHostId}
          platformLabel={
            host.id === localDaemonHostId && localDaemonPlatform !== null
              ? PLATFORM_LABELS[localDaemonPlatform]
              : host.id === serverPrimaryHostId && primaryHostPlatform !== null
                ? PLATFORM_LABELS[primaryHostPlatform]
                : null
          }
          projectCount={projectCountByHostId.get(host.id) ?? 0}
          now={now}
          onRename={() => {
            renameHost.reset();
            setRenameTarget(host);
          }}
          onRemove={() => {
            setRemoveTarget(host);
          }}
          onReconnect={() => {
            setReconnectTargetId(host.id);
          }}
          onRetryUpdate={() =>
            retryHostUpdate.mutate(host.id, {
              onSuccess: () => {
                appToast.success(t("retryUpdateToast", { name: host.name }));
              },
            })
          }
          retryUpdatePending={
            retryHostUpdate.isPending && retryHostUpdate.variables === host.id
          }
          onSuspend={() =>
            suspendHost.mutate(host.id, {
              onSuccess: () =>
                appToast.success(t("suspendedToast", { name: host.name })),
            })
          }
          onResume={() =>
            resumeHost.mutate(host.id, {
              onSuccess: () =>
                appToast.success(t("resumedToast", { name: host.name })),
            })
          }
          onRetryCleanup={() =>
            retryHostCleanup.mutate(host.id, {
              onSuccess: () =>
                appToast.success(t("cleanupRetriedToast", { name: host.name })),
            })
          }
          canMoveServerHere={
            systemConfig.data !== undefined &&
            canMoveServerHere({
              host,
              primaryHostId: serverPrimaryHostId,
              move: serverMove,
              serverMoveEnabled,
            })
          }
          onMoveServerHere={() => setMoveServerTarget(host)}
          serverMoveEnabled={serverMoveEnabled}
          lifecycleActionPending={
            (suspendHost.isPending && suspendHost.variables === host.id) ||
            (resumeHost.isPending && resumeHost.variables === host.id) ||
            (retryHostCleanup.isPending &&
              retryHostCleanup.variables === host.id)
          }
          machineProvider={
            host.machineProviderId === null
              ? null
              : (machineProviderById.get(host.machineProviderId) ?? null)
          }
        />
      ))}
    </SettingsRowList>
  );

  return (
    <SettingsPage
      section="machines"
      action={
        <Button
          size="sm"
          variant="outline"
          onClick={() => setAddDialogOpen(true)}
        >
          <Icon name="Plus" className="size-3.5" />
          {t("addMachine")}
        </Button>
      }
    >
      <SettingsSection bodyClassName="space-y-3 border-0 bg-transparent p-0">
        {attentionHosts.length > 0 ? (
          <AttentionBanner
            title={
              singleAttentionHost !== undefined
                ? singleAttentionHost.issue.label
                : allAttentionHostsOffline
                  ? t("manyOfflineBanner", { count: attentionHosts.length })
                  : t("manyAttentionBanner", { count: attentionHosts.length })
            }
          >
            {singleAttentionHost !== undefined ? (
              singleAttentionHost.issue.offline ||
              singleAttentionHost.host.lifecycle.message === null ? null : (
                <p className="line-clamp-3 whitespace-pre-wrap text-xs text-muted-foreground">
                  {singleAttentionHost.host.lifecycle.message}
                </p>
              )
            ) : (
              <ul className="space-y-2">
                {attentionHosts.map(({ host, issue }) => (
                  <li key={host.id} className="min-w-0">
                    <p className="font-medium">{host.name}</p>
                    {allAttentionHostsOffline ? null : (
                      <p className="line-clamp-2 whitespace-pre-wrap text-xs text-muted-foreground">
                        {issue.offline
                          ? t("offline")
                          : host.lifecycle.message === null
                            ? t("cleanupFailed")
                            : t("cleanupFailedWithReason", {
                                reason: host.lifecycle.message,
                              })}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </AttentionBanner>
        ) : null}
        <SettingsInfoNote
          ariaLabel={t("aboutServerAria")}
          title={t("howMachinesConnectTitle")}
        >
          <p>{t("howMachinesConnectBody")}</p>
          {serverMoveEnabled ? (
            <p>
              {t("moveServerNotePrefix")}{" "}
              <span className="font-medium text-foreground">
                {t("moveServerNoteHighlight")}
              </span>
              .
            </p>
          ) : null}
        </SettingsInfoNote>
        <div
          className={cn(
            "rounded-lg border border-border bg-card px-4 py-3.5",
            hasMachineRows && "py-2",
          )}
        >
          {hosts === undefined ? (
            <p className="text-sm text-muted-foreground">{t("loading")}</p>
          ) : visibleHosts.length === 0 ? (
            <p className="text-sm text-subtle-foreground">{t("empty")}</p>
          ) : (
            renderMachineRows(visibleHosts)
          )}
          {sandboxHosts !== undefined && sandboxHosts.length > 0 ? (
            <button
              type="button"
              aria-expanded={showAllMachines}
              onClick={() => setShowAllMachines((previous) => !previous)}
              className="-ml-1 inline-flex items-center gap-1.5 self-start rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-state-hover hover:text-foreground"
            >
              <Icon
                name="ChevronDown"
                className={cn(
                  "size-3.5 transition-transform",
                  showAllMachines && "rotate-180",
                )}
                aria-hidden
              />
              <span>
                {showAllMachines
                  ? t("showFewerMachines")
                  : t("showAllMachines")}
              </span>
            </button>
          ) : null}
        </div>
      </SettingsSection>
      {children}

      <AddMachineDialog open={addDialogOpen} onOpenChange={setAddDialogOpen} />

      <MachineRenameDialog
        target={renameTarget}
        pending={renameHost.isPending}
        errorMessage={
          renameHost.isError
            ? getMutationErrorMessage({
                error: renameHost.error,
                fallbackMessage: t("renameFailed"),
              })
            : null
        }
        onOpenChange={(open) => {
          if (!open && !renameHost.isPending) setRenameTarget(null);
        }}
        onRename={(host, name) =>
          renameHost.mutate(
            { hostId: host.id, name },
            { onSuccess: () => setRenameTarget(null) },
          )
        }
      />

      <MachineReconnectDialog
        target={hosts?.find((host) => host.id === reconnectTargetId) ?? null}
        onOpenChange={(open) => {
          if (!open) setReconnectTargetId(null);
        }}
      />

      <MachineRemoveDialog
        target={removeTarget}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      />

      <MoveServerDialog
        target={moveServerTarget}
        onOpenChange={(open) => {
          if (!open) setMoveServerTarget(null);
        }}
      />
    </SettingsPage>
  );
}
