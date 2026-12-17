import { useMemo } from "react";
import type { ExperimentalSidebarNavigationPlacement } from "@get-bb/plugin-sdk";
import {
  pickLocaleValue,
  useDocumentLocale,
} from "@bb/shared-ui/lib/document-locale";
import type { SidebarVisibilityItem } from "@bb/shared-ui/sidebar-visibility-customize";
import { SidebarVisibilityCustomize } from "./SidebarVisibilityControls";
import {
  SidebarNavigationIcon,
  useSidebarNavigationModel,
} from "./SidebarNavigationModel";

export function SidebarNavigationCustomize({
  title,
  placement,
  onClose,
}: {
  title: string;
  placement: ExperimentalSidebarNavigationPlacement;
  onClose: (restoreFocus: boolean) => void;
}) {
  const locale = useDocumentLocale();
  const model = useSidebarNavigationModel();
  const items = useMemo<SidebarVisibilityItem[]>(
    () =>
      model.state.items
        .filter(
          (item) => placement === "list" || item.action.kind !== "new-thread",
        )
        .map((item) => ({
          id: item.id,
          title: item.label,
          icon: <SidebarNavigationIcon icon={item.icon} />,
          ...(item.isDisabled ? { disabled: true } : {}),
        })),
    [model.state.items, placement],
  );
  const { arrangement } = model;
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      data-testid="plugin-nav-sidebar-items"
      data-sidebar-navigation-customize-mode="true"
    >
      <SidebarVisibilityCustomize
        title={title}
        listLabel={pickLocaleValue(locale, {
          en: "Sidebar navigation",
          "zh-CN": "侧边栏导航",
          "zh-TW": "側邊欄導覽",
        })}
        variant="compact"
        items={items}
        visibleIds={arrangement.visibleKeys}
        onDone={() => onClose(true)}
        onReorder={arrangement.moveAny}
        onVisibleChange={arrangement.setVisible}
      />
    </div>
  );
}
