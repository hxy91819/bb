# Keep bb focused on individual development workspaces

bb supports a developer using their own workspace locally or remotely. Serving the UI from a Linux host does not establish isolation between developers sharing that host. Previous experience with shared deployments also raised concerns about SQLite contention as usage grows.

We will keep Team outside the distribution and avoid expanding the core around shared-instance membership, ownership or activity reporting. This keeps the product close to upstream while we welcome multiple contributors to the project.

Review existing extension points individually. Preserve published migration history, user data and independent consumers. Reconsider shared-instance collaboration only if a concrete need justifies its isolation, storage and maintenance costs.
