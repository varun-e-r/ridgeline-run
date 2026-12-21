# Making a change

1. Start from an up-to-date `main` and make a branch: `git switch -c short-description`.
2. Make the change.
3. Run `npm run check` and `npm run test:e2e`.
4. Push the branch and open a pull request into `main`. GitHub runs the checks again.
5. Merge it, then publish from `main` with `npm run deploy`.

## House rules

- **The game must stay original.** Do not use the names, files or car designs of real brands or other games.
- **Credit everything.** Any picture, model or recording from someone else goes in `public/assets/CREDITS.md` with its source and licence, and the licence must allow it.
- **Paths to assets stay relative** (`assets/...`, not `/assets/...`), because the site lives in a sub-folder.
- **Saved data must keep working.** Players' progress is in the browser's storage under `ridgeline-run.*`. If you change its shape, still read the old one.
- **Comments say why**, in plain words.
