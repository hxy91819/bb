import type { CSSProperties } from "react";
import type { TimelineRowPresentation } from "@bb/server-contract";
import { type IconName } from "@bb/shared-ui/icon";
import { createThemeTintStyle } from "@/lib/theme-tint";

export function presentationIconName(
  presentation: { icon: TimelineRowPresentation["icon"] } | undefined,
): IconName | undefined {
  return presentation?.icon.glyph;
}

export function presentationTintStyle(
  presentation:
    | { tint?: TimelineRowPresentation["tint"] | null | undefined }
    | undefined,
): CSSProperties | undefined {
  return createThemeTintStyle(presentation?.tint);
}
