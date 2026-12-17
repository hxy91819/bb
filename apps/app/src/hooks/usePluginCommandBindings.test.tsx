// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { usePluginCommandBindings } from "./usePluginCommandBindings";

vi.mock("@/hooks/queries/system-queries", () => ({
  useSystemConfig: () => ({
    data: {
      defaultKeybindings: [
        {
          command: "terminal.find",
          desktopOnly: false,
          shortcut: {
            key: "f",
            mod: true,
            shift: true,
            alt: false,
            meta: false,
            control: false,
          },
          when: {
            all: ["mainSurface", "terminalFocus"],
            none: ["modalOpen", "macPlatform"],
          },
        },
      ],
    },
  }),
}));
it.each(["Linux", "Win32"])(
  "keeps conversation search outside the terminal on %s",
  (platform) => {
    const spy = vi
      .spyOn(navigator, "platform", "get")
      .mockReturnValue(platform);
    try {
      const { result, unmount } = renderHook(() => usePluginCommandBindings());
      const find = result.current.keybindings.find(
        (item) => item.command === "plugin:thread-search/find",
      );
      expect(find?.shortcut).toMatchObject({
        mod: true,
        shift: true,
        key: "f",
      });
      expect(find?.when.none).toContain("terminalFocus");
      unmount();
    } finally {
      spy.mockRestore();
    }
  },
);
