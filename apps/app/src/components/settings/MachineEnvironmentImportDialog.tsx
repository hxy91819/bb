import { useState } from "react";
import { Button } from "@bb/shared-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@bb/shared-ui/dialog";
import { Textarea } from "@bb/shared-ui/textarea";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { parseEnvFile, type ParsedEnvEntry } from "@/lib/parse-env-file";

const envImportDialogI18n = createAppI18n(
  "components-settings-machine-environment-import-dialog",
  {
    en: {
      title: "Import from .env",
      description:
        "Paste the contents of a .env file. Existing variables with the same name are replaced; nothing is saved until you save the section.",
      contentsAria: "Environment file contents",
      commentsIgnored: "Comments and blank lines are ignored.",
      oneVariableFound: "1 variable found.",
      manyVariablesFound: "{count} variables found.",
      cancel: "Cancel",
      import: "Import",
    },
    "zh-CN": {
      title: "从 .env 导入",
      description:
        "粘贴 .env 文件内容。同名现有变量将被替换；点击本节“保存”前不会实际写入。",
      contentsAria: "环境变量文件内容",
      commentsIgnored: "注释与空行会自动忽略。",
      oneVariableFound: "已识别 1 个变量。",
      manyVariablesFound: "已识别 {count} 个变量。",
      cancel: "取消",
      import: "导入",
    },
    "zh-TW": {
      title: "從 .env 匯入",
      description:
        "貼上 .env 檔案內容。同名既有變數將被取代；點擊本區「儲存」前不會實際寫入。",
      contentsAria: "環境變數檔案內容",
      commentsIgnored: "註解與空白行會自動忽略。",
      oneVariableFound: "已辨識 1 個變數。",
      manyVariablesFound: "已辨識 {count} 個變數。",
      cancel: "取消",
      import: "匯入",
    },
  },
);

export function MachineEnvironmentImportDialog({
  open,
  onOpenChange,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (entries: readonly ParsedEnvEntry[]) => void;
}) {
  const { t } = envImportDialogI18n.useTranslate();
  const [text, setText] = useState("");
  const parsed = parseEnvFile(text);
  const close = () => {
    setText("");
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <Textarea
          className="min-h-48 font-mono text-xs"
          aria-label={t("contentsAria")}
          placeholder={"DATABASE_URL=postgres://…\nSENTRY_DSN=https://…"}
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <p className="text-xs text-subtle-foreground" role="status">
          {text.trim() === ""
            ? t("commentsIgnored")
            : parsed.entries.length === 1
              ? t("oneVariableFound")
              : t("manyVariablesFound", { count: parsed.entries.length })}
        </p>
        {parsed.errors.length > 0 && (
          <ul role="alert" className="space-y-1 text-xs text-destructive-text">
            {parsed.errors.slice(0, 5).map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={close}>
            {t("cancel")}
          </Button>
          <Button
            size="sm"
            disabled={parsed.entries.length === 0 || parsed.errors.length > 0}
            onClick={() => {
              onImport(parsed.entries);
              close();
            }}
          >
            {t("import")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
