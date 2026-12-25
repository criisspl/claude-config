# Worktrees and branches

## Branches

- One branch per change, with a PR to `main`. Name: `feature/<topic>` or `bugfix/<topic>`.
- Small commits, in the imperative, with Conventional Commits (`feat(...)`, `fix(...)`, `docs(...)`).
- Never: direct push to `main`, committing secrets or `.env`, `push --force`.

## Worktrees

A worktree is an isolated copy of the repo in another folder and another branch. It keeps a long task, or an agent working in parallel, from stepping on what you do in the main folder.

- A task that changes code and needs a branch + PR is done in its own worktree.
- Inside a worktree, always work there; don't go back to the main repo.
- Don't use bare `git stash`: the stack is shared between worktrees. A temporary WIP commit is better.

## Cleanup when finished

When the PR is open (or merged) and the task closed:

1. Check there are no unpushed commits or unsaved changes.
2. From the main repo (not from inside the worktree): `git worktree remove <path>` **without** `--force`.
3. `git worktree prune`.

If there are uncommitted or unpushed changes, delete nothing: warn about what would be lost. Never clean up before opening the PR.

This repo's git safety hooks (`git-safety`) cover the rest of the dangerous operations.
