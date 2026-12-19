import { useEffect, useRef, useState } from "react";
import type { BbDesktopBrowserApi } from "@bb/desktop-contract";
import {
  DESKTOP_BROWSER_IMPORT_FAILURE_COPY,
  isRetryableDesktopBrowserImportReason,
  type DesktopBrowserImportOutcome,
  type DesktopBrowserImportSource,
} from "@bb/host-daemon-contract";
import { Button } from "@bb/shared-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@bb/shared-ui/dialog";
import { cn } from "@bb/shared-ui/lib/utils";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { BrowserSourceIcon } from "./BrowserSourceIcon";
import {
  canCloseDialog,
  failedDialogStep,
  formatCookieCount,
  initialDialogStep,
  preferredSourceProfileDirectory,
  refreshedDialogStep,
  type BrowserImportDialogStep,
} from "./browser-import-wizard";

export interface BrowserImportDialogProps {
  source: DesktopBrowserImportSource;
  desktopBrowser: BbDesktopBrowserApi;
  onClose: () => void;
  onImported: (
    source: DesktopBrowserImportSource,
    profileName: string,
    outcome: DesktopBrowserImportOutcome & { ok: true },
  ) => void;
}

const TILE_CLASS =
  "flex w-full items-center gap-2.5 rounded-md border px-3 py-2 text-left text-sm transition-colors hover:bg-state-hover";
const TILE_SELECTED_CLASS =
  "border-surface-selected-border bg-surface-selected";
const TILE_IDLE_CLASS = "border-border";

const browserImportDialogI18n = createAppI18n(
  "components-settings-browser-import-dialog",
  {
    en: {
      allowFullDiskTitle: "Allow Full Disk Access for {name}",
      allowFullDiskDesc:
        "{name} keeps its cookies in a protected folder. Turn on Full Disk Access for BB in System Settings → Privacy & Security, then come back. You can turn it off again after the import.",
      fullDiskStillOff:
        "Full Disk Access is still off. macOS may require quitting and reopening BB before the grant applies.",
      cancel: "Cancel",
      openSystemSettings: "Open System Settings",
      iveTurnedItOn: "I've turned it on",
      checkingTitle: "Checking {name}…",
      checkingDesc: "This only takes a moment.",
      importingTitle: "Importing from {name}…",
      importingDesc:
        "Reading and decrypting cookies. macOS may ask for Keychain access.",
      cantImportTitle: "Can't import from {name}",
      close: "Close",
      iveQuitIt: "I've quit it",
      tryAgain: "Try again",
      importFromTitle: "Import from {name}",
      whichProfileDesc:
        "Which profile's cookies should be copied into the BB browser?",
      sourceProfileAria: "Source profile",
      stayClosedNotice:
        "{name} must stay closed during the import. macOS may ask for Keychain access to its encryption key; choose Allow.",
      importWithCount: "Import {count}",
      import: "Import",
      cookieCountSingular: "{count} cookie",
      cookieCountPlural: "{count} cookies",
    },
    "zh-CN": {
      allowFullDiskTitle: "为 {name} 允许完全磁盘访问权限",
      allowFullDiskDesc:
        "{name} 将 Cookie 存储在受保护目录中。请前往“系统设置 → 隐私与安全性”为 BB 开启“完全磁盘访问权限”后再返回；导入完成后可随时关闭。",
      fullDiskStillOff:
        "完全磁盘访问权限仍处于关闭状态。macOS 可能需要完全退出并重新打开 BB 后授权才会生效。",
      cancel: "取消",
      openSystemSettings: "打开系统设置",
      iveTurnedItOn: "我已开启",
      checkingTitle: "正在检查 {name}…",
      checkingDesc: "只需片刻。",
      importingTitle: "正在从 {name} 导入…",
      importingDesc: "正在读取并解密 Cookie，macOS 可能会提示授权访问钥匙串。",
      cantImportTitle: "无法从 {name} 导入",
      close: "关闭",
      iveQuitIt: "我已退出该浏览器",
      tryAgain: "重试",
      importFromTitle: "从 {name} 导入",
      whichProfileDesc: "要将哪个配置文件的 Cookie 复制到 BB 内置浏览器？",
      sourceProfileAria: "源配置文件",
      stayClosedNotice:
        "导入期间请保持 {name} 处于退出状态。若 macOS 请求钥匙串加密密钥访问权限，请选择“允许”。",
      importWithCount: "导入 {count}",
      import: "导入",
      cookieCountSingular: "{count} 个 Cookie",
      cookieCountPlural: "{count} 个 Cookie",
    },
    "zh-TW": {
      allowFullDiskTitle: "為 {name} 允許完全磁碟取用權限",
      allowFullDiskDesc:
        "{name} 將 Cookie 儲存在受保護目錄中。請前往「系統設定 → 隱私權與安全性」為 BB 開啟「完全磁碟取用權限」後再返回；匯入完成後可隨時關閉。",
      fullDiskStillOff:
        "完全磁碟取用權限仍處於關閉狀態。macOS 可能需要完全結束並重新開啟 BB 後授權才會生效。",
      cancel: "取消",
      openSystemSettings: "開啟系統設定",
      iveTurnedItOn: "我已開啟",
      checkingTitle: "正在檢查 {name}…",
      checkingDesc: "只需片刻。",
      importingTitle: "正在從 {name} 匯入…",
      importingDesc: "正在讀取並解密 Cookie，macOS 可能會提示授權存取鑰匙圈。",
      cantImportTitle: "無法從 {name} 匯入",
      close: "關閉",
      iveQuitIt: "我已結束該瀏覽器",
      tryAgain: "重試",
      importFromTitle: "從 {name} 匯入",
      whichProfileDesc: "要將哪個設定檔的 Cookie 複製到 BB 內建瀏覽器？",
      sourceProfileAria: "來源設定檔",
      stayClosedNotice:
        "匯入期間請保持 {name} 處於結束狀態。若 macOS 要求鑰匙圈加密金鑰存取權限，請選擇「允許」。",
      importWithCount: "匯入 {count}",
      import: "匯入",
      cookieCountSingular: "{count} 個 Cookie",
      cookieCountPlural: "{count} 個 Cookie",
    },
  },
);

export function BrowserImportDialog({
  source: initialSource,
  desktopBrowser,
  onClose,
  onImported,
}: BrowserImportDialogProps) {
  const { locale, t } = browserImportDialogI18n.useTranslate();
  const formatLocalizedCookieCount = (count: number) =>
    locale === "en"
      ? formatCookieCount(count)
      : t(count === 1 ? "cookieCountSingular" : "cookieCountPlural", {
          count: count.toLocaleString(locale),
        });
  const [source, setSource] = useState(initialSource);
  const [step, setStep] = useState<BrowserImportDialogStep>(() =>
    initialDialogStep(initialSource),
  );
  const [sourceProfileDirectory, setSourceProfileDirectory] = useState<
    string | null
  >(() => preferredSourceProfileDirectory(null, initialSource));
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const selectedProfile = source.profiles.find(
    (profile) => profile.directory === sourceProfileDirectory,
  );

  const runImport = () => {
    if (
      sourceProfileDirectory === null ||
      selectedProfile === undefined ||
      !desktopBrowser.importCookies
    ) {
      setStep({ step: "blocked", reason: "unknownSourceProfile" });
      return;
    }
    const profileName = selectedProfile.name;
    setStep({ step: "importing" });
    desktopBrowser
      .importCookies({
        sourceId: source.id,
        sourceProfileDirectory,
      })
      .then((outcome) => {
        if (!mounted.current) return;
        if (outcome.ok) {
          onImported(source, profileName, outcome);
          onClose();
          return;
        }
        setStep(failedDialogStep(outcome.reason));
      })
      .catch(() => {
        if (mounted.current) setStep({ step: "blocked", reason: "readFailed" });
      });
  };

  const recheck = () => {
    if (!desktopBrowser.listImportSources) return;
    const previous = step;
    setStep({ step: "checking" });
    desktopBrowser
      .listImportSources()
      .then((result) => {
        if (!mounted.current) return;
        const refreshed = result.sources.find(
          (candidate) => candidate.id === source.id,
        );
        if (refreshed) {
          setSource(refreshed);
          setSourceProfileDirectory((current) =>
            preferredSourceProfileDirectory(current, refreshed),
          );
        }
        setStep(refreshedDialogStep(refreshed, previous));
      })
      .catch(() => {
        if (mounted.current) setStep({ step: "blocked", reason: "readFailed" });
      });
  };

  const closable = canCloseDialog(step);
  const title = (text: string) => (
    <DialogTitle className="flex items-center gap-2.5">
      <BrowserSourceIcon source={source} className="size-5 rounded-[5px]" />
      {text}
    </DialogTitle>
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && closable) onClose();
      }}
    >
      <DialogContent
        hideCloseButton={!closable}
        onEscapeKeyDown={(event) => {
          if (!closable) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (!closable) event.preventDefault();
        }}
      >
        {step.step === "fullDiskAccess" ? (
          <>
            <DialogHeader>
              {title(t("allowFullDiskTitle", { name: source.name }))}
              <DialogDescription>
                {t("allowFullDiskDesc", { name: source.name })}
              </DialogDescription>
            </DialogHeader>
            {step.checked ? (
              <p className="text-xs text-destructive-text">
                {t("fullDiskStillOff")}
              </p>
            ) : null}
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                {t("cancel")}
              </Button>
              {desktopBrowser.openFullDiskAccessSettings ? (
                <Button
                  variant="outline"
                  onClick={() => desktopBrowser.openFullDiskAccessSettings?.()}
                >
                  {t("openSystemSettings")}
                </Button>
              ) : null}
              <Button onClick={recheck}>{t("iveTurnedItOn")}</Button>
            </DialogFooter>
          </>
        ) : step.step === "checking" ? (
          <DialogHeader>
            {title(t("checkingTitle", { name: source.name }))}
            <DialogDescription>{t("checkingDesc")}</DialogDescription>
          </DialogHeader>
        ) : step.step === "importing" ? (
          <DialogHeader>
            {title(t("importingTitle", { name: source.name }))}
            <DialogDescription>{t("importingDesc")}</DialogDescription>
          </DialogHeader>
        ) : step.step === "blocked" ? (
          <>
            <DialogHeader>
              {title(t("cantImportTitle", { name: source.name }))}
              <DialogDescription>
                {DESKTOP_BROWSER_IMPORT_FAILURE_COPY[step.reason]}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                {t("close")}
              </Button>
              {isRetryableDesktopBrowserImportReason(step.reason) ? (
                <Button onClick={recheck}>
                  {step.reason === "browserRunning"
                    ? t("iveQuitIt")
                    : t("tryAgain")}
                </Button>
              ) : null}
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              {title(t("importFromTitle", { name: source.name }))}
              <DialogDescription>{t("whichProfileDesc")}</DialogDescription>
            </DialogHeader>
            <div
              role="radiogroup"
              aria-label={t("sourceProfileAria")}
              className="flex flex-col gap-1.5"
            >
              {source.profiles.map((profile) => {
                const selected = profile.directory === sourceProfileDirectory;
                return (
                  <button
                    key={profile.directory}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={cn(
                      TILE_CLASS,
                      selected ? TILE_SELECTED_CLASS : TILE_IDLE_CLASS,
                    )}
                    onClick={() => setSourceProfileDirectory(profile.directory)}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-3.5 shrink-0 items-center justify-center rounded-full border",
                        selected ? "border-foreground" : "border-border",
                      )}
                    >
                      {selected ? (
                        <span className="size-1.5 rounded-full bg-foreground" />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground">
                        {profile.name}
                      </span>
                      {profile.cookieCount !== undefined ? (
                        <span className="block text-xs text-subtle-foreground">
                          {formatLocalizedCookieCount(profile.cookieCount)}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-subtle-foreground">
              {t("stayClosedNotice", { name: source.name })}
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                {t("cancel")}
              </Button>
              <Button
                onClick={runImport}
                disabled={sourceProfileDirectory === null}
              >
                {selectedProfile?.cookieCount !== undefined
                  ? t("importWithCount", {
                      count: formatLocalizedCookieCount(
                        selectedProfile.cookieCount,
                      ),
                    })
                  : t("import")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
