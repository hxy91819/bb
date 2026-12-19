import {
  ConfirmDeleteDialog,
  ConfirmDeleteDialogContent,
} from "@bb/shared-ui/confirm-delete-dialog";
import { createAppI18n } from "@/lib/i18n/create-namespace";

export interface ProjectDeleteDialogTarget {
  id: string;
  name: string;
}

export interface ProjectDeleteDialogProps {
  target: ProjectDeleteDialogTarget | null;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: (projectId: string) => void;
}

const projectDeleteI18n = createAppI18n(
  "components-dialogs-project-delete-dialog",
  {
    en: {
      title: "Remove project?",
      description:
        'Remove "{name}" and all of its threads? This cannot be undone.',
      confirm: "Remove project",
    },
    "zh-CN": {
      title: "移除项目？",
      description: "确定移除“{name}”及其所有会话？此操作不可撤销。",
      confirm: "移除项目",
    },
    "zh-TW": {
      title: "移除專案？",
      description: "確定移除「{name}」及其所有對話？此操作無法復原。",
      confirm: "移除專案",
    },
  },
);

export function ProjectDeleteDialog({
  target,
  pending,
  onOpenChange,
  onDelete,
}: ProjectDeleteDialogProps) {
  return (
    <ConfirmDeleteDialog open={target !== null} onOpenChange={onOpenChange}>
      {target ? (
        <ProjectDeleteDialogContent
          target={target}
          pending={pending}
          onDelete={onDelete}
        />
      ) : null}
    </ConfirmDeleteDialog>
  );
}

interface ProjectDeleteDialogContentProps {
  target: ProjectDeleteDialogTarget;
  pending: boolean;
  onDelete: (projectId: string) => void;
}

export function ProjectDeleteDialogContent({
  target,
  pending,
  onDelete,
}: ProjectDeleteDialogContentProps) {
  const { t } = projectDeleteI18n.useTranslate();
  return (
    <ConfirmDeleteDialogContent
      title={t("title")}
      description={t("description", { name: target.name })}
      confirmLabel={t("confirm")}
      pending={pending}
      onConfirm={() => onDelete(target.id)}
    />
  );
}
