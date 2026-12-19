import type { ServerAccessStatus } from "@bb/server-contract";
import { MANUAL_SERVER_ACCESS_PROVIDER_ID, type AppSettings } from "@bb/domain";
import { isLocalOnlyUrl } from "@/lib/loopback-hostname";
import { Fragment, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, buttonVariants } from "@bb/shared-ui/button";
import { ActivityMotion } from "@bb/shared-ui/activity-motion";
import { Icon } from "@bb/shared-ui/icon";
import { Input } from "@bb/shared-ui/input";
import { COARSE_POINTER_INPUT_HEIGHT_CLASS } from "@bb/shared-ui/coarse-pointer-sizing";
import { useSystemConfig } from "@/hooks/queries/system-queries";
import { useUpdateGeneralSettings } from "@/hooks/mutations/settings-mutations";
import { getMutationErrorMessage } from "@/lib/mutation-errors";
import {
  SettingsRow,
  SettingsRowList,
  SettingsSection,
} from "@bb/shared-ui/settings-section";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@bb/shared-ui/dropdown-menu";
import { isNonImeKey } from "@bb/shared-ui/lib/ime-keyboard";
import { getSettingsTargetPath } from "@/components/settings/settings-sections";
import { cn } from "@bb/shared-ui/lib/utils";
import { CopyButton } from "@/components/ui/copy-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@bb/shared-ui/tooltip";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { reorderStoredOrder } from "@/lib/stored-order";
import {
  SortableSettingsRowList,
  useSortableSettingsRow,
} from "./sortable-settings-rows";

const machineAccessI18n = createAppI18n(
  "components-settings-machine-access-settings",
  {
    en: {
      localNetworkWarning:
        "Devices on this network sign in, but the traffic isn't encrypted. Only add it on a network you trust.",
      invalidUrl: "Enter a valid HTTP or HTTPS URL without credentials",
      localhostRejected:
        "Other machines cannot reach localhost. Use a domain or shared-network address.",
      saveFailed: "Couldn't save the address.",
      sectionTitle: "How devices reach this server",
      sectionDesc:
        "Other machines and your phone connect to bb over these routes.",
      emptyRoutes:
        "Only this computer can reach bb right now. Add a route so other machines and your phone can connect.",
      newManualAria: "New manual address",
      manual: "Manual",
      cancel: "Cancel",
      addRoute: "Add a route",
      routesToAddAria: "Routes to add",
      loadingConnection: "Loading connection settings…",
      reorderHint: "Devices try these from the top. Drag to reorder.",
      routesAria: "Routes",
      fix: "Fix",
      providerSettingsAria: "{name} settings",
      editAddress: "Edit address",
      removeProviderAria: "Remove {name}",
      copyUrlAria: "Copy {url}",
      addressCopied: "Address copied",
      addProviderAria: "Add {name}",
      add: "Add",
      addAddress: "Add address",
      setUp: "Set up",
      alreadyListening:
        "This server already listens on every network, so devices here can reach it now.",
      connectPhoneTitle: "Connect your phone",
      connectPhoneDesc:
        "Your phone reaches bb over the same routes as your machines.",
      changeRoutes: "Change routes",
      noRouteReadyPrefix: "No route is ready yet. Set one up in",
      settingsMachinesLink: "Settings → Machines",
      readyRoutesAria: "Ready routes",
      serverAddressAria: "Server address",
      saving: "Saving…",
      save: "Save",
      manualReachableHint:
        "Your devices must be able to reach this address; localhost won’t work.",
    },
    "zh-CN": {
      localNetworkWarning:
        "此网络上的设备需要登录，但局域网传输未加密。请仅在受信任的网络中启用。",
      invalidUrl: "请输入不包含凭据的合法 HTTP 或 HTTPS 地址",
      localhostRejected:
        "其他机器无法访问 localhost，请使用域名或共享局域网地址。",
      saveFailed: "无法保存服务端地址。",
      sectionTitle: "其他设备连接此服务端的路由",
      sectionDesc: "其他电脑和你的手机会通过以下路由连接到 bb。",
      emptyRoutes:
        "当前只有本机可以访问 bb。添加一条路由以便其他电脑与手机连接。",
      newManualAria: "新建手动地址",
      manual: "手动指定地址",
      cancel: "取消",
      addRoute: "添加路由",
      routesToAddAria: "可添加的路由",
      loadingConnection: "正在加载连接设置…",
      reorderHint: "设备会从上到下依次尝试连接，拖拽可调整优先级。",
      routesAria: "路由列表",
      fix: "修复",
      providerSettingsAria: "{name} 设置",
      editAddress: "编辑地址",
      removeProviderAria: "移除 {name}",
      copyUrlAria: "复制 {url}",
      addressCopied: "已复制地址",
      addProviderAria: "添加 {name}",
      add: "添加",
      addAddress: "添加地址",
      setUp: "去配置",
      alreadyListening: "当前服务端已在所有网卡监听，局域网设备可直接访问。",
      connectPhoneTitle: "连接你的手机",
      connectPhoneDesc: "手机与电脑使用相同的连接路由访问 bb。",
      changeRoutes: "修改路由",
      noRouteReadyPrefix: "当前暂无可用路由，请前往",
      settingsMachinesLink: "设置 → 机器",
      readyRoutesAria: "就绪路由",
      serverAddressAria: "服务端地址",
      saving: "正在保存…",
      save: "保存",
      manualReachableHint:
        "请填写其他设备可访问的地址（localhost 无法跨设备访问）。",
    },
    "zh-TW": {
      localNetworkWarning:
        "此網路上的裝置需要登入，但區域網路傳輸未加密。請僅在受信任的網路中新增。",
      invalidUrl: "請輸入不包含憑證的有效 HTTP 或 HTTPS 位址",
      localhostRejected:
        "其他電腦無法連線至 localhost，請使用網域名稱或共用網路位址。",
      saveFailed: "無法儲存伺服器位址。",
      sectionTitle: "其他裝置連線至此伺服器的路由",
      sectionDesc: "其他電腦與你的手機會透過以下路由連線至 bb。",
      emptyRoutes:
        "目前只有此電腦可以連線至 bb。新增一條路由以便其他電腦與手機連線。",
      newManualAria: "新增手動位址",
      manual: "手動指定位址",
      cancel: "取消",
      addRoute: "新增路由",
      routesToAddAria: "可新增的路由",
      loadingConnection: "正在載入連線設定…",
      reorderHint: "裝置會由上而下依序嘗試連線，拖曳可調整優先順序。",
      routesAria: "路由清單",
      fix: "修復",
      providerSettingsAria: "{name} 設定",
      editAddress: "編輯位址",
      removeProviderAria: "移除 {name}",
      copyUrlAria: "複製 {url}",
      addressCopied: "已複製位址",
      addProviderAria: "新增 {name}",
      add: "新增",
      addAddress: "新增位址",
      setUp: "前往設定",
      alreadyListening:
        "此伺服器已在所有網路介面監聽，同網路裝置現在即可連線。",
      connectPhoneTitle: "連接你的手機",
      connectPhoneDesc: "你的手機會透過與電腦相同的路由連線至 bb。",
      changeRoutes: "變更路由",
      noRouteReadyPrefix: "目前尚無就緒路由，請前往",
      settingsMachinesLink: "設定 → 電腦",
      readyRoutesAria: "就緒路由",
      serverAddressAria: "伺服器位址",
      saving: "正在儲存…",
      save: "儲存",
      manualReachableHint:
        "請填寫其他裝置可連線的位址（localhost 無法跨裝置存取）。",
    },
  },
);

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

type ServerAccessProvider = ServerAccessStatus["providers"][number];

export interface MachineAccessRoute {
  provider: ServerAccessProvider;
}

export interface MachineAccessState {
  access: ServerAccessStatus | undefined;
  routes: MachineAccessRoute[];
  disabled: boolean;
  draft: string | null;
  error: string | null;
  saving: boolean;
  value: string;
  editDraft: (next: string) => void;
  commitUrl: () => Promise<boolean>;
  setLocalNetworkEnabled: (enabled: boolean) => void;
  removeManualAddress: () => void;
  reorderRoute: (activeId: string, overId: string) => void;
}

function machineAccessRoutes(
  access: ServerAccessStatus | undefined,
  settings: Pick<AppSettings, "serverAccessOrder"> | undefined,
): MachineAccessRoute[] {
  const routes = (access?.providers ?? []).map((provider) => ({ provider }));
  if (settings === undefined) return routes;
  const order = settings.serverAccessOrder;
  const rank = (id: string) => {
    const index = order.indexOf(id);
    return index === -1 ? order.length : index;
  };
  return routes.sort(
    (left, right) => rank(left.provider.id) - rank(right.provider.id),
  );
}

function useMachineAccess(): MachineAccessState {
  const { t } = machineAccessI18n.useTranslate();
  const config = useSystemConfig();
  const update = useUpdateGeneralSettings();
  const settings = config.data?.generalSettings;
  const access = config.data?.serverAccess;
  const value = settings?.machineServerUrl ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null);
  const routes = machineAccessRoutes(
    access,
    pendingOrder === null ? settings : { serverAccessOrder: pendingOrder },
  );
  return {
    access,
    routes,
    disabled: !settings,
    draft,
    error,
    saving: update.isPending,
    value,
    editDraft: (next: string) => {
      setDraft(next);
      setError(null);
    },
    setLocalNetworkEnabled: (enabled) => {
      if (!settings) return;
      update.mutate({ localNetworkEnabled: enabled });
    },
    removeManualAddress: () => {
      if (!settings) return;
      setDraft(null);
      setError(null);
      update.mutate({ machineServerUrl: null });
    },
    reorderRoute: (activeId, overId) => {
      if (!settings) return;
      const next = reorderStoredOrder({
        order: routes.map((route) => route.provider.id),
        visibleIds: routes.filter(isRouteOn).map((route) => route.provider.id),
        activeId,
        overId,
      });
      if (next === null) return;
      setPendingOrder(next);
      update.mutate(
        { serverAccessOrder: next },
        { onSettled: () => setPendingOrder(null) },
      );
    },
    commitUrl: async () => {
      if (!settings || draft === null) return false;
      const url = draft.trim();
      if (url) {
        const parsed = parseUrl(url);
        if (
          parsed === null ||
          !["http:", "https:"].includes(parsed.protocol) ||
          parsed.username ||
          parsed.password
        ) {
          setError(t("invalidUrl"));
          return false;
        }
        if (isLocalOnlyUrl(url)) {
          setError(t("localhostRejected"));
          return false;
        }
      }
      const machineServerUrl = url || null;
      try {
        await update.mutateAsync({ machineServerUrl });
      } catch (saveError) {
        setError(
          getMutationErrorMessage({
            error: saveError,
            fallbackMessage: t("saveFailed"),
          }),
        );
        return false;
      }
      setDraft(null);
      setError(null);
      return true;
    },
  };
}

export function MachineAccessSettings() {
  const machineAccess = useMachineAccess();
  return <MachineAccessSettingsContent machineAccess={machineAccess} />;
}

export function MachineAccessSettingsContent({
  machineAccess,
}: {
  machineAccess: MachineAccessState;
}) {
  const { t } = machineAccessI18n.useTranslate();
  const manualRoute = machineAccess.routes.find(
    (route) => route.provider.id === MANUAL_SERVER_ACCESS_PROVIDER_ID,
  );
  const manualOn = manualRoute !== undefined && isRouteOn(manualRoute);
  const [addingManual, setAddingManual] = useState(
    hasManualEdit(machineAccess),
  );
  const addable = machineAccess.routes.filter((route) => !isRouteOn(route));
  return (
    <SettingsSection
      anchor="How devices reach this server"
      title={t("sectionTitle")}
      description={t("sectionDesc")}
      action={
        machineAccess.access !== undefined && addable.length > 0 ? (
          <AddRouteMenu
            machineAccess={machineAccess}
            routes={addable}
            onAddManual={() => setAddingManual(true)}
          />
        ) : undefined
      }
    >
      {machineAccess.access === undefined ? (
        <MachineAccessLoading />
      ) : (
        <div className="space-y-3">
          <RoutesOn
            machineAccess={machineAccess}
            emptyMessage={t("emptyRoutes")}
          />
          {addingManual && !manualOn && (
            <div
              className="space-y-1 border-t border-border pt-3"
              aria-label={t("newManualAria")}
              role="group"
            >
              <div className="flex min-h-8 items-center justify-between gap-2">
                <p className="text-sm text-foreground">{t("manual")}</p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setAddingManual(false)}
                >
                  {t("cancel")}
                </Button>
              </div>
              <ManualAddressInput
                machineAccess={machineAccess}
                onSaved={() => setAddingManual(false)}
              />
            </div>
          )}
        </div>
      )}
    </SettingsSection>
  );
}

function AddRouteMenu({
  machineAccess,
  routes,
  onAddManual,
}: {
  machineAccess: MachineAccessState;
  routes: MachineAccessRoute[];
  onAddManual: () => void;
}) {
  const { t } = machineAccessI18n.useTranslate();
  const navigate = useNavigate();
  const add = ({ provider }: MachineAccessRoute) => {
    if (provider.routeKind === "local-network")
      machineAccess.setLocalNetworkEnabled(true);
    else if (provider.id === MANUAL_SERVER_ACCESS_PROVIDER_ID) onAddManual();
    else if (provider.pluginId !== null)
      void navigate(getSettingsTargetPath({ pluginId: provider.pluginId }));
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={machineAccess.disabled}>
          <Icon name="Plus" className="size-3.5" />
          {t("addRoute")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {routes.map((route) => {
          const localNetwork = route.provider.routeKind === "local-network";
          return (
            <DropdownMenuItem
              key={route.provider.id}
              className="flex-col items-start gap-0.5"
              onSelect={() => add(route)}
            >
              <span className="text-sm text-foreground">
                {route.provider.displayName}
              </span>
              <span
                className={cn(
                  "text-xs",
                  localNetwork ? "text-warning-text" : "text-subtle-foreground",
                )}
              >
                {localNetwork
                  ? t("localNetworkWarning")
                  : route.provider.description}
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MachineAccessControls({
  onNavigate,
}: {
  onNavigate?: () => void;
}) {
  const machineAccess = useMachineAccess();
  return (
    <MachineAccessControlsContent
      machineAccess={machineAccess}
      onNavigate={onNavigate}
    />
  );
}

export function MachineAccessControlsContent({
  machineAccess,
  onNavigate,
}: {
  machineAccess: MachineAccessState;
  onNavigate?: () => void;
}) {
  if (machineAccess.access === undefined) return <MachineAccessLoading />;
  const onRoutes = machineAccess.routes.filter(isRouteOn);
  const addable = machineAccess.routes.filter((route) => !isRouteOn(route));
  return (
    <div className="space-y-3">
      {onRoutes.length > 0 && (
        <RoutesOn
          machineAccess={machineAccess}
          emptyMessage={null}
          onNavigate={onNavigate}
        />
      )}
      {addable.length > 0 && (
        <div
          className={cn(onRoutes.length > 0 && "border-t border-border pt-3")}
        >
          <div role="list" aria-label="Routes to add">
            <SettingsRowList>
              {addable.map((route) => (
                <AddRouteRow
                  key={route.provider.id}
                  machineAccess={machineAccess}
                  route={route}
                  onNavigate={onNavigate}
                />
              ))}
            </SettingsRowList>
          </div>
        </div>
      )}
    </div>
  );
}

function MachineAccessLoading() {
  const { t } = machineAccessI18n.useTranslate();
  return (
    <p
      role="status"
      className="flex h-8 items-center gap-2 text-xs text-subtle-foreground"
    >
      <ActivityMotion motion="spin" icon="Spinner" iconClassName="size-3.5" />
      {t("loadingConnection")}
    </p>
  );
}

function isRouteOn(route: MachineAccessRoute): boolean {
  return route.provider.availability.status !== "setup-required";
}

function hasManualEdit(machineAccess: MachineAccessState): boolean {
  return machineAccess.draft !== null || machineAccess.error !== null;
}

function RoutesOn({
  machineAccess,
  emptyMessage,
  onNavigate,
}: {
  machineAccess: MachineAccessState;
  emptyMessage: string | null;
  onNavigate?: (() => void) | undefined;
}) {
  const { t } = machineAccessI18n.useTranslate();
  const onRoutes = machineAccess.routes.filter(isRouteOn);
  const sortable = onRoutes.length > 1;
  if (onRoutes.length === 0)
    return emptyMessage === null ? null : (
      <p className="text-sm text-subtle-foreground">{emptyMessage}</p>
    );
  return (
    <div className="space-y-2">
      {sortable && (
        <p className="text-xs text-subtle-foreground">{t("reorderHint")}</p>
      )}
      <div role="list" aria-label={t("routesAria")}>
        <SortableSettingsRowList
          ids={onRoutes.map((route) => route.provider.id)}
          disabled={machineAccess.disabled || !sortable}
          onReorder={machineAccess.reorderRoute}
        >
          {onRoutes.map((route) => (
            <RouteRow
              key={route.provider.id}
              machineAccess={machineAccess}
              route={route}
              sortable={sortable}
              onNavigate={onNavigate}
            />
          ))}
        </SortableSettingsRowList>
      </div>
    </div>
  );
}

function RouteRow({
  machineAccess,
  route,
  sortable,
  onNavigate,
}: {
  machineAccess: MachineAccessState;
  route: MachineAccessRoute;
  sortable: boolean;
  onNavigate?: (() => void) | undefined;
}) {
  const { t } = machineAccessI18n.useTranslate();
  const { provider } = route;
  const { availability } = provider;
  const { disabled } = machineAccess;
  const manual = provider.id === MANUAL_SERVER_ACCESS_PROVIDER_ID;
  const localNetwork = provider.routeKind === "local-network";
  const broken = availability.status === "unavailable";
  const [editing, setEditing] = useState(
    manual && hasManualEdit(machineAccess),
  );
  const { setNodeRef, style, isDragging, handle } = useSortableSettingsRow({
    id: provider.id,
    disabled: disabled || !sortable,
    label: provider.displayName,
  });
  return (
    <SettingsRow
      ref={setNodeRef}
      style={style}
      role="listitem"
      aria-label={provider.displayName}
      className={cn(
        "items-start",
        isDragging && "relative z-10 rounded-md bg-card shadow-lift",
      )}
    >
      {sortable && handle}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-h-8 min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-foreground">{provider.displayName}</p>
            {availability.status !== "unavailable" &&
            provider.urls.length > 0 ? (
              <RouteAddresses urls={provider.urls} />
            ) : (
              <p
                className={cn(
                  "truncate text-xs",
                  broken ? "text-destructive-text" : "text-subtle-foreground",
                )}
              >
                {availability.status === "unavailable"
                  ? availability.message
                  : provider.description}
              </p>
            )}
          </div>
          {provider.pluginId !== null &&
            (broken ? (
              <Link
                className={buttonVariants({ variant: "outline", size: "sm" })}
                onClick={onNavigate}
                to={getSettingsTargetPath({ pluginId: provider.pluginId })}
              >
                {t("fix")}
              </Link>
            ) : (
              <RouteIconAction
                label={t("providerSettingsAria", {
                  name: provider.displayName,
                })}
              >
                <Link
                  className={buttonVariants({ variant: "ghost", size: "icon" })}
                  aria-label={t("providerSettingsAria", {
                    name: provider.displayName,
                  })}
                  onClick={onNavigate}
                  to={getSettingsTargetPath({ pluginId: provider.pluginId })}
                >
                  <Icon name="Settings" className="size-4" />
                </Link>
              </RouteIconAction>
            ))}
          {manual && (
            <RouteIconAction label={t("editAddress")}>
              <Button
                variant="ghost"
                size="icon"
                disabled={disabled}
                aria-label={t("editAddress")}
                aria-expanded={editing}
                onClick={() => setEditing((open) => !open)}
              >
                <Icon name="Edit" className="size-4" />
              </Button>
            </RouteIconAction>
          )}
          {(manual || localNetwork) && (
            <RouteIconAction
              label={t("removeProviderAria", { name: provider.displayName })}
            >
              <Button
                variant="ghost"
                size="icon"
                disabled={disabled}
                aria-label={t("removeProviderAria", {
                  name: provider.displayName,
                })}
                onClick={() =>
                  manual
                    ? machineAccess.removeManualAddress()
                    : machineAccess.setLocalNetworkEnabled(false)
                }
              >
                <Icon name="Trash2" className="size-4" />
              </Button>
            </RouteIconAction>
          )}
        </div>
        {localNetwork && !broken && (
          <p className="text-xs text-warning-text">
            {t("localNetworkWarning")}
          </p>
        )}
        {manual && editing && (
          <div className="pb-1">
            <ManualAddressInput
              machineAccess={machineAccess}
              onSaved={() => setEditing(false)}
            />
          </div>
        )}
      </div>
    </SettingsRow>
  );
}

function RouteAddresses({ urls }: { urls: readonly string[] }) {
  const { t } = machineAccessI18n.useTranslate();
  return (
    <div className="flex min-w-0 flex-wrap gap-x-3 text-xs text-subtle-foreground">
      {urls.map((url) => (
        <span key={url} className="flex min-w-0 items-center gap-1">
          <span className="truncate">{url}</span>
          <CopyButton
            text={url}
            label={t("copyUrlAria", { url })}
            successMessage={t("addressCopied")}
            className="shrink-0"
          />
        </span>
      ))}
    </div>
  );
}

function RouteIconAction({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function AddRouteRow({
  machineAccess,
  route,
  onNavigate,
}: {
  machineAccess: MachineAccessState;
  route: MachineAccessRoute;
  onNavigate?: (() => void) | undefined;
}) {
  const { t } = machineAccessI18n.useTranslate();
  const { provider } = route;
  const { disabled } = machineAccess;
  const manual = provider.id === MANUAL_SERVER_ACCESS_PROVIDER_ID;
  const localNetwork = provider.routeKind === "local-network";
  const [editing, setEditing] = useState(
    manual && hasManualEdit(machineAccess),
  );
  const alreadyListening =
    localNetwork && machineAccess.access?.localNetwork.bindHost === "0.0.0.0";
  const action = localNetwork ? (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      aria-label={t("addProviderAria", { name: provider.displayName })}
      onClick={() => machineAccess.setLocalNetworkEnabled(true)}
    >
      {t("add")}
    </Button>
  ) : manual ? (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      aria-expanded={editing}
      onClick={() => setEditing((open) => !open)}
    >
      {t("addAddress")}
    </Button>
  ) : provider.pluginId !== null ? (
    <Link
      className={buttonVariants({ variant: "outline", size: "sm" })}
      onClick={onNavigate}
      to={getSettingsTargetPath({ pluginId: provider.pluginId })}
    >
      {t("setUp")}
    </Link>
  ) : null;
  return (
    <SettingsRow
      role="listitem"
      aria-label={provider.displayName}
      className="items-start"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-h-8 min-w-0 items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-foreground">{provider.displayName}</p>
            <p
              className={cn(
                "text-xs",
                localNetwork ? "text-warning-text" : "text-subtle-foreground",
              )}
            >
              {localNetwork ? t("localNetworkWarning") : provider.description}
            </p>
            {alreadyListening && (
              <p className="text-xs text-subtle-foreground">
                {t("alreadyListening")}
              </p>
            )}
          </div>
          {action}
        </div>
        {manual && editing && (
          <div className="pb-1">
            <ManualAddressInput machineAccess={machineAccess} />
          </div>
        )}
      </div>
    </SettingsRow>
  );
}

export function MobileServerAccess({
  renderPluginSettings,
}: {
  renderPluginSettings: (pluginId: string) => ReactNode;
}) {
  const machineAccess = useMachineAccess();
  return (
    <MobileServerAccessContent
      machineAccess={machineAccess}
      renderPluginSettings={renderPluginSettings}
    />
  );
}

export function MobileServerAccessContent({
  machineAccess,
  renderPluginSettings,
}: {
  machineAccess: MachineAccessState;
  renderPluginSettings: (pluginId: string) => ReactNode;
}) {
  const { t } = machineAccessI18n.useTranslate();
  const title = t("connectPhoneTitle");
  const readyRoutes = machineAccess.routes.filter(
    (route) => route.provider.availability.status === "available",
  );
  return (
    <section aria-label={title} className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-1 text-xs text-subtle-foreground">
          {t("connectPhoneDesc")}{" "}
          <Link
            className="underline underline-offset-2 hover:text-foreground"
            to={getSettingsTargetPath({ section: "machines" })}
          >
            {t("changeRoutes")}
          </Link>
        </p>
      </div>
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="px-4 py-3">
          {machineAccess.access === undefined ? (
            <MachineAccessLoading />
          ) : readyRoutes.length === 0 ? (
            <p className="text-sm text-subtle-foreground">
              {t("noRouteReadyPrefix")}{" "}
              <Link
                className="underline underline-offset-2 hover:text-foreground"
                to={getSettingsTargetPath({ section: "machines" })}
              >
                {t("settingsMachinesLink")}
              </Link>
              .
            </p>
          ) : (
            <ul
              aria-label={t("readyRoutesAria")}
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2"
            >
              {readyRoutes.map(({ provider }) => (
                <li
                  key={provider.id}
                  aria-label={provider.displayName}
                  className="col-span-2 grid grid-cols-subgrid items-baseline text-sm"
                >
                  <span className="shrink-0 text-foreground">
                    {provider.displayName}
                  </span>
                  {provider.urls.length > 0 ? (
                    <RouteAddresses urls={provider.urls} />
                  ) : (
                    <span className="min-w-0 break-words text-xs text-subtle-foreground [overflow-wrap:anywhere]">
                      {provider.description}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {machineAccess.routes.map(({ provider }) =>
            provider.pluginId === null ? null : (
              <Fragment key={provider.id}>
                {renderPluginSettings(provider.pluginId)}
              </Fragment>
            ),
          )}
        </div>
      </div>
    </section>
  );
}

function ManualAddressInput({
  machineAccess,
  onSaved,
}: {
  machineAccess: MachineAccessState;
  onSaved?: () => void;
}) {
  const { t } = machineAccessI18n.useTranslate();
  const { access, disabled, draft, error, saving, value } = machineAccess;
  const commit = async () => {
    if (await machineAccess.commitUrl()) onSaved?.();
  };
  return (
    <div className="space-y-1.5 pt-1">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-0 flex-1 basis-48"
          aria-label={t("serverAddressAria")}
          aria-invalid={error !== null}
          value={draft ?? value}
          placeholder={access?.effectiveUrl ?? "https://bb.example.com"}
          disabled={disabled}
          onChange={(event) => machineAccess.editDraft(event.target.value)}
          onKeyDown={(event) => {
            if (isNonImeKey(event, "Enter")) void commit();
          }}
        />
        <Button
          variant="outline"
          className={COARSE_POINTER_INPUT_HEIGHT_CLASS}
          disabled={disabled || draft === null || draft.trim() === value}
          onClick={() => void commit()}
        >
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
      {error !== null ? (
        <p role="alert" className="text-xs text-destructive-text">
          {error}
        </p>
      ) : (
        <p className="text-xs text-subtle-foreground">
          {t("manualReachableHint")}
        </p>
      )}
    </div>
  );
}
