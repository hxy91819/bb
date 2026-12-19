// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setPreferredLocale } from "@/hooks/useAppLocale";
import { createI18nNamespace, useNamespaceI18n } from "./create-namespace";
import { appI18next } from "./i18next";

describe("i18next async locale chunk failure and recovery", () => {
  afterEach(async () => {
    cleanup();
    appI18next.removeResourceBundle("zh-CN", "retry-recovery-test");
    appI18next.removeResourceBundle("zh-TW", "retry-recovery-test");
    setPreferredLocale("en");
    await appI18next.changeLanguage("en");
  });

  it("falls back cleanly to English when the first locale chunk fetch rejects and recovers on retry", async () => {
    let attempts = 0;
    const zhCnLoader = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("Simulated chunk network failure");
      }
      return {
        default: {
          heading: "恢复成功",
          subtitle: "异步语言包已重新加载",
        },
      };
    });

    const testNamespace = createI18nNamespace(
      "retry-recovery-test",
      {
        heading: "Recovered heading",
        subtitle: "Async bundle reloaded",
      },
      {
        "zh-CN": zhCnLoader,
        "zh-TW": async () => ({
          default: {
            heading: "復原成功",
            subtitle: "非同步語言包已重新載入",
          },
        }),
      },
    );

    function Probe() {
      const { t } = useNamespaceI18n(testNamespace);
      return (
        <div>
          <span data-testid="heading">{t("heading")}</span>
          <span data-testid="subtitle">{t("subtitle")}</span>
        </div>
      );
    }

    await act(async () => {
      setPreferredLocale("zh-CN");
    });

    render(<Probe />);

    await vi.waitFor(() => {
      expect(zhCnLoader).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(appI18next.hasResourceBundle("zh-CN", "retry-recovery-test")).toBe(
      false,
    );
    expect(screen.getByTestId("heading").textContent).toBe("Recovered heading");
    expect(screen.getByTestId("subtitle").textContent).toBe(
      "Async bundle reloaded",
    );

    await act(async () => {
      await testNamespace.loadLocale("zh-CN");
    });

    expect(zhCnLoader).toHaveBeenCalledTimes(2);
    expect(appI18next.hasResourceBundle("zh-CN", "retry-recovery-test")).toBe(
      true,
    );
    expect(screen.getByTestId("heading").textContent).toBe("恢复成功");
    expect(screen.getByTestId("subtitle").textContent).toBe(
      "异步语言包已重新加载",
    );
  });

  it("lazily loads and re-renders a mounted namespace when switching from en to zh-CN", async () => {
    const zhCnLoader = vi.fn(async () => ({
      default: {
        title: "连接编程 Agent",
      },
    }));

    const dynamicNs = createI18nNamespace(
      "dynamic-switch-test",
      {
        title: "Connect a coding agent",
      },
      {
        "zh-CN": zhCnLoader,
        "zh-TW": async () => ({ default: { title: "連接程式設計 Agent" } }),
      },
    );

    function SwitchProbe() {
      const { t } = useNamespaceI18n(dynamicNs);
      return <h1 data-testid="title">{t("title")}</h1>;
    }

    try {
      setPreferredLocale("en");
      render(<SwitchProbe />);
      expect(screen.getByTestId("title").textContent).toBe(
        "Connect a coding agent",
      );
      expect(zhCnLoader).not.toHaveBeenCalled();

      await act(async () => {
        setPreferredLocale("zh-CN");
      });

      await vi.waitFor(() => {
        expect(screen.getByTestId("title").textContent).toBe("连接编程 Agent");
      });
      expect(zhCnLoader).toHaveBeenCalledTimes(1);
    } finally {
      appI18next.removeResourceBundle("zh-CN", "dynamic-switch-test");
      appI18next.removeResourceBundle("zh-TW", "dynamic-switch-test");
    }
  });
});
