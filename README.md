# Backup Code Printer

Paperkey makes a printable recovery sheet for multiple accounts. It runs in the browser. Vite builds static files that include the fonts, PDF reader, and PDF writer.

## Make a sheet

1. Type a service name or domain to search the built-in suggestions, or open the list with the arrow beside **Service name**. Choose a suggestion or enter your own name. Add an account identifier, such as an email address, to distinguish accounts at the same service.
2. Paste one code per line, or select **Upload file** to import a TXT file or a PDF with selectable text. Review the codes and select **Add account**. Repeat for each account.
3. Check the preview. Select **Print** or use the browser print shortcut. To download the PDF, select the arrow beside **Print**, then **Download PDF**. The A4 sheet has a box for each code. Mark it with a pen after use.
4. Select the trash button, **Clear session**, to remove the draft and accounts from this browser. Keep the printed sheet and any downloaded PDF in a safe place.

The language selector in the header shows a flag and the current language name (**English** or **Čeština**). Your selection applies to the editor and the sheet. The browser remembers your selection.

TXT and PDF files can be up to 5 MiB. PDF import supports up to 100 pages and 500,000 extracted characters. Enter codes from scans manually. Unlock password-protected PDFs before import.

The workspace starts in dark mode. Use the sun or moon button in the header to switch themes. The browser remembers the choice. Both themes use white paper for the preview, PDF, and print.

## Session recovery

You can check the save status under the information button, **Session privacy**. Once the session is saved, you can reload the page or close the tab and return to the same address in the same browser profile. The saved data includes unfinished edits. Open tabs at the same address share the session.

If the sheet contains codes, closing or reloading the tab requests the browser's leave confirmation. Choose to stay to download the PDF, delete the session, or keep editing. Once the browser starts a download for the current sheet in this tab, the warning stays off until the saved accounts change. The browser decides whether to show the prompt. Some mobile browsers can close the app without showing it.

The browser encrypts the sheet with AES-256-GCM. It derives the key from a session cookie and a separate random value in local storage. The static host can receive the cookie on requests. The account data and the other value stay in the browser. If storage is unavailable, the app shows a warning. In that mode, keep the tab open until you print or download.

A browser can restore session cookies after a restart. Closing the last window cannot guarantee removal. **Clear session** removes the stored sheet and key material and clears other open copies of the app. Files that you imported, downloaded PDFs, and print jobs remain under your control.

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

Set `E2E_BASE_URL` to test a running server. To test a static production build, set it to the preview URL and run `pnpm test:e2e --grep-invert @dev-agent`. The tagged tests load a UI-SDK test module from the development server.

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
