import type { ProviderIconColorPreference } from "@bb/domain";
import { Button } from "@bb/shared-ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@bb/shared-ui/dropdown-menu";
import { Icon } from "@bb/shared-ui/icon";
import { SettingsWithControl } from "@bb/shared-ui/settings-section";
import { cn } from "@bb/shared-ui/lib/utils";
import { useAtom } from "jotai";
import { COARSE_POINTER_ICON_SIZE_CLASS } from "@bb/shared-ui/coarse-pointer-sizing";
import { providerIconColorAtom } from "@/lib/provider-icon-color-preference";
import {
  SETTINGS_DROPDOWN_CONTENT_CLASS,
  SETTINGS_DROPDOWN_TRIGGER_CLASS,
} from "./settings-dropdown";

const PROVIDER_ICON_COLOR_LABEL = "Provider icons";

const PROVIDER_ICON_COLOR_OPTIONS: readonly {
  value: ProviderIconColorPreference;
  label: string;
}[] = [
  { value: "color", label: "Color" },
  { value: "monochrome", label: "Monochrome" },
];

const PROVIDER_ICON_COLOR_LABELS: Record<ProviderIconColorPreference, string> =
  {
    color: "Color",
    monochrome: "Monochrome",
  };

export function ProviderIconColorSetting() {
  const [mode, setMode] = useAtom(providerIconColorAtom);

  return (
    <SettingsWithControl
      label={PROVIDER_ICON_COLOR_LABEL}
      description="Show provider logos in brand colors or monochrome."
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className={SETTINGS_DROPDOWN_TRIGGER_CLASS}
            aria-label={PROVIDER_ICON_COLOR_LABEL}
          >
            <span className="min-w-0 truncate">
              {PROVIDER_ICON_COLOR_LABELS[mode]}
            </span>
            <Icon
              name="ChevronDown"
              className="size-3.5 text-muted-foreground"
            />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className={SETTINGS_DROPDOWN_CONTENT_CLASS}
        >
          {PROVIDER_ICON_COLOR_OPTIONS.map((option) => (
            <DropdownMenuItem
              key={option.value}
              onSelect={() => setMode(option.value)}
            >
              {option.label}
              <Icon
                name="Check"
                className={cn(
                  "ml-auto",
                  mode !== option.value && "opacity-0",
                  COARSE_POINTER_ICON_SIZE_CLASS,
                )}
              />
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </SettingsWithControl>
  );
}
