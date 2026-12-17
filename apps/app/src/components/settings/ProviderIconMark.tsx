import type { ComponentType } from "react";
import type { ProviderInfo } from "@bb/domain";
import { getProviderIconTintStyle } from "@/lib/provider-icon";
import { useProviderIconColor } from "@/lib/provider-icon-color-preference";

interface ProviderIconMarkProps {
  provider: Pick<ProviderInfo, "id" | "strings">;
  icon: ComponentType<{ className?: string }>;
  className?: string;
}

export function ProviderIconMark({
  provider,
  icon: Mark,
  className,
}: ProviderIconMarkProps) {
  const iconColorMode = useProviderIconColor();
  const tintStyle =
    iconColorMode === "monochrome"
      ? undefined
      : getProviderIconTintStyle(provider);
  if (tintStyle === undefined) {
    return <Mark className={className} />;
  }
  return (
    <span
      className="contents bb-provider-tint"
      style={tintStyle}
      data-provider-icon-tint={provider.id}
    >
      <Mark className={className} />
    </span>
  );
}
