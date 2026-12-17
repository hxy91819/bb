import type { Thread } from "@bb/domain";
import {
  ConfirmDeleteDialog,
  ConfirmDeleteDialogContent,
} from "@bb/shared-ui/confirm-delete-dialog";
import { createSharedTranslator } from "@bb/shared-ui/lib/document-locale";
import { formatChildThreadCount } from "@/lib/child-thread-copy";

const threadDeleteDialogI18n = createSharedTranslator({
  en: {
    deleteOneTitle: "Delete thread?",
    deleteManyTitle: "Delete {count} threads?",
    deleteOneConfirm: "Delete thread",
    deleteManyConfirm: "Delete {count} threads",
    cannotUndo: "This action cannot be undone.",
  },
  "zh-CN": {
    deleteOneTitle: "删除会话？",
    deleteManyTitle: "删除 {count} 个会话？",
    deleteOneConfirm: "删除会话",
    deleteManyConfirm: "删除 {count} 个会话",
    cannotUndo: "此操作无法撤销。",
  },
  "zh-TW": {
    deleteOneTitle: "刪除對話？",
    deleteManyTitle: "刪除 {count} 個對話？",
    deleteOneConfirm: "刪除對話",
    deleteManyConfirm: "刪除 {count} 個對話",
    cannotUndo: "此操作無法復原。",
  },
});

export interface ThreadDeleteDialogTarget {
  threads: readonly Thread[];
  childThreadCount?: number;
}

export interface ThreadDeleteDialogProps<
  Target extends ThreadDeleteDialogTarget,
> {
  target: Target | null;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: (target: Target) => void;
}

export function ThreadDeleteDialog<Target extends ThreadDeleteDialogTarget>({
  target,
  pending,
  onOpenChange,
  onDelete,
}: ThreadDeleteDialogProps<Target>) {
  return (
    <ConfirmDeleteDialog open={target !== null} onOpenChange={onOpenChange}>
      {target ? (
        <ThreadDeleteDialogContent
          target={target}
          pending={pending}
          onOpenChange={onOpenChange}
          onDelete={onDelete}
        />
      ) : null}
    </ConfirmDeleteDialog>
  );
}

interface ThreadDeleteDialogContentProps<
  Target extends ThreadDeleteDialogTarget,
> {
  target: Target;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: (target: Target) => void;
}

export function ThreadDeleteDialogContent<
  Target extends ThreadDeleteDialogTarget,
>({
  target,
  pending,
  onOpenChange,
  onDelete,
}: ThreadDeleteDialogContentProps<Target>) {
  const { locale, t } = threadDeleteDialogI18n.useTranslate();
  const single = target.threads.length === 1;
  const count = target.threads.length;

  return (
    <ConfirmDeleteDialogContent
      title={single ? t("deleteOneTitle") : t("deleteManyTitle", { count })}
      description={
        <>
          {target.childThreadCount ? (
            locale === "zh-CN" ? (
              <>
                其下{" "}
                <span className="font-semibold">
                  {formatChildThreadCount(target.childThreadCount, locale)}
                </span>{" "}
                也将一并删除。{" "}
              </>
            ) : locale === "zh-TW" ? (
              <>
                其下{" "}
                <span className="font-semibold">
                  {formatChildThreadCount(target.childThreadCount, locale)}
                </span>{" "}
                也將一併刪除。{" "}
              </>
            ) : (
              <>
                {single ? "Its" : "Their"}{" "}
                <span className="font-semibold">
                  {formatChildThreadCount(target.childThreadCount, locale)}
                </span>{" "}
                will be deleted too.{" "}
              </>
            )
          ) : null}
          {t("cannotUndo")}
        </>
      }
      confirmLabel={
        single ? t("deleteOneConfirm") : t("deleteManyConfirm", { count })
      }
      pending={pending}
      onConfirm={() => onDelete(target)}
      onCancel={() => onOpenChange(false)}
    />
  );
}
