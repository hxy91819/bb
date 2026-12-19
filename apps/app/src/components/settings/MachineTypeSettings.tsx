import {
  defaultNotifyWhenOffline,
  MACHINE_KINDS,
  type Host,
  type MachineKind,
} from "@bb/domain";
import { createAppI18n, getAppI18nLocale } from "@/lib/i18n/create-namespace";
import { cn } from "@bb/shared-ui/lib/utils";
import { MACHINE_KIND_LABELS } from "@bb/shared-ui/machine-icon";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@bb/shared-ui/select";
import {
  SETTINGS_INLINE_SELECT_CLASS,
  SettingsRow,
  SettingsRowList,
  SettingsSection,
  SettingsWithControl,
} from "@bb/shared-ui/settings-section";
import { Switch } from "@bb/shared-ui/switch";
import { useUpdateHostMachineSettings } from "@/hooks/mutations/host-mutations";
import { showMutationErrorToast } from "@/lib/mutation-errors";

const DETECTED_VALUE = "detected";

const machineTypeI18n = createAppI18n(
  "components-settings-machine-type-settings",
  {
    en: {
      unknownKind: "Unknown",
      kind_laptop: "Laptop",
      kind_desktop: "Desktop",
      kind_server: "Server",
      kind_cloud: "Cloud",
      plural_laptop: "laptops",
      plural_desktop: "desktops",
      plural_server: "servers",
      plural_cloud: "cloud machines",
      plural_unknown: "machines of unknown type",
      stateOn: "on",
      stateOff: "off",
      defaultForMachines: "Default for {machines}: {state}.",
      couldntChangeSettings: "Couldn't change the settings for {name}.",
      detectedSuffix: "{kind} (detected)",
      sectionTitle: "Machine type",
      typeLabel: "Type",
      typeDesc:
        "Sets the machine's icon and whether it warns when offline. bb detects it from the hardware.",
      warnOfflineLabel: "Warn when offline",
      warnOfflineDesc:
        "Show a warning in the sidebar while this machine is offline. {defaultText}",
    },
    "zh-CN": {
      unknownKind: "未知",
      kind_laptop: "笔记本电脑",
      kind_desktop: "台式机",
      kind_server: "服务器",
      kind_cloud: "云主机",
      plural_laptop: "笔记本电脑",
      plural_desktop: "台式机",
      plural_server: "服务器",
      plural_cloud: "云主机",
      plural_unknown: "未知类型设备",
      stateOn: "开启",
      stateOff: "关闭",
      defaultForMachines: "{machines}默认为：{state}。",
      couldntChangeSettings: "无法更改 {name} 的设置。",
      detectedSuffix: "{kind}（自动识别）",
      sectionTitle: "设备类型",
      typeLabel: "类型",
      typeDesc: "设置设备图标以及离线时是否提示警告。bb 会根据硬件自动识别。",
      warnOfflineLabel: "离线时提醒",
      warnOfflineDesc: "当此设备离线时在侧边栏显示警告。{defaultText}",
    },
    "zh-TW": {
      unknownKind: "未知",
      kind_laptop: "筆記型電腦",
      kind_desktop: "桌上型電腦",
      kind_server: "伺服器",
      kind_cloud: "雲端主機",
      plural_laptop: "筆記型電腦",
      plural_desktop: "桌上型電腦",
      plural_server: "伺服器",
      plural_cloud: "雲端主機",
      plural_unknown: "未知類型裝置",
      stateOn: "開啟",
      stateOff: "關閉",
      defaultForMachines: "{machines}預設為：{state}。",
      couldntChangeSettings: "無法變更 {name} 的設定。",
      detectedSuffix: "{kind}（自動偵測）",
      sectionTitle: "裝置類型",
      typeLabel: "類型",
      typeDesc: "設定裝置圖示以及離線時是否顯示警告。bb 會根據硬體自動偵測。",
      warnOfflineLabel: "離線時提醒",
      warnOfflineDesc: "當此裝置離線時於側邊欄顯示警告。{defaultText}",
    },
  },
);

function kindLabel(
  kind: MachineKind | null,
  locale: string = getAppI18nLocale(),
): string {
  if (kind === null) {
    return machineTypeI18n.translate(locale, "unknownKind");
  }
  if (locale === "en") return MACHINE_KIND_LABELS[kind];
  return machineTypeI18n.translate(locale, `kind_${kind}`);
}

function isMachineKind(value: string): value is MachineKind {
  return MACHINE_KINDS.some((kind) => kind === value);
}

export function offlineWarningDefaultText(
  kind: MachineKind | null,
  locale: string = getAppI18nLocale(),
): string {
  const machines =
    kind === null
      ? machineTypeI18n.translate(locale, "plural_unknown")
      : machineTypeI18n.translate(locale, `plural_${kind}`);
  const state = machineTypeI18n.translate(
    locale,
    defaultNotifyWhenOffline(kind) ? "stateOn" : "stateOff",
  );
  return machineTypeI18n.translate(locale, "defaultForMachines", {
    machines,
    state,
  });
}

export function MachineTypeSettings({ host }: { host: Host }) {
  const { locale, t } = machineTypeI18n.useTranslate();
  const update = useUpdateHostMachineSettings();
  const save = (
    change: Pick<Host, "kindOverride"> | Pick<Host, "notifyWhenOffline">,
  ) =>
    update.mutate(
      { hostId: host.id, ...change },
      {
        onError: (error) => {
          showMutationErrorToast({
            error,
            fallbackMessage: t("couldntChangeSettings", { name: host.name }),
          });
        },
      },
    );
  const detectedLabel = t("detectedSuffix", {
    kind: kindLabel(host.detectedKind, locale),
  });
  return (
    <SettingsSection title={t("sectionTitle")}>
      <SettingsRowList>
        <SettingsRow>
          <SettingsWithControl
            label={t("typeLabel")}
            description={t("typeDesc")}
          >
            <Select
              value={host.kindOverride ?? DETECTED_VALUE}
              disabled={update.isPending}
              onValueChange={(value) =>
                save({ kindOverride: isMachineKind(value) ? value : null })
              }
            >
              <SelectTrigger
                className={cn(
                  SETTINGS_INLINE_SELECT_CLASS,
                  host.kindOverride === null && "text-subtle-foreground",
                )}
                aria-label={t("typeLabel")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value={DETECTED_VALUE}>{detectedLabel}</SelectItem>
                {MACHINE_KINDS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {kindLabel(kind, locale)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsWithControl>
        </SettingsRow>
        <SettingsRow>
          <SettingsWithControl
            label={t("warnOfflineLabel")}
            description={t("warnOfflineDesc", {
              defaultText: offlineWarningDefaultText(host.kind, locale),
            })}
          >
            <Switch
              checked={host.warnWhenOffline}
              disabled={update.isPending}
              aria-label={t("warnOfflineLabel")}
              onCheckedChange={(checked) =>
                save({
                  notifyWhenOffline:
                    checked === defaultNotifyWhenOffline(host.kind)
                      ? null
                      : checked,
                })
              }
            />
          </SettingsWithControl>
        </SettingsRow>
      </SettingsRowList>
    </SettingsSection>
  );
}
