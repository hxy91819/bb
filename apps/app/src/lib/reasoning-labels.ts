import {
  DEFAULT_LOCALE,
  isStandardReasoningLevel,
  type ModelReasoningEffort,
  type ProviderInfo,
  type ReasoningLevel,
  type StandardReasoningLevel,
  type SupportedLocale,
} from "@bb/domain";
import { getDocumentLocale } from "@bb/shared-ui/lib/document-locale";

const STANDARD_REASONING_LABELS: Record<StandardReasoningLevel, string> = {
  none: "None",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra High",
  ultracode: "Ultracode",
  max: "Max",
  ultra: "Ultra",
};

const LOCALIZED_STANDARD_REASONING_LABELS: Record<
  StandardReasoningLevel,
  { "zh-CN": string; "zh-TW": string }
> = {
  none: { "zh-CN": "无", "zh-TW": "無" },
  low: { "zh-CN": "低", "zh-TW": "低" },
  medium: { "zh-CN": "中", "zh-TW": "中" },
  high: { "zh-CN": "高", "zh-TW": "高" },
  xhigh: { "zh-CN": "极高", "zh-TW": "極高" },
  ultracode: { "zh-CN": "超强编程", "zh-TW": "超強編碼" },
  max: { "zh-CN": "最高", "zh-TW": "最高" },
  ultra: { "zh-CN": "超强", "zh-TW": "超強" },
};

export function localizeReasoningDisplayLabel(
  level: ReasoningLevel,
  label: string,
  locale: SupportedLocale = getDocumentLocale(),
): string {
  if (locale === DEFAULT_LOCALE) return label;
  if (label === "Off") {
    return locale === "zh-CN" ? "关闭" : "關閉";
  }
  if (isStandardReasoningLevel(level)) {
    const expectedEn = STANDARD_REASONING_LABELS[level].toLowerCase();
    if (label.toLowerCase() === expectedEn || label.toLowerCase() === level) {
      return LOCALIZED_STANDARD_REASONING_LABELS[level][locale];
    }
  }
  return label;
}

export function localizeServiceTierLabel(
  id: string,
  label: string,
  locale: SupportedLocale = getDocumentLocale(),
): string {
  if (locale === DEFAULT_LOCALE) return label;
  const key = id.toLowerCase();
  if (key === "default" || label === "Default") {
    return locale === "zh-CN" ? "默认" : "預設";
  }
  if (key === "fast" || label === "Fast") {
    return locale === "zh-CN" ? "快速" : "快速";
  }
  if (key === "ultrafast" || label === "Ultrafast") {
    return locale === "zh-CN" ? "极速" : "極速";
  }
  return label;
}

export type ReasoningLabelSource = Pick<ProviderInfo, "reasoningLevels">;

function providerSpecificReasoningLabel(level: ReasoningLevel): string {
  const words = level.split(/[\s_-]+/u).filter((word) => word !== "");
  return words.length === 0
    ? level
    : words
        .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
        .join(" ");
}

export function reasoningLevelLabel(
  level: ReasoningLevel,
  provider: ReasoningLabelSource | undefined,
  effort?: Pick<ModelReasoningEffort, "label">,
  locale: SupportedLocale = getDocumentLocale(),
): string {
  const raw =
    effort?.label ??
    provider?.reasoningLevels?.find((option) => option.id === level)?.label ??
    (isStandardReasoningLevel(level)
      ? STANDARD_REASONING_LABELS[level]
      : providerSpecificReasoningLabel(level));
  return localizeReasoningDisplayLabel(level, raw, locale);
}

const SHARED_LABEL_PREFIX_SEPARATOR = ": ";

export function reasoningLadderLabels(
  efforts: readonly Pick<ModelReasoningEffort, "reasoningEffort" | "label">[],
  provider: ReasoningLabelSource | undefined,
  locale: SupportedLocale = getDocumentLocale(),
): string[] {
  const englishLabels = efforts.map((effort) =>
    reasoningLevelLabel(
      effort.reasoningEffort,
      provider,
      effort,
      DEFAULT_LOCALE,
    ),
  );
  const first = englishLabels[0];
  if (first === undefined || englishLabels.length < 2) {
    return englishLabels.map((label, index) => {
      const level = efforts[index]?.reasoningEffort;
      return level
        ? localizeReasoningDisplayLabel(level, label, locale)
        : label;
    });
  }
  const separatorIndex = first.indexOf(SHARED_LABEL_PREFIX_SEPARATOR);
  if (separatorIndex <= 0) {
    return englishLabels.map((label, index) => {
      const level = efforts[index]?.reasoningEffort;
      return level
        ? localizeReasoningDisplayLabel(level, label, locale)
        : label;
    });
  }
  const prefix = first.slice(
    0,
    separatorIndex + SHARED_LABEL_PREFIX_SEPARATOR.length,
  );
  const stripped = englishLabels.map((label, index) => {
    if (!label.startsWith(prefix)) {
      return "";
    }
    const rest = label.slice(prefix.length).trim();
    const level = efforts[index]?.reasoningEffort;
    if (
      level !== undefined &&
      isStandardReasoningLevel(level) &&
      rest.toLowerCase() === level
    ) {
      return localizeReasoningDisplayLabel(
        level,
        STANDARD_REASONING_LABELS[level],
        locale,
      );
    }
    return `${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
  });
  return stripped.includes("") || new Set(stripped).size !== stripped.length
    ? englishLabels.map((label, index) => {
        const level = efforts[index]?.reasoningEffort;
        return level
          ? localizeReasoningDisplayLabel(level, label, locale)
          : label;
      })
    : stripped;
}
