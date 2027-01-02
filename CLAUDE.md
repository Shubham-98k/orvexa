Read and follow all instructions in @AGENTS.md

- Never commit or push directly to `main` or `staging`.
- Fetch with `git fetch origin` and create each work branch from `origin/staging` using `feature/<name>`, `fix/<name>`, or `chore/<name>`. Never base development work on `main`.
- Before each commit, run `git fetch origin && git rebase origin/staging` on the work branch. Use `--autostash` when needed, resolve conflicts, and verify the changes before committing.
- Open work pull requests against `staging` and validate them there. Reserve `main` for reviewed promotions from `staging`.
- Do not commit agent-generated Markdown reference files, feature summaries, implementation notes, or setup guides. Put those details in the PR description or chat. Update existing project instructions when requested.
