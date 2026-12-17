CREATE TABLE _bb_migrations (id INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL, statement_hash TEXT);
CREATE TABLE bookmarks (id TEXT PRIMARY KEY, threadId TEXT NOT NULL, messageSeq INTEGER NOT NULL, projectId TEXT NOT NULL, projectName TEXT NOT NULL, threadTitle TEXT NOT NULL, text TEXT NOT NULL, note TEXT NOT NULL, createdAt TEXT NOT NULL);
INSERT INTO _bb_migrations VALUES (0, 1, '22552fc3d66758a254be0ec85bc6aa6773e52ceb67bdabd1f0a21f882c13d159');
CREATE INDEX bookmarks_recent ON bookmarks(createdAt DESC, id DESC);
INSERT INTO _bb_migrations VALUES (1, 1, '587383c44e23b052fb3539764dd70f11e53cd9900e193dc16ef3fff772bf8afd');
CREATE INDEX bookmarks_project ON bookmarks(projectId, createdAt DESC, id DESC);
INSERT INTO _bb_migrations VALUES (2, 1, '3b0006036c4bde1baf9f7bbae464a79f9be393a3b8cb74755101cff2e7e5fc8f');
INSERT INTO bookmarks VALUES ('saved','thread',23,'p','Project','Thread','Selection','Keep me','2026-01-01');
