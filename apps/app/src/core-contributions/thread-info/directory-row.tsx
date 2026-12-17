import { useCallback } from "react";
import { toast } from "sonner";
import type { ExperimentalThreadInfoProps } from "@get-bb/plugin-sdk";
import {
  experimental_copyToClipboard as copyToClipboard,
  experimental_DetailRow as DetailRow,
  experimental_useEnvironment as useEnvironment,
} from "@get-bb/plugin-sdk/app";
import {
  CopyableInlineLabelView,
  useCopiedFeedback,
} from "@bb/shared-ui/copy-button";
import { createSharedTranslator } from "@bb/shared-ui/lib/document-locale";
import { formatHomePathForDisplay } from "@bb/shared-ui/lib/utils";
import { useFittedPathMiddle } from "@bb/shared-ui/truncate-path-middle";

function measureCopyIconWidth(container: HTMLElement): number {
  const label = container.querySelector("button");
  const icon = label?.querySelector("svg");
  if (!label || !icon) return 0;
  const gap = Number.parseFloat(getComputedStyle(label).columnGap);
  return icon.getBoundingClientRect().width + (Number.isNaN(gap) ? 0 : gap);
}

const directoryRowI18n = createSharedTranslator({
  en: {
    directoryCopied: "Directory copied",
    failedToCopyDirectory: "Failed to copy directory",
    directory: "Directory",
    copyDirectory: "Copy directory",
  },
  "zh-CN": {
    directoryCopied: "目录已复制",
    failedToCopyDirectory: "复制目录失败",
    directory: "目录",
    copyDirectory: "复制目录",
  },
  "zh-TW": {
    directoryCopied: "目錄已複製",
    failedToCopyDirectory: "複製目錄失敗",
    directory: "目錄",
    copyDirectory: "複製目錄",
  },
});

function DirectoryValue({ path }: { path: string }) {
  const { t } = directoryRowI18n.useTranslate();
  const { containerRef, fitted } = useFittedPathMiddle<HTMLDivElement>(
    formatHomePathForDisplay(path),
    measureCopyIconWidth,
  );
  const { copied, markCopied } = useCopiedFeedback();
  const copy = useCallback(async () => {
    if (copied) return;
    if (await copyToClipboard({ text: path })) {
      toast.success(t("directoryCopied"));
      markCopied();
    } else {
      toast.error(t("failedToCopyDirectory"));
    }
  }, [copied, markCopied, path, t]);
  return (
    <DetailRow icon="FolderOpen" label={t("directory")}>
      <div ref={containerRef} className="min-w-0">
        <CopyableInlineLabelView
          text={path}
          label={t("copyDirectory")}
          title={path}
          copied={copied}
          onCopy={() => {
            void copy();
          }}
        >
          <span className="text-muted-foreground">{fitted}</span>
        </CopyableInlineLabelView>
      </div>
    </DetailRow>
  );
}

export default function DirectoryRow({
  environment: threadEnvironment,
}: ExperimentalThreadInfoProps) {
  const { environment } = useEnvironment(threadEnvironment?.id ?? "");
  if (environment?.path == null) return null;
  return <DirectoryValue path={environment.path} />;
}
