import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getHostPathBasename,
  getHostPathDirname,
  joinHostPath,
  normalizeHostPath,
  normalizeProjectPathInput,
} from "@bb/domain";
import type { HostDirectoryListing } from "@bb/server-contract";
import { Button } from "@bb/shared-ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@bb/shared-ui/dropdown-menu";
import { EmptyState } from "@bb/shared-ui/empty-state";
import { ActivityMotion } from "@bb/shared-ui/activity-motion";
import { Icon } from "@bb/shared-ui/icon";
import { usePointerCoarse } from "@bb/shared-ui/hooks/use-pointer-coarse";
import { Input } from "@bb/shared-ui/input";
import { invalidateHostDirectoryListing } from "@/hooks/cache-owners/host-directory-cache-owner";
import { useHostDirectory } from "@/hooks/queries/host-browse-queries";
import { useCompilerSafeVirtualizer } from "@/hooks/useCompilerSafeVirtualizer";
import { sdk } from "@/lib/sdk";
import { getMutationErrorMessage } from "@/lib/mutation-errors";
import { cn } from "@bb/shared-ui/lib/utils";
import { isNonImeKey } from "@bb/shared-ui/lib/ime-keyboard";
import { createAppI18n, getAppI18nLocale } from "@/lib/i18n/create-namespace";

const remotePathBrowserI18n = createAppI18n(
  "components-dialogs-remote-path-browser",
  {
    en: {
      enterFolderName: "Enter a folder name.",
      noSlashes: "Folder names can't contain slashes.",
      createFailed: "Couldn't create that folder.",
      readFailed: "Couldn't read this folder.",
      loading: "Loading…",
      emptyFolder: "This folder is empty.",
      projectPathAria: "Project path",
      goToPathAria: "Go to path",
      parentFolderAria: "Go to parent folder",
      driveTitle: "Drive",
      newFolderAria: "New folder",
      editPathAria: "Edit path",
      createNewFolderAria: "Create new folder",
      newFolderNameAria: "New folder name",
      folderNamePlaceholder: "Folder name",
      createFolderAria: "Create folder",
      cancelNewFolderAria: "Cancel new folder",
    },
    "zh-CN": {
      enterFolderName: "请输入文件夹名称。",
      noSlashes: "文件夹名称不能包含斜杠。",
      createFailed: "无法创建该文件夹。",
      readFailed: "无法读取此文件夹。",
      loading: "加载中…",
      emptyFolder: "此文件夹为空。",
      projectPathAria: "项目路径",
      goToPathAria: "跳转至路径",
      parentFolderAria: "返回上级文件夹",
      driveTitle: "磁盘分区",
      newFolderAria: "新建文件夹",
      editPathAria: "编辑路径",
      createNewFolderAria: "创建新文件夹",
      newFolderNameAria: "新文件夹名称",
      folderNamePlaceholder: "文件夹名称",
      createFolderAria: "创建文件夹",
      cancelNewFolderAria: "取消新建文件夹",
    },
    "zh-TW": {
      enterFolderName: "請輸入資料夾名稱。",
      noSlashes: "資料夾名稱不能包含斜線。",
      createFailed: "無法建立該資料夾。",
      readFailed: "無法讀取此資料夾。",
      loading: "載入中…",
      emptyFolder: "此資料夾為空。",
      projectPathAria: "專案路徑",
      goToPathAria: "前往路徑",
      parentFolderAria: "返回上層資料夾",
      driveTitle: "磁碟機",
      newFolderAria: "新增資料夾",
      editPathAria: "編輯路徑",
      createNewFolderAria: "建立新資料夾",
      newFolderNameAria: "新資料夾名稱",
      folderNamePlaceholder: "資料夾名稱",
      createFolderAria: "建立資料夾",
      cancelNewFolderAria: "取消新增資料夾",
    },
  },
);

interface Crumb {
  label: string;
  path: string;
}

export function toBreadcrumb(directory: string): Crumb[] {
  const crumbs: Crumb[] = [];
  let path = normalizeHostPath(directory);
  while (path !== null) {
    crumbs.unshift({
      label: getHostPathBasename(path) || path.replace(/\\$/u, ""),
      path,
    });
    const parent = getHostPathDirname(path);
    if (parent === path) break;
    path = parent;
  }
  return crumbs;
}

export function getFolderNameValidationMessage(
  name: string,
  locale: string = getAppI18nLocale(),
): string | null {
  if (!name || name === "." || name === "..") {
    return remotePathBrowserI18n.translate(locale, "enterFolderName");
  }
  if (/[\\/]/.test(name)) {
    return remotePathBrowserI18n.translate(locale, "noSlashes");
  }
  return null;
}

const DIRECTORY_ENTRY_ROW_HEIGHT_PX = 28;
const DIRECTORY_ENTRY_OVERSCAN_ROWS = 10;

const NO_ENTRIES: HostDirectoryListing["entries"] = [];
const NO_ROOTS: HostDirectoryListing["roots"] = [];

interface RemotePathBrowserProps {
  hostId: string;
  initialPath?: string | null;
  allowCreateFolder: boolean;
  onDirectoryChange: (directory: string | null) => void;
  disabled?: boolean;
}

export function RemotePathBrowser({
  hostId,
  initialPath = null,
  allowCreateFolder,
  onDirectoryChange,
  disabled = false,
}: RemotePathBrowserProps) {
  const { locale, t } = remotePathBrowserI18n.useTranslate();
  const [currentPath, setCurrentPath] = useState<string | null>(initialPath);
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const editInputRef = useRef<HTMLInputElement>(null);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderError, setNewFolderError] = useState<string | null>(null);
  const newFolderInputRef = useRef<HTMLInputElement>(null);
  const isPointerCoarse = usePointerCoarse();
  const queryClient = useQueryClient();
  const { data, isError, error, isPlaceholderData } = useHostDirectory(
    hostId,
    currentPath,
  );

  const directory = data?.directory ?? null;
  const crumbs = directory ? toBreadcrumb(directory) : [];

  const entries = data?.entries ?? NO_ENTRIES;
  const roots = data?.roots ?? NO_ROOTS;
  const scrollRef = useRef<HTMLDivElement>(null);
  const getScrollElement = useCallback(() => scrollRef.current, []);
  const estimateEntrySize = useCallback(
    () => DIRECTORY_ENTRY_ROW_HEIGHT_PX,
    [],
  );
  const getEntryKey = useCallback(
    (index: number) => entries[index]?.path ?? index,
    [entries],
  );
  const {
    virtualItems: entryVirtualItems,
    totalSize: entriesTotalSize,
    measureElement: measureEntryElement,
    scrollToOffset: scrollEntriesToOffset,
  } = useCompilerSafeVirtualizer({
    count: entries.length,
    getScrollElement,
    estimateSize: estimateEntrySize,
    getItemKey: getEntryKey,
    overscan: DIRECTORY_ENTRY_OVERSCAN_ROWS,
  });

  const cancelCreatingFolder = () => {
    setIsCreatingFolder(false);
    setNewFolderError(null);
  };

  const navigateTo = (path: string) => {
    cancelCreatingFolder();
    scrollEntriesToOffset(0);
    setCurrentPath(path);
  };

  const startCreatingFolder = () => {
    if (
      !allowCreateFolder ||
      disabled ||
      createFolder.isPending ||
      !directory ||
      isError ||
      isPlaceholderData
    ) {
      return;
    }
    setNewFolderName("");
    setNewFolderError(null);
    setIsCreatingFolder(true);
  };

  const createFolder = useMutation({
    mutationFn: async ({ parent, name }: { parent: string; name: string }) => {
      const path = joinHostPath({ rootPath: parent, relativePath: name });
      if (path === null) throw new Error("Invalid parent directory.");
      await sdk.files.mkdir({ hostId, path });
      return path;
    },
    onSuccess: async (path, { parent }) => {
      setNewFolderName("");
      navigateTo(path);
      await invalidateHostDirectoryListing({
        queryClient,
        hostId,
        directory: parent,
      });
    },
    onError: (mutationError) => {
      setNewFolderError(
        getMutationErrorMessage({
          error: mutationError,
          fallbackMessage: t("createFailed"),
        }),
      );
    },
  });

  const commitNewFolder = () => {
    if (
      disabled ||
      createFolder.isPending ||
      !directory ||
      isError ||
      isPlaceholderData
    ) {
      return;
    }
    const name = newFolderName.trim();
    const message = getFolderNameValidationMessage(name, locale);
    if (message) {
      setNewFolderError(message);
      return;
    }
    setNewFolderError(null);
    createFolder.mutate({ parent: directory, name });
  };

  useEffect(() => {
    onDirectoryChange(directory);
  }, [directory, onDirectoryChange]);

  useEffect(() => {
    if (isEditing && !isPointerCoarse) editInputRef.current?.focus();
  }, [isEditing, isPointerCoarse]);

  useEffect(() => {
    if (isCreatingFolder && !isPointerCoarse)
      newFolderInputRef.current?.focus();
  }, [isCreatingFolder, isPointerCoarse]);

  const openEditor = () => {
    cancelCreatingFolder();
    setEditValue(directory ?? "");
    setIsEditing(true);
  };

  const commitEditor = () => {
    const normalized = normalizeProjectPathInput(editValue);
    setIsEditing(false);
    if (normalized) navigateTo(normalized);
  };

  const interactionDisabled = disabled || createFolder.isPending;
  const canCreateFolderHere =
    allowCreateFolder &&
    !interactionDisabled &&
    directory !== null &&
    !isError &&
    !isPlaceholderData;

  let body: ReactNode;
  if (isError) {
    body = (
      <EmptyState
        icon="AlertCircle"
        message={getMutationErrorMessage({
          error,
          fallbackMessage: t("readFailed"),
        })}
        messageClassName="text-destructive"
        className="px-2 py-3"
      />
    );
  } else if (!data) {
    body = (
      <EmptyState
        icon="Spinner"
        iconMotion="spin"
        message={t("loading")}
        className="px-2 py-3"
      />
    );
  } else if (entries.length === 0) {
    body = <EmptyState message={t("emptyFolder")} className="px-2 py-3" />;
  } else {
    body = (
      <ul className="relative" style={{ height: entriesTotalSize }}>
        {entryVirtualItems.map((virtualItem) => {
          const entry = entries[virtualItem.index];
          if (!entry) return null;
          if (entry.kind === "file") {
            return (
              <li
                key={entry.path}
                data-index={virtualItem.index}
                ref={measureEntryElement}
                className="absolute left-0 flex w-full items-center gap-2 px-2 py-1 text-sm text-muted-foreground"
                style={{ top: virtualItem.start }}
              >
                <Icon name="File" className="size-4 shrink-0" />
                <span className="min-w-0 truncate" title={entry.name}>
                  {entry.name}
                </span>
              </li>
            );
          }
          return (
            <li
              key={entry.path}
              data-index={virtualItem.index}
              ref={measureEntryElement}
              className="absolute left-0 w-full"
              style={{ top: virtualItem.start }}
            >
              <button
                type="button"
                disabled={interactionDisabled}
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-sm hover:bg-muted disabled:pointer-events-none"
                onClick={() => navigateTo(entry.path)}
              >
                <Icon
                  name="Folder"
                  className="size-4 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 truncate" title={entry.name}>
                  {entry.name}
                </span>
                <Icon
                  name="ChevronRight"
                  className="ml-auto size-4 shrink-0 text-muted-foreground"
                />
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="flex flex-col rounded-md border">
      <div className="flex items-center gap-1 border-b px-1.5 py-1">
        {isEditing ? (
          <>
            <Input
              ref={editInputRef}
              aria-label={t("projectPathAria")}
              className="h-7 flex-1 text-xs"
              value={editValue}
              disabled={disabled}
              placeholder="/path/to/project"
              onChange={(event) => setEditValue(event.target.value)}
              onKeyDown={(event) => {
                if (isNonImeKey(event, "Enter")) {
                  event.preventDefault();
                  commitEditor();
                } else if (isNonImeKey(event, "Escape")) {
                  event.preventDefault();
                  setIsEditing(false);
                }
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 shrink-0"
              aria-label={t("goToPathAria")}
              disabled={disabled}
              onClick={commitEditor}
            >
              <Icon name="Check" />
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 shrink-0"
              aria-label={t("parentFolderAria")}
              disabled={interactionDisabled || !data?.parent}
              onClick={() => {
                if (data?.parent) navigateTo(data.parent);
              }}
            >
              <Icon name="ArrowUp" />
            </Button>
            <div className="flex min-w-0 flex-1 items-center overflow-x-auto whitespace-nowrap text-xs text-muted-foreground">
              {crumbs.map((crumb, index) => (
                <span key={crumb.path} className="flex items-center">
                  {index > 0 ? (
                    <Icon
                      name="ChevronRight"
                      className="size-3 shrink-0 opacity-50"
                    />
                  ) : null}
                  {index === 0 && roots.length > 1 ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        asChild
                        disabled={interactionDisabled}
                      >
                        <button
                          type="button"
                          className={cn(
                            "flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-muted hover:text-foreground",
                            crumbs.length === 1 &&
                              "font-medium text-foreground",
                          )}
                        >
                          {crumb.label}
                          <Icon
                            name="ChevronDown"
                            className="size-3 shrink-0 opacity-50"
                          />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="start"
                        mobileTitle={t("driveTitle")}
                        className="max-h-72 overflow-y-auto"
                      >
                        {roots.map((root) => (
                          <DropdownMenuItem
                            key={root}
                            onSelect={() => navigateTo(root)}
                          >
                            {root}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <button
                      type="button"
                      disabled={interactionDisabled}
                      className={cn(
                        "rounded px-1 py-0.5 hover:bg-muted hover:text-foreground",
                        index === crumbs.length - 1 &&
                          "font-medium text-foreground",
                      )}
                      onClick={() => navigateTo(crumb.path)}
                    >
                      {crumb.label}
                    </button>
                  )}
                </span>
              ))}
            </div>
            {allowCreateFolder ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 shrink-0"
                aria-label={t("newFolderAria")}
                disabled={!canCreateFolderHere}
                onClick={startCreatingFolder}
              >
                <Icon name="FolderPlus" />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 shrink-0"
              aria-label={t("editPathAria")}
              disabled={interactionDisabled}
              onClick={openEditor}
            >
              <Icon name="Edit" />
            </Button>
          </>
        )}
      </div>

      <div
        ref={scrollRef}
        className={cn(
          "h-56 min-h-0 overflow-y-auto px-1.5 py-1",
          isPlaceholderData && "opacity-60",
        )}
      >
        {isCreatingFolder ? (
          <div
            role="group"
            aria-label={t("createNewFolderAria")}
            className="mb-1 flex flex-col gap-1"
          >
            <div className="flex items-center gap-2 px-2">
              <Icon
                name="Folder"
                className="size-4 shrink-0 text-muted-foreground"
              />
              <Input
                ref={newFolderInputRef}
                aria-label={t("newFolderNameAria")}
                className="-ml-1 h-7 min-w-0 flex-1 px-1 text-sm"
                value={newFolderName}
                disabled={interactionDisabled}
                placeholder={t("folderNamePlaceholder")}
                onChange={(event) => {
                  setNewFolderName(event.target.value);
                  setNewFolderError(null);
                }}
                onKeyDown={(event) => {
                  if (isNonImeKey(event, "Enter")) {
                    event.preventDefault();
                    commitNewFolder();
                  } else if (isNonImeKey(event, "Escape")) {
                    event.preventDefault();
                    cancelCreatingFolder();
                  }
                }}
              />
              <div className="flex shrink-0 items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  aria-label={t("createFolderAria")}
                  disabled={interactionDisabled}
                  onClick={commitNewFolder}
                >
                  <ActivityMotion
                    motion="spin"
                    active={createFolder.isPending}
                    icon={createFolder.isPending ? "Spinner" : "Check"}
                  />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  aria-label={t("cancelNewFolderAria")}
                  disabled={interactionDisabled}
                  onClick={cancelCreatingFolder}
                >
                  <Icon name="X" />
                </Button>
              </div>
            </div>
            {newFolderError ? (
              <p role="alert" className="px-2 text-xs text-destructive">
                {newFolderError}
              </p>
            ) : null}
          </div>
        ) : null}
        {body}
      </div>
    </div>
  );
}
