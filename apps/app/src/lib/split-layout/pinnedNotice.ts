import { appToast } from "@/components/ui/app-toast";

export function notifyAllPanesPinned(): void {
  appToast.message("All split panes are pinned", {
    description: "Unpin or close a pane to open another view.",
  });
}
