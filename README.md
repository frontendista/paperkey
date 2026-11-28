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

Edit `src/App.tsx` to change the starter page. Run `mise exec -- pnpm typecheck` to check types in the app and Vite configuration. The production build also runs this check.

Add interface text to `src/locales/en.json` and `src/locales/cs.json`. Vite bundles both translation files with the app. English is the fallback language.

## Production build

```sh
mise exec -- pnpm build
mise exec -- pnpm preview
```

## Vercel

Import the Git repository into Vercel. The install and build commands use Corepack to run the pnpm version in `package.json`. Vercel serves the static files in `dist/`.
