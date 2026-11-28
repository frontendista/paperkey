# Backup Code Printer

A client-side React starter. Vite builds the app as static files.

## Local development

Use Node.js 24 and npm 11.13 or later. The repository requires a minimum package release age of seven days for direct and transitive dependencies.

```sh
npm ci
npm run dev
```

Edit `src/App.jsx` to change the starter page.

## Production build

```sh
npm run build
npm run preview
```

## Vercel

Import the Git repository into Vercel. The project uses the Vite preset, installs with `npm ci`, builds with `npm run build`, and serves the files in `dist/`.
