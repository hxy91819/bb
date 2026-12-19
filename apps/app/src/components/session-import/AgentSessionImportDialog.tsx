import { useNavigate } from "react-router-dom";
import type { SessionImportCommitResponse } from "@bb/server-contract";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@bb/shared-ui/dialog";
import {
  closeSessionImportDialog,
  useSessionImportDialogState,
} from "@/lib/session-import-dialog-store";
import { AgentSessionImportBrowser } from "./AgentSessionImportBrowser";

export interface AgentSessionImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialHostId?: string | null;
  initialProviderId?: string | null;
  onImported?: (result: SessionImportCommitResponse) => void;
  allowNavigateToThread?: boolean;
}

export function AgentSessionImportDialog({
  open,
  onOpenChange,
  initialHostId = null,
  initialProviderId = null,
  onImported,
  allowNavigateToThread = true,
}: AgentSessionImportDialogProps) {
  const navigate = useNavigate();

  const handleOpenThread = allowNavigateToThread
    ? (threadId: string) => {
        onOpenChange(false);
        void navigate(`/threads/${threadId}`);
      }
    : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[82vh] max-w-3xl flex-col gap-4 overflow-hidden">
        <DialogHeader>
          <DialogTitle>Import agent conversations</DialogTitle>
          <DialogDescription>
            Bring existing conversations from local CLI agents into bb. Projects
            are matched or created automatically by working directory, and you
            can continue any imported thread seamlessly.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <AgentSessionImportBrowser
            key={`${initialHostId ?? ""}:${initialProviderId ?? ""}`}
            active={open}
            initialHostId={initialHostId}
            initialProviderId={initialProviderId}
            singleProviderMode={initialProviderId !== null}
            onImported={onImported}
            onOpenThread={handleOpenThread}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function GlobalAgentSessionImportDialog() {
  const state = useSessionImportDialogState();
  return (
    <AgentSessionImportDialog
      open={state.open}
      initialHostId={state.initialHostId}
      initialProviderId={state.initialProviderId}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          closeSessionImportDialog();
        }
      }}
    />
  );
}
