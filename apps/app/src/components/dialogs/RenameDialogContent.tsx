import { capitalize } from "@bb/thread-view";
import { useId, useState, type FormEvent, type RefObject } from "react";
import { Button } from "@bb/shared-ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@bb/shared-ui/dialog";
import { Input } from "@bb/shared-ui/input";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { useNameValidation } from "@bb/shared-ui/rename-dialog";

interface RenameDialogContentProps {
  entityLabel: string;
  initialName: string;
  pending: boolean;
  autoCapitalize: "words" | "sentences";
  onRename: (name: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}

const renameDialogI18n = createAppI18n(
  "components-dialogs-rename-dialog-content",
  {
    en: {
      emptyError: "{entityCap} name cannot be empty.",
      title: "Rename {entity}",
      description: "Choose a new name for this {entity}.",
      inputAria: "{entityCap} name",
      submit: "Rename {entity}",
      entityProject: "project",
      entityMachine: "machine",
      entityThread: "thread",
      entitySection: "section",
    },
    "zh-CN": {
      emptyError: "{entityCap}名称不能为空。",
      title: "重命名{entity}",
      description: "为此{entity}输入新名称。",
      inputAria: "{entityCap}名称",
      submit: "重命名{entity}",
      entityProject: "项目",
      entityMachine: "机器",
      entityThread: "会话",
      entitySection: "分组",
    },
    "zh-TW": {
      emptyError: "{entityCap}名稱不能為空。",
      title: "重新命名{entity}",
      description: "為此{entity}輸入新名稱。",
      inputAria: "{entityCap}名稱",
      submit: "重新命名{entity}",
      entityProject: "專案",
      entityMachine: "電腦",
      entityThread: "對話",
      entitySection: "分組",
    },
  },
);

function localizeEntity(entityLabel: string, locale: string): string {
  if (locale === "en") return entityLabel;
  switch (entityLabel.toLowerCase()) {
    case "project":
      return renameDialogI18n.translate(locale, "entityProject");
    case "machine":
      return renameDialogI18n.translate(locale, "entityMachine");
    case "thread":
      return renameDialogI18n.translate(locale, "entityThread");
    case "section":
      return renameDialogI18n.translate(locale, "entitySection");
    default:
      return entityLabel;
  }
}

export function RenameDialogContent({
  entityLabel,
  initialName,
  pending,
  autoCapitalize,
  onRename,
  inputRef,
}: RenameDialogContentProps) {
  const { locale, t } = renameDialogI18n.useTranslate();
  const inputId = useId();
  const [nextName, setNextName] = useState(initialName);
  const localizedEntity = localizeEntity(entityLabel, locale);
  const entityCap =
    locale === "en" ? capitalize(localizedEntity) : localizedEntity;
  const { validationMessage, validate, clearMessage } = useNameValidation({
    emptyMessage: t("emptyError", { entityCap }),
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;

    const trimmedName = validate(nextName);
    if (trimmedName === null) return;

    onRename(trimmedName);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("title", { entity: localizedEntity })}</DialogTitle>
        <DialogDescription>
          {t("description", { entity: localizedEntity })}
        </DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="space-y-2">
          <Input
            ref={inputRef}
            id={inputId}
            aria-label={t("inputAria", { entityCap })}
            value={nextName}
            autoCapitalize={autoCapitalize}
            autoCorrect="off"
            spellCheck={false}
            disabled={pending}
            onChange={(event) => {
              setNextName(event.target.value);
              clearMessage();
            }}
          />
          {validationMessage ? (
            <p className="text-sm text-destructive">{validationMessage}</p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="submit" disabled={pending}>
            {t("submit", { entity: localizedEntity })}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
