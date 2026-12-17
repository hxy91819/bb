# Share review rules and let maintainers choose where to run them

Open contributions need consistent checks without requiring access to a particular maintainer's environment. CI handles reproducible checks including lint, and breaking the stable plugin contract blocks merging. A maintainer triggers a local agent domain review before merge and publishes the evidence under their identity, without requiring another human approval or dedicated bot status.

Keep the review skills and comparison tool in the repository. Maintainers choose how to invoke them. Automated upstream analysis runs independently and never imports changes.
