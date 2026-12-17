import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  BRANCH_PICKER_CONTENT_CLASS_NAME,
  BranchPickerNavigation,
  BranchPickerRow,
  BranchPickerSearch,
  BranchPickerSectionHeader,
} from "@bb/shared-ui/branch-picker-primitives";
import { Button } from "@bb/shared-ui/button";
import {
  COARSE_POINTER_COMPACT_ICON_SIZE_CLASS,
  COARSE_POINTER_COMPACT_ICON_SIZE_SHRINK_CLASS,
} from "@bb/shared-ui/coarse-pointer-sizing";
import { Icon } from "@bb/shared-ui/icon";
import {
  experimental_createPluginI18n,
  experimental_getLocale,
} from "@get-bb/plugin-sdk/app";
import { cn } from "@bb/shared-ui/lib/utils";
import { LIST_HOVER_TRANSITION } from "@bb/shared-ui/motion";
import {
  OPTION_BASE_CLASS_NAME,
  OPTION_INTERACTIVE_CLASS_NAME,
  OPTION_MUTED_CLASS_NAME,
  OPTION_TRIGGER_CONTENT_CLASS_NAME,
} from "@bb/shared-ui/option-display";
import { blurActiveKeyboardInputWithin } from "@bb/shared-ui/overlay-trigger";
import { Popover, PopoverContent, PopoverTrigger } from "@bb/shared-ui/popover";
import {
  definePluginApp,
  experimental_useBranches,
  experimental_useCheckoutState,
  type CheckoutState,
  type JsonValue,
  type PluginEnvironmentProviderInputsProps,
} from "@get-bb/plugin-sdk/app";
import type { CheckoutBranchSelection } from "./contract.js";
import { PROJECT_CHECKOUT_ENVIRONMENT_PROVIDER_ID } from "./provider-id.js";

const checkoutPluginI18n = experimental_createPluginI18n({
  en: {
    newBranch: "New branch",
    newWord: "New",
    branchWord: "branch",
    merge: "Merge",
    rebase: "Rebase",
    cherryPick: "Cherry-pick",
    revert: "Revert",
    operation: "Operation",
    checking: "Checking",
    checkingReason: "Checking checkout state",
    checkingGuidance: "Checking whether branch changes are available…",
    unknown: "Unknown",
    unknownReason: "Checkout state is unavailable",
    unknownGuidance:
      "Branch changes are unavailable because this checkout could not be inspected.",
    conflicts: "Conflicts",
    conflictsReason: "Checkout blocked by unresolved conflicts",
    conflictsGuidance:
      "Resolve the conflicts and finish or abort the Git operation to change branches.",
    inProgressReason: "Checkout blocked by an in-progress {op}",
    inProgressGuidance: "Finish or abort the {op} to change branches.",
    dirty: "Dirty",
    dirtyReason: "Checkout blocked by uncommitted changes",
    dirtyGuidance:
      "Commit or stash the uncommitted changes in this checkout to create or switch branches.",
    detached: "Detached",
    detachedReason: "Checkout blocked while HEAD is detached",
    detachedGuidance:
      "Attach HEAD to a branch in this checkout to create or switch branches here.",
    emptyRepo: "Empty repo",
    emptyRepoReason: "Checkout blocked before the first commit",
    emptyRepoGuidance:
      "Create the first commit in this checkout to create or switch branches.",
    currentBranchMenu: "Current: {branch}",
    currentDetached: "Current (detached)",
    currentEmptyRepo: "Current (empty repo)",
    checkingCheckout: "Checking checkout",
    unknownCheckout: "Unknown checkout",
    currentBranchTrigger: "Current ({branch})",
    currentWord: "Current",
    defaultBranch: "Default branch",
    checkoutBranchLabel: "Checkout: {name}",
    newBranchFromLabel: "New branch from: {base}",
    checkoutBranchTitle: "Checkout branch: {name}",
    createNewBranchTitle: "Create a new branch from {base}",
    useDefaultBranchTitle: "Use the repository’s default branch",
    branchAria: "Branch",
    startFrom: "Start from:",
    searchBranches: "Search branches",
    checkoutExistingTitle: "Checkout an existing branch",
    checkoutWord: "Checkout",
    branchFromHeader: "Branch from:",
    checkoutHeader: "Checkout:",
    useQuery: "Use {query}",
    loadingBranches: "Loading branches...",
    noLocalBranches: "No local branches found.",
    noBranches: "No branches found.",
  },
  "zh-CN": {
    newBranch: "新建分支",
    newWord: "新建",
    branchWord: "分支",
    merge: "合并",
    rebase: "变基",
    cherryPick: "拣选提交",
    revert: "回滚",
    operation: "Git 操作",
    checking: "检查中",
    checkingReason: "正在检查检出目录状态",
    checkingGuidance: "正在检查是否支持切换分支…",
    unknown: "未知",
    unknownReason: "检出目录状态不可用",
    unknownGuidance: "无法检查当前检出目录，因此暂不可切换分支。",
    conflicts: "存在冲突",
    conflictsReason: "存在未解决冲突，无法切换分支",
    conflictsGuidance: "请先解决冲突并完成或中止当前 Git 操作后再切换分支。",
    inProgressReason: "正在进行{op}，无法切换分支",
    inProgressGuidance: "请先完成或中止{op}后再切换分支。",
    dirty: "未提交修改",
    dirtyReason: "存在未提交的修改，无法切换分支",
    dirtyGuidance: "请先提交或暂存当前检出目录中的修改，再创建或切换分支。",
    detached: "分离 HEAD",
    detachedReason: "HEAD 处于分离状态，无法切换分支",
    detachedGuidance: "请先将 HEAD 关联到某个分支，再创建或切换分支。",
    emptyRepo: "空仓库",
    emptyRepoReason: "尚未创建首次提交，无法切换分支",
    emptyRepoGuidance: "请先在此检出目录中完成首次提交，再创建或切换分支。",
    currentBranchMenu: "当前：{branch}",
    currentDetached: "当前（分离 HEAD）",
    currentEmptyRepo: "当前分支（空仓库）",
    checkingCheckout: "正在检查检出目录",
    unknownCheckout: "未知检出状态",
    currentBranchTrigger: "当前 ({branch})",
    currentWord: "当前",
    defaultBranch: "默认分支",
    checkoutBranchLabel: "切换分支：{name}",
    newBranchFromLabel: "新建分支自：{base}",
    checkoutBranchTitle: "切换到分支：{name}",
    createNewBranchTitle: "基于 {base} 创建新分支",
    useDefaultBranchTitle: "使用仓库默认分支",
    branchAria: "分支",
    startFrom: "起始方式：",
    searchBranches: "搜索分支",
    checkoutExistingTitle: "切换到已有分支",
    checkoutWord: "切换已有分支",
    branchFromHeader: "基线分支：",
    checkoutHeader: "目标分支：",
    useQuery: "使用 {query}",
    loadingBranches: "正在加载分支...",
    noLocalBranches: "未找到本地分支。",
    noBranches: "未找到分支。",
  },
  "zh-TW": {
    newBranch: "新增分支",
    newWord: "新增",
    branchWord: "分支",
    merge: "合併",
    rebase: "重定基底",
    cherryPick: "挑選提交",
    revert: "還原",
    operation: "Git 操作",
    checking: "檢查中",
    checkingReason: "正在檢查檢出目錄狀態",
    checkingGuidance: "正在檢查是否支援切換分支…",
    unknown: "未知",
    unknownReason: "檢出目錄狀態不可用",
    unknownGuidance: "無法檢查目前檢出目錄，因此暫不可切換分支。",
    conflicts: "存在衝突",
    conflictsReason: "存在未解決衝突，無法切換分支",
    conflictsGuidance: "請先解決衝突並完成或中止目前 Git 操作後再切換分支。",
    inProgressReason: "正在進行{op}，無法切換分支",
    inProgressGuidance: "請先完成或中止{op}後再切換分支。",
    dirty: "未提交變更",
    dirtyReason: "存在未提交的變更，無法切換分支",
    dirtyGuidance: "請先提交或暫存目前檢出目錄中的變更，再建立或切換分支。",
    detached: "分離 HEAD",
    detachedReason: "HEAD 處於分離狀態，無法切換分支",
    detachedGuidance: "請先將 HEAD 關聯至某個分支，再建立或切換分支。",
    emptyRepo: "空儲存庫",
    emptyRepoReason: "尚未建立首次提交，無法切換分支",
    emptyRepoGuidance: "請先在此檢出目錄中完成首次提交，再建立或切換分支。",
    currentBranchMenu: "目前：{branch}",
    currentDetached: "目前（分離 HEAD）",
    currentEmptyRepo: "目前分支（空儲存庫）",
    checkingCheckout: "正在檢查檢出目錄",
    unknownCheckout: "未知檢出狀態",
    currentBranchTrigger: "目前 ({branch})",
    currentWord: "目前",
    defaultBranch: "預設分支",
    checkoutBranchLabel: "切換分支：{name}",
    newBranchFromLabel: "新增分支自：{base}",
    checkoutBranchTitle: "切換至分支：{name}",
    createNewBranchTitle: "基於 {base} 建立新分支",
    useDefaultBranchTitle: "使用儲存庫預設分支",
    branchAria: "分支",
    startFrom: "起始方式：",
    searchBranches: "搜尋分支",
    checkoutExistingTitle: "切換至現有分支",
    checkoutWord: "切換現有分支",
    branchFromHeader: "基準分支：",
    checkoutHeader: "目標分支：",
    useQuery: "使用 {query}",
    loadingBranches: "正在載入分支...",
    noLocalBranches: "找不到本機分支。",
    noBranches: "找不到分支。",
  },
});

const CREATE_NEW_BRANCH_LABEL = "New branch";
const CURRENT_ROW_VALUE = "intent:current";
const NEW_BRANCH_ROW_VALUE = "intent:new";
const CHECKOUT_ROW_VALUE = "intent:checkout";
const USE_QUERY_ROW_VALUE = "use-query";
const BRANCH_LABEL_PREFIXES = [
  "Current:",
  "Checkout:",
  "New branch from:",
  "当前：",
  "切换分支：",
  "新建分支自：",
  "目前：",
  "切換分支：",
  "新增分支自：",
] as const;
const CURRENT_PARENTHESES_LABEL_PREFIXES = [
  { prefix: "Current (", word: "Current" },
  { prefix: "当前 (", word: "当前" },
  { prefix: "目前 (", word: "目前" },
] as const;

interface CheckoutInputsValue {
  path: string | null;
  branch: CheckoutBranchSelection | null;
}

interface CheckoutBlocker {
  label: string;
  reason: string;
  guidance: string;
}

type CheckoutIntent = "current" | "new" | "checkout";

type BranchLabelParts =
  | { kind: "plain"; value: string }
  | { kind: "prefixed"; prefix: string; value: string }
  | { kind: "parenthetical"; prefix: string; value: string };

function readBranch(
  branch: JsonValue | undefined,
): CheckoutBranchSelection | null {
  if (typeof branch !== "object" || branch === null || Array.isArray(branch)) {
    return null;
  }
  if (branch.kind === "existing" && typeof branch.name === "string") {
    return { kind: "existing", name: branch.name };
  }
  if (branch.kind === "new" && typeof branch.baseBranch === "string") {
    return { kind: "new", baseBranch: branch.baseBranch };
  }
  return null;
}

export function readCheckoutInputs(
  value: JsonValue | null,
): CheckoutInputsValue {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { path: null, branch: null };
  }
  return {
    path: typeof value.path === "string" ? value.path : null,
    branch: readBranch(value.branch),
  };
}

export function buildCheckoutInputs(inputs: CheckoutInputsValue): JsonValue {
  return {
    ...(inputs.path === null ? {} : { path: inputs.path }),
    ...(inputs.branch === null ? {} : { branch: inputs.branch }),
  };
}

function operationName(
  state: CheckoutState,
  locale = experimental_getLocale(),
): string {
  switch (state.operation.kind) {
    case "merge":
      return checkoutPluginI18n.tFor(locale, "merge");
    case "rebase":
      return checkoutPluginI18n.tFor(locale, "rebase");
    case "cherry-pick":
      return checkoutPluginI18n.tFor(locale, "cherryPick");
    case "revert":
      return checkoutPluginI18n.tFor(locale, "revert");
    case "unknown":
      return checkoutPluginI18n.tFor(locale, "operation");
    case "none":
      return "";
  }
}

export function checkoutBlocker(
  state: CheckoutState,
  locale = experimental_getLocale(),
): CheckoutBlocker | null {
  if (state.isGit === null) {
    return {
      label: checkoutPluginI18n.tFor(locale, "checking"),
      reason: checkoutPluginI18n.tFor(locale, "checkingReason"),
      guidance: checkoutPluginI18n.tFor(locale, "checkingGuidance"),
    };
  }
  if (!state.isGit) {
    return {
      label: checkoutPluginI18n.tFor(locale, "unknown"),
      reason: checkoutPluginI18n.tFor(locale, "unknownReason"),
      guidance: checkoutPluginI18n.tFor(locale, "unknownGuidance"),
    };
  }
  if (state.operation.kind !== "none") {
    if (state.operation.hasConflicts) {
      return {
        label: checkoutPluginI18n.tFor(locale, "conflicts"),
        reason: checkoutPluginI18n.tFor(locale, "conflictsReason"),
        guidance: checkoutPluginI18n.tFor(locale, "conflictsGuidance"),
      };
    }
    const name = operationName(state, locale);
    const opParam = locale === "en" ? name.toLowerCase() : name;
    return {
      label: name,
      reason: checkoutPluginI18n.tFor(locale, "inProgressReason", {
        op: opParam,
      }),
      guidance: checkoutPluginI18n.tFor(locale, "inProgressGuidance", {
        op: opParam,
      }),
    };
  }
  if (state.dirty) {
    return {
      label: checkoutPluginI18n.tFor(locale, "dirty"),
      reason: checkoutPluginI18n.tFor(locale, "dirtyReason"),
      guidance: checkoutPluginI18n.tFor(locale, "dirtyGuidance"),
    };
  }
  if (state.detached) {
    return {
      label: checkoutPluginI18n.tFor(locale, "detached"),
      reason: checkoutPluginI18n.tFor(locale, "detachedReason"),
      guidance: checkoutPluginI18n.tFor(locale, "detachedGuidance"),
    };
  }
  if (state.unborn) {
    return {
      label: checkoutPluginI18n.tFor(locale, "emptyRepo"),
      reason: checkoutPluginI18n.tFor(locale, "emptyRepoReason"),
      guidance: checkoutPluginI18n.tFor(locale, "emptyRepoGuidance"),
    };
  }
  return null;
}

function currentMenuLabel(
  state: CheckoutState,
  locale = experimental_getLocale(),
): string {
  if (state.currentBranch !== null) {
    return checkoutPluginI18n.tFor(locale, "currentBranchMenu", {
      branch: state.currentBranch,
    });
  }
  if (state.detached) {
    return checkoutPluginI18n.tFor(locale, "currentDetached");
  }
  if (state.unborn) {
    return checkoutPluginI18n.tFor(locale, "currentEmptyRepo");
  }
  if (state.isGit === null) {
    return checkoutPluginI18n.tFor(locale, "checkingCheckout");
  }
  return checkoutPluginI18n.tFor(locale, "unknownCheckout");
}

function currentTriggerLabel(
  state: CheckoutState,
  locale = experimental_getLocale(),
): string {
  return state.currentBranch === null
    ? currentMenuLabel(state, locale)
    : checkoutPluginI18n.tFor(locale, "currentBranchTrigger", {
        branch: state.currentBranch,
      });
}

function resolveCheckoutIntent(
  branch: CheckoutBranchSelection | null,
): CheckoutIntent {
  if (branch?.kind === "new") return "new";
  if (branch?.kind === "existing") return "checkout";
  return "current";
}

function splitBranchLabel(label: string): BranchLabelParts {
  for (const item of CURRENT_PARENTHESES_LABEL_PREFIXES) {
    if (label.startsWith(item.prefix) && label.endsWith(")")) {
      return {
        kind: "parenthetical",
        prefix: item.word,
        value: label.slice(item.prefix.length, -1),
      };
    }
  }
  for (const prefix of BRANCH_LABEL_PREFIXES) {
    const prefixWithSpace = `${prefix} `;
    if (label.startsWith(prefixWithSpace)) {
      return {
        kind: "prefixed",
        prefix,
        value: label.slice(prefixWithSpace.length),
      };
    }
    if (prefix.endsWith("：") && label.startsWith(prefix)) {
      return {
        kind: "prefixed",
        prefix,
        value: label.slice(prefix.length),
      };
    }
  }
  return { kind: "plain", value: label };
}

function BranchPickerText({
  label,
  className,
  compactAffixesInPromptbox = false,
  wrap = false,
}: {
  label: string;
  className?: string;
  compactAffixesInPromptbox?: boolean;
  wrap?: boolean;
}) {
  const { t } = checkoutPluginI18n.useI18n();
  const valueClassName = wrap
    ? "min-w-0 whitespace-normal break-words"
    : "min-w-0 truncate";
  const compactAffixProps = compactAffixesInPromptbox
    ? { "data-promptbox-hide-compact": "" }
    : {};
  if (label === CREATE_NEW_BRANCH_LABEL || label === t("newBranch")) {
    return (
      <span className={cn("flex min-w-0 items-baseline gap-1", className)}>
        <span className={valueClassName}>{t("newWord")}</span>
        <span {...compactAffixProps} className="shrink-0 text-muted-foreground">
          {t("branchWord")}
        </span>
      </span>
    );
  }
  const parts = splitBranchLabel(label);
  if (parts.kind === "plain") {
    return <span className={cn(valueClassName, className)}>{parts.value}</span>;
  }
  if (parts.kind === "parenthetical") {
    return (
      <span
        className={cn(
          "flex min-w-0 items-baseline",
          wrap && "flex-wrap",
          className,
        )}
      >
        <span {...compactAffixProps} className="shrink-0 text-muted-foreground">
          {parts.prefix} (
        </span>
        <span className={cn(valueClassName, "font-medium text-foreground")}>
          {parts.value}
        </span>
        <span {...compactAffixProps} className="shrink-0 text-muted-foreground">
          )
        </span>
      </span>
    );
  }
  return (
    <span
      className={cn(
        "flex min-w-0 items-baseline gap-1",
        wrap && "flex-wrap",
        className,
      )}
    >
      <span {...compactAffixProps} className="shrink-0 text-muted-foreground">
        {parts.prefix}
      </span>
      <span className={cn(valueClassName, "font-medium text-foreground")}>
        {parts.value}
      </span>
    </span>
  );
}

function branchRowValue(branch: string): string {
  return `branch:${branch}`;
}

function filterBranches(branches: readonly string[], query: string): string[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (normalizedQuery.length === 0) return [...branches];
  return branches.filter((branch) =>
    branch.toLowerCase().includes(normalizedQuery),
  );
}

function orderBranches(
  branches: readonly string[],
  selected: string | null,
): string[] {
  if (selected === null || !branches.includes(selected)) return [...branches];
  return [selected, ...branches.filter((branch) => branch !== selected)];
}

function CheckoutInputsControl({
  projectId,
  target,
  value,
  onChange,
}: PluginEnvironmentProviderInputsProps) {
  const { locale, t } = checkoutPluginI18n.useI18n();
  const hostId = target.kind === "existing-host" ? target.hostId : null;
  const inputs = useMemo(() => readCheckoutInputs(value), [value]);
  const checkout = experimental_useCheckoutState({ hostId, projectId });
  const selectedCheckoutIntent = resolveCheckoutIntent(inputs.branch);
  const [checkoutIntent, setCheckoutIntent] = useState<CheckoutIntent>(
    selectedCheckoutIntent,
  );
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const branchState = experimental_useBranches({
    hostId,
    projectId,
    query: deferredQuery.trim().toLowerCase(),
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const optionsScrollRef = useRef<HTMLDivElement>(null);
  const blocker = hostId === null ? null : checkoutBlocker(checkout, locale);
  const nextInputs = useMemo(
    () => buildCheckoutInputs(inputs),
    [inputs.branch, inputs.path],
  );
  const blockerReason = blocker?.reason ?? null;

  useEffect(() => {
    if (inputs.branch !== null && blockerReason !== null) {
      onChange({ status: "blocked", reason: blockerReason });
      return;
    }
    onChange({ status: "ready", value: nextInputs });
  }, [blockerReason, inputs.branch, nextInputs, onChange]);

  useEffect(() => {
    if (open) setCheckoutIntent(selectedCheckoutIntent);
  }, [open, selectedCheckoutIntent]);

  useEffect(() => {
    if (optionsScrollRef.current) optionsScrollRef.current.scrollTop = 0;
  }, [checkoutIntent, query]);

  const selectedBranchName =
    inputs.branch?.kind === "existing"
      ? inputs.branch.name
      : inputs.branch?.kind === "new"
        ? inputs.branch.baseBranch
        : null;
  const branchOptions = useMemo(() => {
    const branches =
      hostId === null
        ? branchState.remoteBranches
            .filter((branch) => branch.startsWith("origin/"))
            .map((branch) => branch.slice("origin/".length))
        : checkoutIntent === "new"
          ? [
              ...branchState.branches,
              ...branchState.remoteBranches.filter(
                (branch) => !branchState.branches.includes(branch),
              ),
            ]
          : [...branchState.branches];
    const filtered = filterBranches(branches, deferredQuery);
    const selectedBranch =
      query.trim().length === 0 ? selectedBranchName : null;
    return orderBranches(filtered, selectedBranch);
  }, [
    hostId,
    branchState.branches,
    branchState.remoteBranches,
    checkoutIntent,
    deferredQuery,
    query,
    selectedBranchName,
  ]);
  const currentOptionLabel =
    hostId === null ? t("defaultBranch") : currentMenuLabel(checkout, locale);
  const showBranchChooser = checkoutIntent !== "current";
  const showOptionsSearch = showBranchChooser && blocker === null;
  const searchHighlight =
    branchOptions[0] !== undefined
      ? branchRowValue(branchOptions[0])
      : hostId === null && query.trim()
        ? USE_QUERY_ROW_VALUE
        : undefined;
  const triggerLabel =
    inputs.branch?.kind === "existing"
      ? t("checkoutBranchLabel", { name: inputs.branch.name })
      : inputs.branch?.kind === "new"
        ? t("newBranchFromLabel", { base: inputs.branch.baseBranch })
        : hostId === null
          ? t("defaultBranch")
          : currentTriggerLabel(checkout, locale);
  const triggerTitle =
    blocker?.reason ??
    (inputs.branch?.kind === "existing"
      ? t("checkoutBranchTitle", { name: inputs.branch.name })
      : inputs.branch?.kind === "new"
        ? t("createNewBranchTitle", { base: inputs.branch.baseBranch })
        : hostId === null
          ? t("useDefaultBranchTitle")
          : currentMenuLabel(checkout, locale));
  const inputsDisabled = projectId === null;
  const updateBranch = (branch: CheckoutBranchSelection | null) => {
    onChange({
      status: "ready",
      value: buildCheckoutInputs({ path: inputs.path, branch }),
    });
  };
  const updateOpen = (nextOpen: boolean) => {
    if (!nextOpen) {
      blurActiveKeyboardInputWithin(inputRef.current);
      setQuery("");
    } else {
      void branchState.refresh().catch(() => undefined);
    }
    setOpen(nextOpen);
  };
  const closePicker = () => updateOpen(false);
  const selectBranchAndClose = (branch: string) => {
    updateBranch(
      checkoutIntent === "new"
        ? { kind: "new", baseBranch: branch }
        : { kind: "existing", name: branch },
    );
    closePicker();
  };

  return (
    <Popover open={open} onOpenChange={updateOpen}>
      <PopoverTrigger asChild disabled={inputsDisabled}>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={inputsDisabled}
          aria-label={t("branchAria")}
          role="combobox"
          aria-expanded={open}
          className={cn(
            LIST_HOVER_TRANSITION,
            OPTION_BASE_CLASS_NAME,
            OPTION_INTERACTIVE_CLASS_NAME,
            OPTION_MUTED_CLASS_NAME,
          )}
        >
          <span
            className={OPTION_TRIGGER_CONTENT_CLASS_NAME}
            title={triggerTitle}
          >
            <Icon
              name="GitMerge"
              className={COARSE_POINTER_COMPACT_ICON_SIZE_SHRINK_CLASS}
            />
            <BranchPickerText
              label={triggerLabel}
              className="truncate"
              compactAffixesInPromptbox
            />
          </span>
          <Icon
            name="ChevronDown"
            className={cn(
              "shrink-0 text-muted-foreground",
              COARSE_POINTER_COMPACT_ICON_SIZE_CLASS,
            )}
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        collisionPadding={16}
        mobileTitle={t("startFrom")}
        autoFocusRef={showOptionsSearch ? inputRef : undefined}
        className={cn(
          BRANCH_PICKER_CONTENT_CLASS_NAME,
          showOptionsSearch && "md:min-w-40",
        )}
      >
        <BranchPickerNavigation
          highlight={searchHighlight}
          query={deferredQuery}
        >
          {showOptionsSearch ? (
            <BranchPickerSearch
              inputRef={inputRef}
              query={query}
              onQueryChange={setQuery}
              ariaLabel={t("searchBranches")}
            />
          ) : null}
          <div
            ref={optionsScrollRef}
            className="min-h-0 max-h-[60vh] overflow-y-auto overscroll-contain px-1 pb-1 pt-0 md:max-h-80"
            onWheel={(event) => event.stopPropagation()}
          >
            <BranchPickerSectionHeader label={t("startFrom")} sticky={false} />
            <BranchPickerRow
              value={CURRENT_ROW_VALUE}
              icon="GitMerge"
              selected={checkoutIntent === "current"}
              title={currentOptionLabel}
              onSelect={() => {
                setCheckoutIntent("current");
                updateBranch(null);
                closePicker();
              }}
            >
              <BranchPickerText
                label={currentOptionLabel}
                className="flex-1"
                wrap
              />
            </BranchPickerRow>
            <BranchPickerRow
              value={NEW_BRANCH_ROW_VALUE}
              disabled={blocker !== null}
              icon="Plus"
              selected={checkoutIntent === "new"}
              title={blocker?.reason ?? t("newBranch")}
              onSelect={() => {
                setCheckoutIntent("new");
                const baseBranch = selectedBranchName ?? checkout.currentBranch;
                if (baseBranch !== null) {
                  updateBranch({ kind: "new", baseBranch });
                }
              }}
            >
              <BranchPickerText
                label={t("newBranch")}
                className="flex-1"
                wrap
              />
            </BranchPickerRow>
            <BranchPickerRow
              value={CHECKOUT_ROW_VALUE}
              disabled={blocker !== null}
              icon="GitMerge"
              selected={checkoutIntent === "checkout"}
              title={blocker?.reason ?? t("checkoutExistingTitle")}
              onSelect={() => setCheckoutIntent("checkout")}
            >
              <BranchPickerText
                label={t("checkoutWord")}
                className="flex-1"
                wrap
              />
            </BranchPickerRow>
            {blocker !== null ? (
              <p
                role="status"
                className="px-2 py-2 text-xs leading-snug text-muted-foreground"
              >
                {blocker.guidance}
              </p>
            ) : null}
            {showBranchChooser ? (
              <>
                <div className="my-1 h-px bg-border/60" />
                <BranchPickerSectionHeader
                  label={
                    checkoutIntent === "new"
                      ? t("branchFromHeader")
                      : t("checkoutHeader")
                  }
                />
                {blocker === null ? (
                  <>
                    {branchOptions.map((branch) => (
                      <BranchPickerRow
                        key={branch}
                        value={branchRowValue(branch)}
                        icon="GitMerge"
                        selected={branch === selectedBranchName}
                        title={branch}
                        onSelect={() => selectBranchAndClose(branch)}
                      >
                        <BranchPickerText
                          label={branch}
                          className="flex-1"
                          wrap
                        />
                      </BranchPickerRow>
                    ))}
                    {hostId === null &&
                    query.trim() &&
                    !branchOptions.includes(query.trim()) ? (
                      <BranchPickerRow
                        value={USE_QUERY_ROW_VALUE}
                        icon="GitMerge"
                        selected={false}
                        title={t("useQuery", { query: query.trim() })}
                        onSelect={() => selectBranchAndClose(query.trim())}
                      >
                        <BranchPickerText
                          label={t("useQuery", { query: query.trim() })}
                          className="flex-1"
                          wrap
                        />
                      </BranchPickerRow>
                    ) : null}
                    {branchOptions.length === 0 &&
                    !(hostId === null && query.trim()) ? (
                      <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                        {branchState.isLoading
                          ? t("loadingBranches")
                          : checkoutIntent === "checkout"
                            ? t("noLocalBranches")
                            : t("noBranches")}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}
          </div>
        </BranchPickerNavigation>
      </PopoverContent>
    </Popover>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_environmentProviderInputs({
    environmentProviderId: PROJECT_CHECKOUT_ENVIRONMENT_PROVIDER_ID,
    component: CheckoutInputsControl,
  });
});
