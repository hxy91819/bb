import { rewriteLocalhostLinkHref } from "@bb/client-core";
import { createAppI18n, getAppI18nLocale } from "@/lib/i18n/create-namespace";

const EXAMPLE_HREF = "http://localhost:3000/";

const localhostRewriteI18n = createAppI18n(
  "lib-localhost-link-rewrite-description",
  {
    en: {
      description:
        "When enabled, localhost URLs are rewritten to use the same host or IP address you use to open BB. For example: {from} → {to}",
    },
    "zh-CN": {
      description:
        "启用后，localhost 链接会自动重写为你访问 BB 时使用的主机名或 IP 地址。例如：{from} → {to}",
    },
    "zh-TW": {
      description:
        "啟用後，localhost 連結會自動改寫為你開啟 BB 時使用的主機名稱或 IP 位址。例如：{from} → {to}",
    },
  },
);

export function localhostLinkRewriteDescription(
  currentHostname: string | undefined,
  locale: string = getAppI18nLocale(),
): string | null {
  if (currentHostname === undefined) {
    return null;
  }

  const rewrittenHref = rewriteLocalhostLinkHref({
    currentHostname,
    enabled: true,
    href: EXAMPLE_HREF,
  });
  if (rewrittenHref === undefined || rewrittenHref === EXAMPLE_HREF) {
    return null;
  }

  return localhostRewriteI18n.translate(locale, "description", {
    from: EXAMPLE_HREF,
    to: rewrittenHref,
  });
}
