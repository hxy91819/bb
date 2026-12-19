// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Thread } from "@bb/domain";
import { createPluginCatalogTranslator } from "@bb/domain/plugin-i18n";
import { Dialog, DialogContent } from "@bb/shared-ui/dialog";
import { ThreadArchiveDialogContent } from "@/components/dialogs/ThreadArchiveDialog";
import {
  PALETTE_COMMAND_LABELS_NS,
  PALETTE_GROUPS_NS,
  localizeAppCommandGroupLabel,
  localizeAppCommandLabel,
} from "@/lib/command-palette/palette-i18n";
import { useNamespaceI18n } from "@/lib/i18n/create-namespace";
import { appI18next } from "@/lib/i18n/i18next";
import { onboardingI18n } from "@/lib/i18n/onboarding-messages";
import {
  localizeReasoningDisplayLabel,
  localizeServiceTierLabel,
} from "@/lib/reasoning-labels";
import { setPreferredLocale } from "@/hooks/useAppLocale";

function OnboardingProbe() {
  const { t } = useNamespaceI18n(onboardingI18n);
  return (
    <div>
      <span data-testid="translated">{t("step.agent.title")}</span>
      <span data-testid="fallback">{t("button.continue")}</span>
    </div>
  );
}

describe("adding a 4th locale (ja) without editing business components", () => {
  afterEach(async () => {
    cleanup();
    for (const ns of [
      "onboarding",
      "command-palette",
      PALETTE_GROUPS_NS,
      PALETTE_COMMAND_LABELS_NS,
      "reasoning-labels",
      "child-thread-copy",
      "thread-archive-dialog",
    ]) {
      appI18next.removeResourceBundle("ja", ns);
    }
    setPreferredLocale("en");
    await appI18next.changeLanguage("en");
  });

  it("renders Japanese copy across Core i18next namespaces and dialogs, falling back to English for omitted keys", async () => {
    appI18next.addResourceBundle(
      "ja",
      "onboarding",
      {
        "step.agent.title": "コーディングエージェントを接続",
      },
      true,
      true,
    );
    appI18next.addResourceBundle(
      "ja",
      "command-palette",
      {
        openThreadN: "{index} 番目のスレッドを開く",
      },
      true,
      true,
    );
    appI18next.addResourceBundle(
      "ja",
      PALETTE_GROUPS_NS,
      {
        Threads: "スレッド",
      },
      true,
      true,
    );
    appI18next.addResourceBundle(
      "ja",
      PALETTE_COMMAND_LABELS_NS,
      {
        "thread.new": "新しいスレッド",
      },
      true,
      true,
    );
    appI18next.addResourceBundle(
      "ja",
      "reasoning-labels",
      {
        off: "オフ",
        high: "高",
        tierFast: "高速",
      },
      true,
      true,
    );
    appI18next.addResourceBundle(
      "ja",
      "child-thread-copy",
      {
        countPlural: "{count} 件の子スレッド",
      },
      true,
      true,
    );
    appI18next.addResourceBundle(
      "ja",
      "thread-archive-dialog",
      {
        archiveOneTitle: "スレッドをアーカイブしますか？",
        childThreadsSingle: "{childThreads} も一緒にアーカイブされます。",
        archive: "アーカイブ",
      },
      true,
      true,
    );

    await act(async () => {
      await appI18next.changeLanguage("ja");
    });

    render(<OnboardingProbe />);
    expect(screen.getByTestId("translated").textContent).toBe(
      "コーディングエージェントを接続",
    );
    expect(screen.getByTestId("fallback").textContent).toBe("Continue");

    expect(localizeAppCommandGroupLabel("Threads", "ja")).toBe("スレッド");
    expect(localizeAppCommandGroupLabel("Browser", "ja")).toBe("Browser");
    expect(localizeAppCommandLabel("thread.new", "New thread", "ja")).toBe(
      "新しいスレッド",
    );
    expect(
      localizeAppCommandLabel("thread.jump.3", "Open thread 3", "ja"),
    ).toBe("3 番目のスレッドを開く");
    expect(
      localizeAppCommandLabel("window.reload", "Reload window", "ja"),
    ).toBe("Reload window");

    expect(localizeReasoningDisplayLabel("none", "Off", "ja")).toBe("オフ");
    expect(localizeReasoningDisplayLabel("high", "High", "ja")).toBe("高");
    expect(localizeReasoningDisplayLabel("low", "Low", "ja")).toBe("Low");
    expect(localizeServiceTierLabel("fast", "Fast", "ja")).toBe("高速");
    expect(localizeServiceTierLabel("ultrafast", "Ultrafast", "ja")).toBe(
      "Ultrafast",
    );

    cleanup();
    render(
      <Dialog open>
        <DialogContent>
          <ThreadArchiveDialogContent
            target={{
              threads: [{ id: "t1" } as Thread],
              childThreadCount: 2,
              stopsRunningWork: false,
            }}
            pending={false}
            onOpenChange={() => {}}
            onArchive={() => {}}
          />
        </DialogContent>
      </Dialog>,
    );

    expect(screen.getByText("スレッドをアーカイブしますか？")).toBeTruthy();
    expect(screen.getByText("2 件の子スレッド")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "アーカイブ" })).toBeTruthy();
  });

  it("supports a 4th locale (ja-JP -> ja -> en) inside plugin L3 catalogs without host changes", () => {
    const pluginTranslator = createPluginCatalogTranslator({
      en: {
        title: "Automations",
        empty: "No automations yet",
      },
      "zh-CN": {
        title: "自动化",
        empty: "暂无自动化",
      },
      ja: {
        title: "オートメーション",
      },
    });

    expect(pluginTranslator.tFor("ja-JP", "title")).toBe("オートメーション");
    expect(pluginTranslator.tFor("ja-JP", "empty")).toBe("No automations yet");
  });
});
