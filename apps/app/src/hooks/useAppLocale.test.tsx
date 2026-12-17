// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultAppSettings, type AppLocalePreference } from "@bb/domain";
import {
  LOCALE_STORAGE_KEY,
  getLocalePreference,
  resetAppLocalePendingWriteForTest,
  setPreferredLocale,
  useAppLocaleSync,
  useUpdateAppLocale,
} from "./useAppLocale";

const mockState = vi.hoisted(() => ({
  serverLocale: undefined as AppLocalePreference | undefined,
  mutate: vi.fn(),
}));

vi.mock("@/hooks/queries/system-queries", () => ({
  useSystemConfig: () => ({
    data:
      mockState.serverLocale === undefined
        ? undefined
        : {
            generalSettings: {
              ...defaultAppSettings,
              locale: mockState.serverLocale,
            },
          },
  }),
}));

vi.mock("@/hooks/mutations/settings-mutations", () => ({
  useUpdateGeneralSettings: () => ({
    mutate: mockState.mutate,
  }),
}));

function Probe() {
  useAppLocaleSync();
  const updateLocale = useUpdateAppLocale();
  return (
    <button type="button" onClick={() => updateLocale("zh-CN")}>
      Switch to Chinese
    </button>
  );
}

afterEach(() => {
  cleanup();
  mockState.serverLocale = undefined;
  mockState.mutate.mockReset();
  resetAppLocalePendingWriteForTest();
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  setPreferredLocale("system");
});

describe("useAppLocale cold-load sync", () => {
  it("flushes a locale change made before system config resolves without clobbering it", () => {
    const queryClient = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch to Chinese" }));
    expect(getLocalePreference()).toBe("zh-CN");
    expect(mockState.mutate).not.toHaveBeenCalled();

    mockState.serverLocale = "system";
    act(() => {
      rerender(
        <QueryClientProvider client={queryClient}>
          <Probe />
        </QueryClientProvider>,
      );
    });

    expect(getLocalePreference()).toBe("zh-CN");
    expect(mockState.mutate).toHaveBeenCalledTimes(1);
    expect(mockState.mutate).toHaveBeenCalledWith({ locale: "zh-CN" });

    act(() => {
      rerender(
        <QueryClientProvider client={queryClient}>
          <Probe />
        </QueryClientProvider>,
      );
    });
    expect(getLocalePreference()).toBe("zh-CN");

    mockState.serverLocale = "zh-TW";
    act(() => {
      rerender(
        <QueryClientProvider client={queryClient}>
          <Probe />
        </QueryClientProvider>,
      );
    });
    expect(getLocalePreference()).toBe("zh-TW");
  });
});
