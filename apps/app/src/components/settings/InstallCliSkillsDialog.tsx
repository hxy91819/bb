import { useMemo, useState } from "react";
import type { Host } from "@bb/domain";
import type { CliSkillMachineStatus } from "@bb/server-contract";
import { Button } from "@bb/shared-ui/button";
import { Checkbox } from "@bb/shared-ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@bb/shared-ui/dialog";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { MachineStatusDot } from "@/components/machines/MachineStatusDot";

interface InstallCliSkillsDialogContentProps {
  hosts: readonly Host[];
  onCancel: () => void;
  onInstall: (hostIds: string[]) => void;
  pending: boolean;
  statusByHostId: ReadonlyMap<string, CliSkillMachineStatus>;
}

const installCliSkillsI18n = createAppI18n(
  "components-settings-install-cli-skills-dialog",
  {
    en: {
      installed: "Installed",
      outdated: "Out of date",
      missing: "Not installed",
      disconnected: "Disconnected",
      title: "Install bb CLI skills",
      multiDesc:
        "Choose the machines to install them onto. Each one gets the skills in ~/.agents/skills and ~/.claude/skills, replacing any copy already there.",
      singleDesc:
        "The skills go in ~/.agents/skills and ~/.claude/skills on {host}, replacing any copy already there.",
      selectedMachineFallback: "the selected machine",
      cancel: "Cancel",
      installing: "Installing…",
      install: "Install",
    },
    "zh-CN": {
      installed: "已安装",
      outdated: "需更新",
      missing: "未安装",
      disconnected: "未连接",
      title: "安装 bb CLI 技能",
      multiDesc:
        "选择要安装技能的设备。所选设备会将技能写入 ~/.agents/skills 与 ~/.claude/skills，并覆盖已有同名副本。",
      singleDesc:
        "技能将安装到 {host} 的 ~/.agents/skills 与 ~/.claude/skills 目录中，并覆盖已有同名副本。",
      selectedMachineFallback: "所选设备",
      cancel: "取消",
      installing: "正在安装…",
      install: "安装",
    },
    "zh-TW": {
      installed: "已安裝",
      outdated: "需更新",
      missing: "未安裝",
      disconnected: "未連線",
      title: "安裝 bb CLI 技能",
      multiDesc:
        "選擇要安裝技能的裝置。所選裝置會將技能寫入 ~/.agents/skills 與 ~/.claude/skills，並覆蓋既有同名副本。",
      singleDesc:
        "技能將安裝至 {host} 的 ~/.agents/skills 與 ~/.claude/skills 目錄中，並覆蓋既有同名副本。",
      selectedMachineFallback: "所選裝置",
      cancel: "取消",
      installing: "正在安裝…",
      install: "安裝",
    },
  },
);

function isConnected(host: Host): boolean {
  return host.status === "connected";
}

function machineStatusLabel(args: {
  connected: boolean;
  status: CliSkillMachineStatus | undefined;
  t: ReturnType<typeof installCliSkillsI18n.useTranslate>["t"];
}): string | null {
  if (!args.connected) return args.t("disconnected");
  if (args.status === undefined || args.status === "unknown") return null;
  return args.t(args.status);
}

function InstallCliSkillsDialogContent({
  hosts,
  onCancel,
  onInstall,
  pending,
  statusByHostId,
}: InstallCliSkillsDialogContentProps) {
  const { t } = installCliSkillsI18n.useTranslate();
  const connectedHostIds = useMemo(
    () => hosts.filter(isConnected).map((host) => host.id),
    [hosts],
  );
  const [selectedHostIds, setSelectedHostIds] =
    useState<readonly string[]>(connectedHostIds);
  const choosable = hosts.length > 1;
  const selected = choosable
    ? selectedHostIds.filter((hostId) => connectedHostIds.includes(hostId))
    : connectedHostIds;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>
          {choosable
            ? t("multiDesc")
            : t("singleDesc", {
                host: hosts[0]?.name ?? t("selectedMachineFallback"),
              })}
        </DialogDescription>
      </DialogHeader>

      {choosable ? (
        <div className="flex flex-col gap-1 py-1">
          {hosts.map((host) => {
            const connected = isConnected(host);
            const statusLabel = machineStatusLabel({
              connected,
              status: statusByHostId.get(host.id),
              t,
            });
            return (
              <label
                key={host.id}
                className="flex items-center gap-2.5 rounded-md px-1 py-2 text-sm has-[:disabled]:opacity-60"
              >
                <Checkbox
                  checked={selected.includes(host.id)}
                  disabled={!connected || pending}
                  onCheckedChange={(checked) =>
                    setSelectedHostIds((current) =>
                      checked === true
                        ? [...current, host.id]
                        : current.filter((hostId) => hostId !== host.id),
                    )
                  }
                  aria-label={host.name}
                />
                <MachineStatusDot connected={connected} />
                <span className="min-w-0 truncate">{host.name}</span>
                {statusLabel === null ? null : (
                  <span className="ml-auto shrink-0 text-xs text-subtle-foreground">
                    {statusLabel}
                  </span>
                )}
              </label>
            );
          })}
        </div>
      ) : null}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onCancel}
        >
          {t("cancel")}
        </Button>
        <Button
          type="button"
          disabled={pending || selected.length === 0}
          onClick={() => onInstall([...selected])}
        >
          {pending ? t("installing") : t("install")}
        </Button>
      </DialogFooter>
    </>
  );
}

interface InstallCliSkillsDialogProps extends InstallCliSkillsDialogContentProps {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

export function InstallCliSkillsDialog({
  onOpenChange,
  open,
  ...contentProps
}: InstallCliSkillsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open ? <InstallCliSkillsDialogContent {...contentProps} /> : null}
      </DialogContent>
    </Dialog>
  );
}
