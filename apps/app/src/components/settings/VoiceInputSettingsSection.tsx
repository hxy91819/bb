import { useState, type ReactNode } from "react";
import { Button } from "@bb/shared-ui/button";
import { ActivityMotion } from "@bb/shared-ui/activity-motion";
import { Icon } from "@bb/shared-ui/icon";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { Popover, PopoverTrigger } from "@bb/shared-ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@bb/shared-ui/tooltip";
import {
  SettingsSection,
  SettingsWithControl,
} from "@bb/shared-ui/settings-section";
import {
  useAudioInputDevices,
  type AudioInputDeviceOption,
} from "@/hooks/useAudioInputDevices";
import {
  useAudioInputDevicePreferenceValue,
  type PreferredAudioInputDeviceId,
} from "@/lib/audio-input-device-preference";
import { MicrophonePreferencesSplit } from "@/components/promptbox/MicrophonePreferencesSplit";
import { MicrophonePreferencesPopoverContent } from "@/components/promptbox/MicrophonePreferencesPopoverContent";
import { SETTINGS_DROPDOWN_TRIGGER_CLASS } from "./settings-dropdown";

interface VoiceInputSettingsSectionContentProps {
  devices: readonly AudioInputDeviceOption[];
  errorMessage: string | null;
  isLoading: boolean;
  isSupported: boolean;
  onRefresh: (requestPermission: boolean) => void;
  preferredDeviceId: PreferredAudioInputDeviceId;
}

const MICROPHONE_SETTING_ANCHOR = "Microphone";

const voiceInputI18n = createAppI18n(
  "components-settings-voice-input-settings-section",
  {
    en: {
      sectionTitle: "Voice input",
      microphoneLabel: "Microphone",
      systemDefault: "System default",
      unsupported: "Unsupported",
      notExposed: "This browser does not expose microphone devices.",
      loadingMicsDesc: "Loading microphones.",
      checkAccessLink: "Check microphone access",
      checkAccessSuffix: "to see available devices.",
      disconnectedDesc:
        "Preferred microphone is disconnected. Using another input until it reconnects.",
      readyDesc: "Used for prompt voice input.",
      loadingMicsAria: "Loading microphones",
      loadMicsAria: "Load microphones",
    },
    "zh-CN": {
      sectionTitle: "语音输入",
      microphoneLabel: "麦克风",
      systemDefault: "系统默认",
      unsupported: "不支持",
      notExposed: "当前浏览器不支持枚举麦克风设备。",
      loadingMicsDesc: "正在加载麦克风设备…",
      checkAccessLink: "检查麦克风权限",
      checkAccessSuffix: "以查看可用设备。",
      disconnectedDesc: "首选麦克风已断开，重新连接前将临时使用其他输入设备。",
      readyDesc: "用于输入框语音转文字输入。",
      loadingMicsAria: "正在加载麦克风",
      loadMicsAria: "刷新麦克风列表",
    },
    "zh-TW": {
      sectionTitle: "語音輸入",
      microphoneLabel: "麥克風",
      systemDefault: "系統預設",
      unsupported: "不支援",
      notExposed: "目前瀏覽器不支援列舉麥克風裝置。",
      loadingMicsDesc: "正在載入麥克風裝置…",
      checkAccessLink: "檢查麥克風權限",
      checkAccessSuffix: "以檢視可用裝置。",
      disconnectedDesc:
        "首選麥克風已中斷連線，重新連線前將暫時使用其他輸入裝置。",
      readyDesc: "用於輸入框語音轉文字輸入。",
      loadingMicsAria: "正在載入麥克風",
      loadMicsAria: "重新載入麥克風清單",
    },
  },
);

export function VoiceInputSettingsSectionContent({
  devices,
  errorMessage,
  isLoading,
  isSupported,
  onRefresh,
  preferredDeviceId,
}: VoiceInputSettingsSectionContentProps) {
  const { t } = voiceInputI18n.useTranslate();
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const systemDefaultLabel = t("systemDefault");
  const triggerLabel = !isSupported
    ? t("unsupported")
    : preferredDeviceId === null
      ? systemDefaultLabel
      : (devices.find((device) => device.deviceId === preferredDeviceId)
          ?.label ?? systemDefaultLabel);
  const microphoneLabel = t("microphoneLabel");

  let description: ReactNode;
  if (!isSupported) {
    description = t("notExposed");
  } else if (isLoading) {
    description = t("loadingMicsDesc");
  } else if (errorMessage !== null) {
    description = errorMessage;
  } else if (devices.length === 0) {
    description = (
      <>
        <button
          type="button"
          className="rounded-sm underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          onClick={() => onRefresh(true)}
        >
          {t("checkAccessLink")}
        </button>{" "}
        {t("checkAccessSuffix")}
      </>
    );
  } else if (
    preferredDeviceId !== null &&
    devices.every((device) => device.deviceId !== preferredDeviceId)
  ) {
    description = t("disconnectedDesc");
  } else {
    description = t("readyDesc");
  }

  return (
    <SettingsSection
      anchor="Voice input"
      title={t("sectionTitle")}
      actionPlacement="inline"
      action={
        <Tooltip delayDuration={300} disableHoverableContent>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-foreground"
              disabled={!isSupported || isLoading}
              onClick={() => onRefresh(true)}
              aria-label={isLoading ? t("loadingMicsAria") : t("loadMicsAria")}
            >
              <ActivityMotion
                motion="spin"
                active={isLoading}
                icon="RotateCcw"
                iconClassName="size-3.5"
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t("loadMicsAria")}</TooltipContent>
        </Tooltip>
      }
    >
      <SettingsWithControl
        anchor={MICROPHONE_SETTING_ANCHOR}
        label={microphoneLabel}
        description={description}
      >
        <Popover
          open={preferencesOpen}
          onOpenChange={(open) => {
            setPreferencesOpen(open);
            onRefresh(false);
          }}
        >
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className={SETTINGS_DROPDOWN_TRIGGER_CLASS}
              {...MicrophonePreferencesSplit.intentProps}
              aria-label={microphoneLabel}
              disabled={!isSupported}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon name="Mic" className="size-3.5 shrink-0" />
                <span className="min-w-0 truncate">{triggerLabel}</span>
              </span>
              <Icon
                name="ChevronDown"
                className="size-3.5 text-muted-foreground"
              />
            </Button>
          </PopoverTrigger>
          <MicrophonePreferencesPopoverContent
            open={preferencesOpen}
            onClose={() => setPreferencesOpen(false)}
            warning={null}
            align="end"
            side="bottom"
          />
        </Popover>
      </SettingsWithControl>
    </SettingsSection>
  );
}

export function VoiceInputSettingsSection() {
  const preferredDeviceId = useAudioInputDevicePreferenceValue();
  const { devices, errorMessage, isLoading, isSupported, refresh } =
    useAudioInputDevices();

  return (
    <VoiceInputSettingsSectionContent
      devices={devices}
      errorMessage={errorMessage}
      isLoading={isLoading}
      isSupported={isSupported}
      onRefresh={(requestPermission) => {
        void refresh({ requestPermission });
      }}
      preferredDeviceId={preferredDeviceId}
    />
  );
}
