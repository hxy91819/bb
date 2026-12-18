import type { CSSProperties } from "react";
import { isPresentationTintColor } from "@bb/domain";

export interface ThemeTint {
  readonly light: string;
  readonly dark: string;
}

export type ThemeTintStyle = CSSProperties & {
  "--bb-tint-light"?: string;
  "--bb-tint-dark"?: string;
};

export function createThemeTintStyle(
  tint: ThemeTint | null | undefined,
): ThemeTintStyle | undefined {
  if (
    tint === undefined ||
    tint === null ||
    !isPresentationTintColor(tint.light) ||
    !isPresentationTintColor(tint.dark)
  ) {
    return undefined;
  }
  return {
    "--bb-tint-light": tint.light.trim(),
    "--bb-tint-dark": tint.dark.trim(),
  };
}

export function hasThemeTintStyle(
  style: CSSProperties | undefined,
): style is ThemeTintStyle {
  return (
    style !== undefined &&
    "--bb-tint-light" in style &&
    typeof style["--bb-tint-light"] === "string"
  );
}
