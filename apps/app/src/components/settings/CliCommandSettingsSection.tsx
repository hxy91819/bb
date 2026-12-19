import type { SystemCliCommandStatus } from "@bb/server-contract";
import { Button } from "@bb/shared-ui/button";
import { createAppI18n, getAppI18nLocale } from "@/lib/i18n/create-namespace";
import {
  SettingsSection,
  SettingsWithControl,
} from "@bb/shared-ui/settings-section";
import { useChangeCliCommand } from "@/hooks/mutations/settings-page-mutations";
import { useCliCommandStatus } from "@/hooks/queries/system-settings-queries";

const CLI_COMMAND_SETTING_LABEL = "bb CLI";

interface CliCommandSettingsSectionContentProps {
  onChange: (change: "install" | "remove") => void;
  pending: boolean;
  status: SystemCliCommandStatus;
}

const cliCommandI18n = createAppI18n(
  "components-settings-cli-command-settings-section",
  {
    en: {
      sectionTitle: "Command line",
      installedBadge: "Installed",
      install: "Install",
      remove: "Remove",
      installAria: "Install {label}",
      removeAria: "Remove {label}",
      installedOnPath:
        "Installed at {path}. You can control bb from any terminal, and so can agents outside bb, such as Claude Code or Codex.",
      installedNotOnPath:
        "Installed at {path}, but its folder is not on your PATH. Add the folder to your PATH to use bb outside bb.",
      notInstalled:
        "Install the bb CLI for use outside bb. You can control bb from any terminal, and so can agents outside bb, such as Claude Code or Codex. Threads in bb already have it.",
      shadowedNpm: "Already installed for use outside bb at {path}, by npm.",
      shadowedMachine:
        "The bb machine on this computer added a bb at {path} that can run an older bb. Install replaces it with this one.",
      shadowedOther:
        "Another bb at {path} comes first on your PATH. Remove it to install this one.",
    },
    "zh-CN": {
      sectionTitle: "命令行工具",
      installedBadge: "已安装",
      install: "安装",
      remove: "卸载",
      installAria: "安装 {label}",
      removeAria: "卸载 {label}",
      installedOnPath:
        "已安装至 {path}。你可以在任何终端控制 bb，Claude Code、Codex 等外部智能体也可以直接调用。",
      installedNotOnPath:
        "已安装至 {path}，但其目录不在 PATH 环境变量中。请将该目录加入 PATH 以便在外部终端使用 bb。",
      notInstalled:
        "安装供外部终端使用的 bb CLI，让你和 Claude Code、Codex 等外部智能体都能在任何终端控制 bb（bb 内部会话已自带该命令）。",
      shadowedNpm: "已通过 npm 安装在 {path}，可在外部直接使用。",
      shadowedMachine:
        "此电脑上的 bb 机器在 {path} 添加了可能指向旧版本的 bb，点击“安装”将其替换为当前版本。",
      shadowedOther:
        "PATH 中位于更前位置的 {path} 存在另一个 bb，请先将其移除后再安装当前版本。",
    },
    "zh-TW": {
      sectionTitle: "命令列工具",
      installedBadge: "已安裝",
      install: "安裝",
      remove: "移除",
      installAria: "安裝 {label}",
      removeAria: "移除 {label}",
      installedOnPath:
        "已安裝至 {path}。你可以在任何終端機控制 bb，Claude Code、Codex 等外部代理也可以直接呼叫。",
      installedNotOnPath:
        "已安裝至 {path}，但其資料夾不在 PATH 環境變數中。請將該資料夾加入 PATH 以便在外部終端機使用 bb。",
      notInstalled:
        "安裝供外部終端機使用的 bb CLI，讓你與 Claude Code、Codex 等外部代理都能在任何終端機控制 bb（bb 內部對話已內建此命令）。",
      shadowedNpm: "已透過 npm 安裝於 {path}，可在外部直接使用。",
      shadowedMachine:
        "此電腦上的 bb 節點在 {path} 新增了可能指向舊版的 bb，點擊「安裝」將其替換為目前版本。",
      shadowedOther:
        "PATH 中順位較前的 {path} 存在另一個 bb，請先將其移除後再安裝目前版本。",
    },
  },
);

export function describeCliCommandStatus(
  status: SystemCliCommandStatus,
  locale: string = getAppI18nLocale(),
): string {
  if (status.installedPath !== null) {
    return status.onPath
      ? cliCommandI18n.translate(locale, "installedOnPath", {
          path: status.installedPath,
        })
      : cliCommandI18n.translate(locale, "installedNotOnPath", {
          path: status.installedPath,
        });
  }
  if (status.shadowedBy === null) {
    return cliCommandI18n.translate(locale, "notInstalled");
  }
  if (status.shadowedBy.source === "npm") {
    return cliCommandI18n.translate(locale, "shadowedNpm", {
      path: status.shadowedBy.path,
    });
  }
  if (status.shadowedBy.source === "machine") {
    return cliCommandI18n.translate(locale, "shadowedMachine", {
      path: status.shadowedBy.path,
    });
  }
  return cliCommandI18n.translate(locale, "shadowedOther", {
    path: status.shadowedBy.path,
  });
}

export function CliCommandSettingsSectionContent({
  onChange,
  pending,
  status,
}: CliCommandSettingsSectionContentProps) {
  const { locale, t } = cliCommandI18n.useTranslate();
  const installed = status.installedPath !== null;
  return (
    <SettingsSection anchor="Command line" title={t("sectionTitle")}>
      <SettingsWithControl
        anchor={CLI_COMMAND_SETTING_LABEL}
        controlPlacement="trailing"
        label={CLI_COMMAND_SETTING_LABEL}
        {...(installed ? { labelBadge: t("installedBadge") } : {})}
        description={describeCliCommandStatus(status, locale)}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={
            pending ||
            (!installed &&
              status.shadowedBy !== null &&
              status.shadowedBy.source !== "machine")
          }
          onClick={() => onChange(installed ? "remove" : "install")}
          aria-label={t(installed ? "removeAria" : "installAria", {
            label: CLI_COMMAND_SETTING_LABEL,
          })}
        >
          {installed ? t("remove") : t("install")}
        </Button>
      </SettingsWithControl>
    </SettingsSection>
  );
}

export function CliCommandSettingsSection() {
  const statusQuery = useCliCommandStatus();
  const changeCliCommand = useChangeCliCommand();
  const status = statusQuery.data;
  if (status === undefined || !status.supported) {
    return null;
  }

  return (
    <CliCommandSettingsSectionContent
      status={status}
      pending={changeCliCommand.isPending || statusQuery.isRefetching}
      onChange={(change) =>
        changeCliCommand.mutate(change, {
          onSettled: () => {
            void statusQuery.refetch();
          },
        })
      }
    />
  );
}
