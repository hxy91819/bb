import { useState } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import {
  defaultAppSettings,
  IDLE_PROVIDER_SESSION_TIMEOUT_MINUTES,
  type AppSettings,
  type CompletedTurnDisplay,
  type ProviderInfo,
} from "@bb/domain";
import { Button } from "@bb/shared-ui/button";
import { COARSE_POINTER_ICON_SIZE_CLASS } from "@bb/shared-ui/coarse-pointer-sizing";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@bb/shared-ui/dropdown-menu";
import { Icon } from "@bb/shared-ui/icon";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { cn } from "@bb/shared-ui/lib/utils";
import { Switch } from "@bb/shared-ui/switch";
import {
  SettingsBadge,
  SettingsRow,
  SettingsRowList,
  SettingsSection,
  SettingsWithControl,
} from "@bb/shared-ui/settings-section";
import { ProviderIcon } from "@/components/plugin/ProviderIcon";
import { useSetProviderEnabled } from "@/hooks/mutations/provider-mutations";
import { useSystemProviders } from "@/hooks/queries/system-queries";
import { useSystemProviderCatalog } from "@/hooks/queries/system-settings-queries";
import {
  SETTINGS_DROPDOWN_CONTENT_CLASS,
  SETTINGS_DROPDOWN_TRIGGER_CLASS,
} from "./settings-dropdown";
import {
  SortableSettingsRowList,
  useSortableSettingsRow,
} from "./sortable-settings-rows";

const providersSettingsI18n = createAppI18n(
  "components-settings-providers-settings-section",
  {
    en: {
      asap: "ASAP",
      minutesCount: "{count} minutes",
      defaultSuffix: " (default)",
      actionsForAria: "Actions for {name}",
      defaultBadge: "Default",
      unavailableBadge: "Unavailable",
      disabledBadge: "Disabled",
      disable: "Disable",
      enable: "Enable",
      collapseFinishedTurnsAria: "Collapse finished {name} turns",
      loadingProviders: "Loading providers…",
      noProviders:
        "No providers available. Install a provider plugin in Settings → Plugins.",
      configurationTitle: "Configuration",
      fastTierLabel: "Allow faster service tiers",
      fastTierDesc:
        "Turn this off to use the default service tier for all new turns, including those from queued messages and automations.",
      releaseIdleLabel: "Release idle agent sessions",
      releaseIdleDesc:
        "Stop agents that have been idle this long to free memory. Threads keep their history and pick up on your next message. Checked every 5 minutes.",
      collapseTurnsHeading: "Collapse finished turns",
      collapseTurnsDesc:
        "When a turn finishes, fold its work into one Worked for row and keep the final answer visible. Turn off collapsing to keep every step of a finished turn visible.",
    },
    "zh-CN": {
      asap: "尽快释放",
      minutesCount: "{count} 分钟",
      defaultSuffix: "（默认）",
      actionsForAria: "{name} 操作",
      defaultBadge: "默认",
      unavailableBadge: "不可用",
      disabledBadge: "已停用",
      disable: "停用",
      enable: "启用",
      collapseFinishedTurnsAria: "折叠已完成的 {name} 轮次",
      loadingProviders: "正在加载服务商…",
      noProviders: "暂无可用服务商。请在“设置 → 插件”中安装服务商插件。",
      configurationTitle: "运行配置",
      fastTierLabel: "允许使用更快的推理服务层级",
      fastTierDesc:
        "关闭后，所有新轮次（包括排队消息和自动化任务）均使用默认服务层级。",
      releaseIdleLabel: "释放空闲智能体会话",
      releaseIdleDesc:
        "停止空闲达到该时长的智能体进程以释放内存。会话历史仍会完整保留，并在你发送下一条消息时无缝恢复（每 5 分钟检查一次）。",
      collapseTurnsHeading: "自动折叠已完成轮次",
      collapseTurnsDesc:
        "轮次结束后，将其工具执行过程折叠为一行耗时摘要，仅展开显示最终回复；关闭后则完整展开每一步操作。",
    },
    "zh-TW": {
      asap: "盡快釋放",
      minutesCount: "{count} 分鐘",
      defaultSuffix: "（預設）",
      actionsForAria: "{name} 操作",
      defaultBadge: "預設",
      unavailableBadge: "無法使用",
      disabledBadge: "已停用",
      disable: "停用",
      enable: "啟用",
      collapseFinishedTurnsAria: "摺疊已完成的 {name} 輪次",
      loadingProviders: "正在載入服務商…",
      noProviders: "尚無可用服務商。請在「設定 → 外掛」中安裝服務商外掛。",
      configurationTitle: "執行設定",
      fastTierLabel: "允許使用更快的推論服務層級",
      fastTierDesc:
        "關閉後，所有新輪次（包含排隊訊息與自動化任務）皆使用預設服務層級。",
      releaseIdleLabel: "釋放閒置代理工作階段",
      releaseIdleDesc:
        "停止閒置達此時長的代理程序以釋放記憶體。對話歷史仍會完整保留，並在你傳送下一則訊息時接續執行（每 5 分鐘檢查一次）。",
      collapseTurnsHeading: "自動摺疊已完成輪次",
      collapseTurnsDesc:
        "輪次結束後，將其工具執行過程摺疊為一行耗時摘要，僅展開顯示最終回覆；關閉後則完整展開每一步操作。",
    },
  },
);

interface ProvidersSettingsSectionProps {
  disabled: boolean;
  generalSettings: AppSettings;
  onGeneralSettingsChange: (
    patch: Partial<AppSettings>,
  ) => Promise<unknown> | void;
}

function applyProviderOrder(
  providers: readonly ProviderInfo[],
  ids: readonly string[] | null,
): readonly ProviderInfo[] {
  if (
    ids === null ||
    providers.length !== ids.length ||
    providers.some((provider) => !ids.includes(provider.id))
  ) {
    return providers;
  }
  const providersById = new Map(
    providers.map((provider) => [provider.id, provider]),
  );
  return ids.flatMap((id) => {
    const provider = providersById.get(id);
    return provider === undefined ? [] : [provider];
  });
}

export function reorderProviderIds(
  ids: readonly string[],
  activeId: string,
  overId: string,
): string[] | null {
  const activeIndex = ids.indexOf(activeId);
  const overIndex = ids.indexOf(overId);
  if (activeIndex === -1 || overIndex === -1 || activeIndex === overIndex) {
    return null;
  }
  return arrayMove([...ids], activeIndex, overIndex);
}

function withProviderCompletedTurnDisplay(
  settings: AppSettings,
  provider: ProviderInfo,
  display: CompletedTurnDisplay,
): Pick<AppSettings, "providerCompletedTurnDisplay"> {
  const overrides = Object.fromEntries(
    Object.entries(settings.providerCompletedTurnDisplay).filter(
      ([providerId]) => providerId !== provider.id,
    ),
  );
  return {
    providerCompletedTurnDisplay:
      display === provider.completedTurnDisplay
        ? overrides
        : { ...overrides, [provider.id]: display },
  };
}

function ProviderRowIcon({
  provider,
}: {
  provider: Pick<ProviderInfo, "id" | "logoUrl"> &
    Partial<Pick<ProviderInfo, "icon" | "strings">>;
}) {
  return (
    <span className="flex size-5 shrink-0 items-center justify-center">
      <ProviderIcon
        providerKind="agent"
        provider={provider}
        className={COARSE_POINTER_ICON_SIZE_CLASS}
      />
    </span>
  );
}

function ProviderActionsMenu({
  provider,
  enabled,
  isDefault,
  disabled,
  onToggle,
  onMakeDefault,
}: {
  provider: Pick<ProviderInfo, "displayName">;
  enabled: boolean;
  isDefault: boolean;
  disabled: boolean;
  onToggle: () => void;
  onMakeDefault: (() => void) | null;
}) {
  const { t } = providersSettingsI18n.useTranslate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 text-muted-foreground data-[state=open]:bg-state-active data-[state=open]:text-foreground"
          aria-label={t("actionsForAria", { name: provider.displayName })}
        >
          <Icon name="MoreHorizontal" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" mobileTitle={provider.displayName}>
        {enabled ? (
          <DropdownMenuCheckboxItem
            checked={isDefault}
            disabled={disabled || onMakeDefault === null}
            onCheckedChange={(checked) => {
              if (checked) onMakeDefault?.();
            }}
          >
            {t("defaultBadge")}
          </DropdownMenuCheckboxItem>
        ) : null}
        <DropdownMenuItem
          disabled={disabled}
          onSelect={onToggle}
          variant={enabled ? "destructive" : "default"}
        >
          {enabled ? t("disable") : t("enable")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface SortableProviderRowProps {
  disabled: boolean;
  generalSettings: AppSettings;
  index: number;
  onGeneralSettingsChange: ProvidersSettingsSectionProps["onGeneralSettingsChange"];
  provider: ProviderInfo;
  onDisable: () => void;
}

function SortableProviderRow({
  disabled,
  generalSettings,
  index,
  onGeneralSettingsChange,
  provider,
  onDisable,
}: SortableProviderRowProps) {
  const { t } = providersSettingsI18n.useTranslate();
  const { setNodeRef, style, isDragging, handle } = useSortableSettingsRow({
    id: provider.id,
    disabled,
    label: provider.displayName,
  });
  const isDefault =
    generalSettings.defaultProviderId === provider.id ||
    (generalSettings.defaultProviderId === null && index === 0);
  const isHidden = generalSettings.hiddenProviders.includes(provider.id);
  const toggleHidden = (): void => {
    const hiddenProviders = isHidden
      ? generalSettings.hiddenProviders.filter((id) => id !== provider.id)
      : [...generalSettings.hiddenProviders, provider.id];
    void onGeneralSettingsChange({
      ...generalSettings,
      hiddenProviders,
    });
  };

  return (
    <SettingsRow
      ref={setNodeRef}
      style={style}
      className={cn(
        "group/provider-row",
        isDragging && "relative z-10 rounded-md bg-card shadow-lift",
      )}
    >
      {handle}
      <ProviderRowIcon provider={provider} />
      <span className="min-w-0 flex-1 truncate font-medium">
        {provider.displayName}
      </span>
      {!provider.available ? (
        <SettingsBadge>{t("unavailableBadge")}</SettingsBadge>
      ) : isDefault ? (
        <SettingsBadge>{t("defaultBadge")}</SettingsBadge>
      ) : null}
      <ProviderActionsMenu
        provider={provider}
        enabled
        isDefault={isDefault}
        disabled={disabled}
        onToggle={onDisable}
        onMakeDefault={
          provider.available
            ? () => {
                void onGeneralSettingsChange({
                  defaultProviderId: provider.id,
                });
              }
            : null
        }
      />
      {isHidden ? <SettingsBadge>Hidden</SettingsBadge> : null}
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-subtle-foreground"
        aria-label={
          isHidden
            ? `Show ${provider.displayName}`
            : `Hide ${provider.displayName}`
        }
        disabled={disabled}
        onClick={toggleHidden}
      >
        <Icon
          name={isHidden ? "Eye" : "EyeOff"}
          className={COARSE_POINTER_ICON_SIZE_CLASS}
        />
      </Button>
    </SettingsRow>
  );
}

interface CompletedTurnDisplayRowProps {
  disabled: boolean;
  generalSettings: AppSettings;
  onGeneralSettingsChange: ProvidersSettingsSectionProps["onGeneralSettingsChange"];
  provider: ProviderInfo;
}

function CompletedTurnDisplayRow({
  disabled,
  generalSettings,
  onGeneralSettingsChange,
  provider,
}: CompletedTurnDisplayRowProps) {
  const { t } = providersSettingsI18n.useTranslate();
  const display =
    generalSettings.providerCompletedTurnDisplay[provider.id] ??
    provider.completedTurnDisplay;
  return (
    <SettingsRow>
      <ProviderRowIcon provider={provider} />
      <span className="min-w-0 flex-1 truncate font-medium">
        {provider.displayName}
      </span>
      <Switch
        checked={display === "collapse"}
        disabled={disabled}
        aria-label={t("collapseFinishedTurnsAria", {
          name: provider.displayName,
        })}
        onCheckedChange={(checked) =>
          void onGeneralSettingsChange(
            withProviderCompletedTurnDisplay(
              generalSettings,
              provider,
              checked ? "collapse" : "flat",
            ),
          )
        }
      />
    </SettingsRow>
  );
}

export function ProvidersSettingsSection({
  disabled,
  generalSettings,
  onGeneralSettingsChange,
}: ProvidersSettingsSectionProps) {
  const { t } = providersSettingsI18n.useTranslate();
  const idleTimeoutLabel = (minutes: number): string =>
    minutes === 0 ? t("asap") : t("minutesCount", { count: minutes });
  const providersQuery = useSystemProviders();
  const catalogQuery = useSystemProviderCatalog();
  const setEnabled = useSetProviderEnabled();
  const catalog = catalogQuery.data ?? [];
  const disabledProviders = catalog.filter(
    (provider) => !provider.enabled || !provider.pluginEnabled,
  );
  const controlsDisabled = disabled || setEnabled.isPending;
  const serverProviders: ProviderInfo[] = providersQuery.data ?? [];
  const [optimisticOrder, setOptimisticOrder] = useState<string[] | null>(null);
  const providers = applyProviderOrder(serverProviders, optimisticOrder);
  const ids = providers.map((provider) => provider.id);

  const handleReorder = (activeId: string, overId: string): void => {
    const next = reorderProviderIds(ids, activeId, overId);
    if (next === null) return;
    setOptimisticOrder(next);
    let write: Promise<unknown> | void;
    try {
      write = onGeneralSettingsChange({
        providerOrder: next,
      });
    } catch {
      setOptimisticOrder(null);
      return;
    }
    void Promise.resolve(write)
      .catch(() => undefined)
      .finally(() => setOptimisticOrder(null));
  };

  return (
    <>
      <SettingsSection
        title="Providers"
        description="Choose which agents you use in BB. Drag to reorder them in provider pickers. Hidden providers stay listed here so you can restore them."
      >
        {providersQuery.isPending ? (
          <p className="text-sm text-muted-foreground">
            {t("loadingProviders")}
          </p>
        ) : providers.length === 0 && disabledProviders.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noProviders")}</p>
        ) : (
          <SortableSettingsRowList
            ids={ids}
            disabled={disabled}
            onReorder={handleReorder}
          >
            {providers.map((provider, index) => (
              <SortableProviderRow
                key={provider.id}
                disabled={controlsDisabled}
                onDisable={() =>
                  setEnabled.mutate({ providerId: provider.id, enabled: false })
                }
                generalSettings={generalSettings}
                index={index}
                onGeneralSettingsChange={onGeneralSettingsChange}
                provider={provider}
              />
            ))}
            {disabledProviders.map((provider) => (
              <SettingsRow key={provider.id} className="text-muted-foreground">
                <span className="-ml-2 w-7 shrink-0" aria-hidden="true" />
                <span className="shrink-0 opacity-60 grayscale">
                  <ProviderRowIcon provider={provider.info ?? provider} />
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {provider.displayName}
                </span>
                <SettingsBadge>{t("disabledBadge")}</SettingsBadge>
                <ProviderActionsMenu
                  provider={provider}
                  enabled={false}
                  isDefault={false}
                  disabled={controlsDisabled}
                  onToggle={() =>
                    setEnabled.mutate({
                      providerId: provider.id,
                      enabled: true,
                    })
                  }
                  onMakeDefault={null}
                />
              </SettingsRow>
            ))}
          </SortableSettingsRowList>
        )}
      </SettingsSection>
      <SettingsSection anchor="Configuration" title={t("configurationTitle")}>
        <div className="space-y-5">
          <SettingsWithControl
            anchor="Allow faster service tiers"
            label={t("fastTierLabel")}
            description={t("fastTierDesc")}
          >
            <Switch
              checked={generalSettings.allowFastServiceTier}
              disabled={disabled}
              onCheckedChange={(enabled) =>
                void onGeneralSettingsChange({
                  allowFastServiceTier: enabled,
                })
              }
              aria-label={t("fastTierLabel")}
            />
          </SettingsWithControl>
          <SettingsWithControl
            anchor="Release idle agent sessions"
            label={t("releaseIdleLabel")}
            description={t("releaseIdleDesc")}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className={SETTINGS_DROPDOWN_TRIGGER_CLASS}
                  disabled={disabled}
                  aria-label={t("releaseIdleLabel")}
                >
                  {idleTimeoutLabel(
                    generalSettings.idleProviderSessionTimeoutMinutes,
                  )}
                  <Icon
                    name="ChevronDown"
                    className="size-3.5 text-muted-foreground"
                  />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className={SETTINGS_DROPDOWN_CONTENT_CLASS}
              >
                {IDLE_PROVIDER_SESSION_TIMEOUT_MINUTES.map((minutes) => (
                  <DropdownMenuItem
                    key={minutes}
                    onSelect={() =>
                      void onGeneralSettingsChange({
                        idleProviderSessionTimeoutMinutes: minutes,
                      })
                    }
                  >
                    {idleTimeoutLabel(minutes)}
                    {minutes ===
                    defaultAppSettings.idleProviderSessionTimeoutMinutes
                      ? t("defaultSuffix")
                      : null}
                    <Icon
                      name="Check"
                      className={cn(
                        "ml-auto",
                        minutes !==
                          generalSettings.idleProviderSessionTimeoutMinutes &&
                          "opacity-0",
                        COARSE_POINTER_ICON_SIZE_CLASS,
                      )}
                    />
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </SettingsWithControl>
        </div>
        {providers.length === 0 ? null : (
          <div className="mt-4 space-y-3 border-t border-border pt-4">
            <div>
              <h3 className="text-sm font-medium text-foreground">
                {t("collapseTurnsHeading")}
              </h3>
              <p className="mt-0.5 text-xs leading-snug text-subtle-foreground/75">
                {t("collapseTurnsDesc")}
              </p>
            </div>
            <SettingsRowList>
              {providers.map((provider) => (
                <CompletedTurnDisplayRow
                  key={provider.id}
                  disabled={disabled}
                  generalSettings={generalSettings}
                  onGeneralSettingsChange={onGeneralSettingsChange}
                  provider={provider}
                />
              ))}
            </SettingsRowList>
          </div>
        )}
      </SettingsSection>
    </>
  );
}
