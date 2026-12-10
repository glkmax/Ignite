## What this changes

<!-- For a new provider: its name and repository, and the issue it closes (Closes #123), if any. -->

## Provider checklist

<!-- Delete this section if the pull request doesn't touch resources/providers/providers.json. -->

- [ ] The repository and its releases are public, and `asset` matches the release file.
- [ ] The `id` is new, lowercase, and won't change.
- [ ] Scripts ship in the port's release; they exit 0 on success and don't wait for input.
- [ ] Admin steps are separate and `optional` when the port works without them.
- [ ] `pnpm test` passes.
- [ ] Tested in Ignite: install, update (older version → newest), every play button, remove.
- [ ] `description` and `label`s in English (and pt-BR if possible).
