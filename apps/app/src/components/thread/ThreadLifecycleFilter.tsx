import { type SupportedLocale } from "@bb/domain";
import { Icon } from "@bb/shared-ui/icon";
import {
  createSharedTranslator,
  getDocumentLocale,
} from "@bb/shared-ui/lib/document-locale";
import {
  normalizeThreadLifecycleFilter,
  type ThreadArchiveFilter,
} from "@/lib/thread-lifecycle-filter";
import { DropdownMenuItem } from "@bb/shared-ui/dropdown-menu";

const lifecycleFilterI18n = createSharedTranslator({
  en: {
    active: "Active",
    archived: "Archived",
    all: "All",
    keepAtLeastOne: "Keep at least one filter selected",
  },
  "zh-CN": {
    active: "进行中",
    archived: "已归档",
    all: "全部",
    keepAtLeastOne: "请至少保留一个筛选项",
  },
  "zh-TW": {
    active: "進行中",
    archived: "已封存",
    all: "全部",
    keepAtLeastOne: "請至少保留一個篩選項目",
  },
});

export const THREAD_LIFECYCLE_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
] as const satisfies readonly { value: ThreadArchiveFilter; label: string }[];

export function getLocalizedThreadLifecycleOptions(
  locale: SupportedLocale = getDocumentLocale(),
) {
  return [
    {
      value: "active" as const,
      label: lifecycleFilterI18n.translate(locale, "active"),
    },
    {
      value: "archived" as const,
      label: lifecycleFilterI18n.translate(locale, "archived"),
    },
  ];
}

interface ThreadLifecycleFilterProps {
  value: readonly ThreadArchiveFilter[];
  onChange: (value: ThreadArchiveFilter[]) => void;
}

export function ThreadLifecycleFilterItems({
  value: savedValue,
  onChange,
}: ThreadLifecycleFilterProps) {
  const { locale, t } = lifecycleFilterI18n.useTranslate();
  const options = getLocalizedThreadLifecycleOptions(locale);
  const value = normalizeThreadLifecycleFilter(savedValue);
  return (
    <>
      {options.map((option) => {
        const checked = value.includes(option.value);
        const required = checked && value.length === 1;
        return (
          <DropdownMenuItem
            key={option.value}
            role="menuitemcheckbox"
            aria-checked={checked}
            title={required ? t("keepAtLeastOne") : undefined}
            onSelect={(event) => {
              event.preventDefault();
              if (required) return;
              onChange(
                THREAD_LIFECYCLE_OPTIONS.flatMap((candidate) =>
                  (
                    candidate.value === option.value
                      ? !checked
                      : value.includes(candidate.value)
                  )
                    ? [candidate.value]
                    : [],
                ),
              );
            }}
          >
            {option.label}
            <span className="ml-auto inline-flex size-4 items-center justify-center">
              {checked && <Icon name="Check" className="size-4" />}
            </span>
          </DropdownMenuItem>
        );
      })}
    </>
  );
}

export function threadLifecycleFilterLabel(
  savedValue: readonly ThreadArchiveFilter[],
  locale: SupportedLocale = getDocumentLocale(),
): string {
  const options = getLocalizedThreadLifecycleOptions(locale);
  const value = normalizeThreadLifecycleFilter(savedValue);
  return value.length === options.length
    ? lifecycleFilterI18n.translate(locale, "all")
    : options
        .filter((option) => value.includes(option.value))
        .map((option) => option.label)
        .join(", ");
}
