import { matchPath } from "react-router-dom";
import {
  createSharedTranslator,
  getDocumentLocale,
  type SharedUiLocale,
} from "@bb/shared-ui/lib/document-locale";
import {
  getPluginsRoutePath,
  PLUGIN_DETAIL_ROUTE_PATH,
  SETTINGS_PLUGINS_ROUTE_PATH,
  isPluginsRoutePath,
} from "@/lib/route-paths";

const toolsNavI18n = createSharedTranslator({
  en: {
    plugins: "Plugins",
    createAPlugin: "Create a plugin",
    installed: "Installed",
    browse: "Browse",
    pluginFallback: "Plugin",
    browsePlugins: "Browse plugins",
    installedPlugins: "Installed plugins",
  },
  "zh-CN": {
    plugins: "插件",
    createAPlugin: "创建插件",
    installed: "已安装",
    browse: "浏览",
    pluginFallback: "插件",
    browsePlugins: "浏览插件",
    installedPlugins: "已安装插件",
  },
  "zh-TW": {
    plugins: "外掛",
    createAPlugin: "建立外掛",
    installed: "已安裝",
    browse: "瀏覽",
    pluginFallback: "外掛",
    browsePlugins: "瀏覽外掛",
    installedPlugins: "已安裝外掛",
  },
});

const PLUGINS_SECTION = { label: "Plugins", to: getPluginsRoutePath() };
const INSTALLED_VIEW = "installed";

export function getInstalledPluginsCollectionRoutePath(): string {
  return SETTINGS_PLUGINS_ROUTE_PATH;
}

interface ToolsBreadcrumbSegment {
  label: string;
  to?: string;
}

function resolvePluginCreateBreadcrumbs(
  pathname: string,
  search: string,
  locale: SharedUiLocale = getDocumentLocale(),
): ToolsBreadcrumbSegment[] | null {
  if (
    pathname !== PLUGINS_SECTION.to ||
    new URLSearchParams(search).get("view") !== "create"
  ) {
    return null;
  }
  return [
    {
      label: toolsNavI18n.translate(locale, "plugins"),
      to: getPluginsRoutePath(),
    },
    { label: toolsNavI18n.translate(locale, "createAPlugin") },
  ];
}

function routeResourceLabel(value: string | undefined, fallback: string) {
  if (!value) return fallback;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {}
  const segments = decoded.split("/").filter(Boolean);
  return segments.at(-1) ?? fallback;
}

export function resolveToolsBreadcrumbs(
  pathname: string,
  search = "",
  resourceLabel?: string | null,
): ToolsBreadcrumbSegment[] | null {
  const locale = getDocumentLocale();
  const view = new URLSearchParams(search).get("view");
  const pluginCreateBreadcrumbs = resolvePluginCreateBreadcrumbs(
    pathname,
    search,
    locale,
  );
  if (pluginCreateBreadcrumbs !== null) {
    return pluginCreateBreadcrumbs;
  }
  const localizedSectionCrumb: ToolsBreadcrumbSegment = {
    label: toolsNavI18n.translate(locale, "plugins"),
    to: PLUGINS_SECTION.to,
  };
  const installedLabel = toolsNavI18n.translate(locale, "installed");
  const browseLabel = toolsNavI18n.translate(locale, "browse");
  if (pathname === PLUGINS_SECTION.to) {
    return [
      localizedSectionCrumb,
      { label: view === INSTALLED_VIEW ? installedLabel : browseLabel },
    ];
  }
  const match = matchPath(PLUGIN_DETAIL_ROUTE_PATH, pathname);
  if (!match) return null;
  const collection =
    view === INSTALLED_VIEW
      ? {
          label: installedLabel,
          to: getInstalledPluginsCollectionRoutePath(),
        }
      : { label: browseLabel, to: getPluginsRoutePath() };
  return [
    localizedSectionCrumb,
    collection,
    {
      label:
        resourceLabel ??
        routeResourceLabel(
          match.params.pluginId,
          toolsNavI18n.translate(locale, "pluginFallback"),
        ),
    },
  ];
}

interface ResourcePageDefinition {
  id: "plugins-browse" | "plugins-installed";
  label: string;
  to: string;
}

export const PLUGIN_PAGES: readonly ResourcePageDefinition[] = [
  {
    id: "plugins-browse",
    label: "Browse plugins",
    to: PLUGINS_SECTION.to,
  },
  {
    id: "plugins-installed",
    label: "Installed plugins",
    to: `${PLUGINS_SECTION.to}?view=${INSTALLED_VIEW}`,
  },
];

export function getPluginPages(
  locale: SharedUiLocale = getDocumentLocale(),
): readonly ResourcePageDefinition[] {
  return [
    {
      id: "plugins-browse",
      label: toolsNavI18n.translate(locale, "browsePlugins"),
      to: PLUGINS_SECTION.to,
    },
    {
      id: "plugins-installed",
      label: toolsNavI18n.translate(locale, "installedPlugins"),
      to: `${PLUGINS_SECTION.to}?view=${INSTALLED_VIEW}`,
    },
  ];
}

export function resolveToolsActivePage(
  _pathname: string,
  search = "",
): ResourcePageDefinition["id"] {
  return new URLSearchParams(search).get("view") === INSTALLED_VIEW
    ? "plugins-installed"
    : "plugins-browse";
}

type ResourceWorkspaceHeaderMeta =
  | { kind: "section-title"; title: string }
  | { kind: "breadcrumbs"; breadcrumbs: ToolsBreadcrumbSegment[] };

export function resolvePluginsWorkspaceHeaderMeta(
  pathname: string,
  search = "",
): ResourceWorkspaceHeaderMeta | null {
  if (!isPluginsRoutePath(pathname)) return null;
  const locale = getDocumentLocale();
  const pluginCreateBreadcrumbs = resolvePluginCreateBreadcrumbs(
    pathname,
    search,
    locale,
  );
  if (pluginCreateBreadcrumbs !== null) {
    return { kind: "breadcrumbs", breadcrumbs: pluginCreateBreadcrumbs };
  }
  return {
    kind: "section-title",
    title: toolsNavI18n.translate(locale, "plugins"),
  };
}
