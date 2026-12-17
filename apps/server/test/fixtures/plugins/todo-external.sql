CREATE TABLE _bb_migrations (id INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL, statement_hash TEXT);
CREATE TABLE todo_items (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      bucket TEXT NOT NULL CHECK (bucket IN ('inbox', 'focus', 'later', 'waiting')),
      notes TEXT NOT NULL DEFAULT '',
      next_step TEXT NOT NULL DEFAULT '',
      proposal_reason TEXT,
      completed_at TEXT,
      sort_order REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
INSERT INTO _bb_migrations VALUES (0, 1, '48261fa8bc28b2ff998740f06bf0423c62982e2b7616e26e78a3f6adc017f3dc');
CREATE INDEX todo_items_open_bucket ON todo_items(completed_at, bucket, sort_order, seq);
INSERT INTO _bb_migrations VALUES (1, 1, 'e250d5a7bee68ae64ce12572cfc2110fd15f371531def1eaebd64ca5dae545c6');
CREATE TABLE todo_threads (
      item_seq INTEGER NOT NULL,
      thread_id TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      linked_at TEXT NOT NULL,
      PRIMARY KEY (item_seq, thread_id)
    );
INSERT INTO _bb_migrations VALUES (2, 1, '8af0665a7a4ecbe664b56b78bfa8a493f201bdba58402880179fc43973e42765');
CREATE INDEX todo_threads_thread ON todo_threads(thread_id);
INSERT INTO _bb_migrations VALUES (3, 1, '2cdb0e5a67052e9212163a2a79ce6e8ccc4bf9687d0caf7d6a2ca298b3c46c7a');
CREATE TABLE todo_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_seq INTEGER NOT NULL,
      text TEXT NOT NULL,
      thread_id TEXT,
      created_at TEXT NOT NULL
    );
INSERT INTO _bb_migrations VALUES (4, 1, 'cb86be844ce7e78ca21890f0dbe9f615f636cba7d852166bed7b6208f0e3dd6f');
CREATE INDEX todo_logs_item ON todo_logs(item_seq, id DESC);
INSERT INTO _bb_migrations VALUES (5, 1, 'db20c82f05efab5fc7cc92d5710ea566a7073182c96fb69e83eeb7c73bc8aee1');
CREATE TABLE IF NOT EXISTS todo_list_meta (
      list_name TEXT PRIMARY KEY,
      color TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
INSERT INTO _bb_migrations VALUES (6, 1, 'f3bad2c297bfc6ae023c70fd3cf99d12a92693af91d7ada8346c9a914fd851c4');
CREATE TABLE IF NOT EXISTS todo_revisions (
      rev INTEGER PRIMARY KEY AUTOINCREMENT,
      item_seq INTEGER NOT NULL,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      summary TEXT NOT NULL,
      before_snapshot TEXT,
      after_snapshot TEXT,
      undone_at TEXT,
      created_at TEXT NOT NULL
    );
INSERT INTO _bb_migrations VALUES (7, 1, '17dc7c6a2eb8baa41e233012dae6f671b8481b2114191beeaa66ecebcecd2288');
CREATE INDEX IF NOT EXISTS todo_revisions_item ON todo_revisions(item_seq, rev DESC);
INSERT INTO _bb_migrations VALUES (8, 1, 'fd8c5ae86e5f71df4446fef478811363754eaabb76b9af2e7c92f30ed7d07d38');
CREATE TABLE IF NOT EXISTS todo_suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_seq INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('complete', 'update')),
      patch_json TEXT NOT NULL,
      reason TEXT NOT NULL,
      evidence_threads_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'dismissed')),
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );
INSERT INTO _bb_migrations VALUES (9, 1, '9ec3785456a12a2bb0f908ed99fa3a74c70cf96bdcf05dce321fdb14c9e09478');
CREATE INDEX IF NOT EXISTS todo_suggestions_pending ON todo_suggestions(status, item_seq, kind);
INSERT INTO _bb_migrations VALUES (10, 1, '71baedff207c1e4b8ba6e06b7b4c1d800a11db00c24030b266eb512dba2d0d8b');
ALTER TABLE todo_items ADD COLUMN list_name TEXT NOT NULL DEFAULT '';
ALTER TABLE todo_items ADD COLUMN section_name TEXT NOT NULL DEFAULT '';
ALTER TABLE todo_items ADD COLUMN deleted_at TEXT;
INSERT INTO todo_items (seq,title,bucket,notes,created_at,updated_at) VALUES (7,'Plan','focus','Keep me','2026-01-01','2026-01-01');
