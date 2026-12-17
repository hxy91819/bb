export const migrations = [
  `CREATE TABLE bookmarks (id TEXT PRIMARY KEY, threadId TEXT NOT NULL, messageSeq INTEGER NOT NULL, projectId TEXT NOT NULL, projectName TEXT NOT NULL, threadTitle TEXT NOT NULL, text TEXT NOT NULL, note TEXT NOT NULL, createdAt TEXT NOT NULL)`,
  `CREATE INDEX bookmarks_recent ON bookmarks(createdAt DESC, id DESC)`,
  `CREATE INDEX bookmarks_project ON bookmarks(projectId, createdAt DESC, id DESC)`,
];
