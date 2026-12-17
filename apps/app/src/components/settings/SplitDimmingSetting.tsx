import { Switch } from "@bb/shared-ui/switch";
import { createSharedTranslator } from "@bb/shared-ui/lib/document-locale";
import { useAtom } from "jotai";
import { SettingsWithControl } from "@bb/shared-ui/settings-section";
import { dimInactiveSplitsAtom } from "@/lib/split-layout/atoms";

const SPLIT_DIMMING_SETTING_ANCHOR = "Fade inactive splits";

const splitDimmingI18n = createSharedTranslator({
  en: {
    label: "Fade inactive splits",
    description: "Fade out splits that do not have focus.",
  },
  "zh-CN": {
    label: "淡化未聚焦分屏",
    description: "降低当前未获得焦点的分屏面板亮度。",
  },
  "zh-TW": {
    label: "淡化未聚焦分割窗格",
    description: "降低目前未取得焦點的分割窗格亮度。",
  },
});

export function SplitDimmingSetting() {
  const { t } = splitDimmingI18n.useTranslate();
  const [dimsInactiveSplits, setDimsInactiveSplits] = useAtom(
    dimInactiveSplitsAtom,
  );
  const label = t("label");

  return (
    <SettingsWithControl
      anchor={SPLIT_DIMMING_SETTING_ANCHOR}
      label={label}
      description={t("description")}
    >
      <Switch
        checked={dimsInactiveSplits}
        onCheckedChange={setDimsInactiveSplits}
        aria-label={label}
      />
    </SettingsWithControl>
  );
}
