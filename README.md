# Backup Code Printer

A client-side React starter written in TypeScript. Vite builds the app as static files.

## Local development

Mise pins the Node.js and pnpm versions in `mise.toml`. All direct and transitive dependencies must be at least seven days old.

```sh
mise trust
mise install
mise exec -- pnpm install --frozen-lockfile
mise exec -- pnpm dev
```

Run `mise exec -- pnpm typecheck` to check types in the app, browser tests, and configuration files. The production build also runs this check.

## End-to-end tests

After you install the project dependencies, install the Chromium headless shell once.

```sh
mise exec -- pnpm exec playwright install --only-shell chromium
```

Run the browser tests with `mise exec -- pnpm test:e2e`. Playwright starts and stops Vite on port 4174. Add tests in `tests/e2e/`.

## Project structure

The app uses the feature-folder pattern from [Bulletproof React](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md).

| Path | Purpose |
| --- | --- |
| `src/main.tsx` | Start React and load the global styles and translations. |
| `src/app/` | Assemble the app in `App.tsx` and define global styles in `styles.css`. |
| `src/features/<feature>/` | Keep each feature's components, logic, and types together. Put backup code features in `backup-codes/`. |
| `src/components/ui/` | Keep reusable controls, such as buttons and dialogs. |
| `src/components/layout/` | Keep shared page layouts, such as headers and page containers. |
| `src/components/i18n/` | Keep language controls, such as `LanguageSelector.tsx`. |
| `src/lib/i18n/` | Configure localization. Add interface text to `locales/en.json` and `locales/cs.json`. English is the fallback. |
| `tests/e2e/` | Keep end-to-end tests for user workflows. |

Put components used by one feature in that feature's `components/` directory. For example, a backup code editor belongs in `src/features/backup-codes/components/`.

## Motion

For a gesture that can reverse, import `motion` from `motion/react` and set `transition={{ type: 'spring' }}` on the animated component. Keep keyboard actions instant. The app sets `reducedMotion="user"` in `src/main.tsx` so Motion skips transform and layout animations when the user requests reduced motion.

## Production build

```sh
mise exec -- pnpm build
mise exec -- pnpm preview
```

## Vercel

Import the Git repository into Vercel. The install and build commands use Corepack to run the pnpm version in `package.json`. Vercel serves the static files in `dist/`.
