import {
  getInstalledPlugin,
  getPluginSourceInstall,
  listInstalledPlugins,
  resolveInstalledPluginRelease,
  type DbConnection,
  type InstalledPluginRow,
  type UpsertInstalledPluginInput,
} from "@bb/db";

export type PluginReleaseSelection = ReturnType<
  typeof createPluginReleaseSelection
>;

export function createPluginReleaseSelection(db: DbConnection) {
  const adopted = new Map<
    string,
    { sourceId: string; release: UpsertInstalledPluginInput }
  >();
  function resolve(row: InstalledPluginRow) {
    const selected = adopted.get(row.id);
    if (
      !selected ||
      row.sourceKind === "builtin" ||
      getPluginSourceInstall(db, row.id)?.sourceId !== selected.sourceId
    )
      return row;
    return resolveInstalledPluginRelease(row, selected.release);
  }
  return {
    adopt(sourceId: string, release: UpsertInstalledPluginInput) {
      adopted.set(release.id, { sourceId, release });
    },
    get(id: string) {
      const row = getInstalledPlugin(db, id);
      return row && resolve(row);
    },
    list() {
      return listInstalledPlugins(db).map(resolve);
    },
  };
}
