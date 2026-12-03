---
name: submodule-sync
description: Inspect, update or commit the hub's submodule pointers. Use when asked for the status of the services, to pull the latest commits of the submodules, to commit work done inside submodules, or to "update/bump the submodules" in the hub.
argument-hint: "[status | pull [submodule...] | commit [submodule...]]"
---

# Submodule sync

Mode: `$ARGUMENTS` (default: `status`). With no submodule names, act on every submodule that has something to do.

## status

```sh
node .claude/hooks/submodule-status.cjs
git submodule summary             # commits between the hub's pointer and each checkout
```

Report per submodule: branch or detached HEAD, uncommitted files, unpushed commits, and whether the checkout differs from the hub's pointer. Run `git -C <sub> fetch` first only if the user wants remote state too.

## pull

Bring submodules up to the tip of their remote branch:

1. Refuse to touch a submodule with uncommitted changes. List those and ask.
2. `git -C <sub> fetch`, then show what would come in: `git -C <sub> log --oneline HEAD..@{u}`.
3. Update. If it is on a branch: `git -C <sub> merge --ff-only @{u}`. If it is on a detached HEAD: ask which branch to check out before moving it.
4. Show the resulting pointer changes with `git diff --submodule=log`. Don't commit them unless asked (see `commit`).

## commit

Commit work in the submodules, then record the new pointers in the hub. Only when the user asked to commit.

1. For each submodule with changes:
   - Show `git -C <sub> status` and `git -C <sub> diff --stat`. If the submodule is on a detached HEAD, create or switch to a branch first and ask for its name if it isn't obvious.
   - Commit inside the submodule with a message that describes that service's change. Follow the submodule's own commit style (`git -C <sub> log --oneline -10`).
2. **Push before bumping.** A hub commit that points to an unpushed submodule commit breaks `git submodule update` for everyone else. Ask to push each submodule (`git -C <sub> push`, or `push -u origin <branch>` for a new branch). If the user declines, say that the hub pointer commit will reference local-only commits, and ask whether to go on.
3. In the hub: `git add <sub> ...` (only the submodule paths, plus hub files that belong to the same change), and check with `git diff --cached --submodule=log`.
4. Hub commit message: say what changed in the services, not just "update submodules". Example: `Update sales and UI with paginated supplier search`. The recent history uses messages such as `Update latest changes from API gateway`. Keep that imperative style.
5. Don't push the hub unless asked.
