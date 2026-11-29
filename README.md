# Paperkey

[Paperkey](https://paperkey.frontendista.cz/) makes a printable recovery sheet for multiple accounts. It runs in the browser. Vite builds static files that include the fonts, PDF reader, and PDF writer.

## Make a sheet

1. Type a service name or domain to search the built-in suggestions, or open the list with the arrow beside **Service name**. Choose a suggestion or enter your own name. Add an account identifier, such as an email address, to distinguish accounts at the same service.
2. Choose **Backup codes** to enter one code per line. To import a list, drop a TXT file or PDF with selectable text onto the recovery codes field, or select **choose a file**. For a key or phrase, choose **Code**. Enter the value on one line and add a label if needed. Review the entry and select **Add account**. From any field in the account form, you can also press **Ctrl+Enter** (**⌘+Enter** on macOS) to add the account or save an edit.
3. Check the preview. Select **Print** or use the browser print shortcut. To download the PDF, select the arrow beside **Print**, then **Download PDF**. The A4 sheet has a box for each backup code. Mark it with a pen after use. A single value prints as plain text, with its label above it. Long values wrap.
4. Select the trash button, **Delete sheet**, to remove the draft and accounts from this browser. Keep the printed sheet and any downloaded PDF in a safe place.

The language selector sets the language for the editor and the sheet. It also sets the service suggestions. **English** includes 20 services used in the United Kingdom. **Čeština** includes 20 services used in Czechia, including Seznam.cz. Both lists include the same 180 global services.

To share the app in a specific language, select the language and copy the URL. English uses `/en` and Czech uses `/cs`. The link opens in that language. Both URLs use the same saved sheet in your browser. The home page at `/` uses your saved language or, on the first visit, your browser language. English is the fallback.

The built-in services and their icons work offline after the app loads. For a custom service, enter its domain as the service name, or give it a name and fill in the optional **Website** field. You can also leave the website empty and use the default icon.

When you save a custom website, Paperkey sends its hostname to Icon Horse to find the favicon. Typing and searching stay local. A successful lookup stores the icon with the encrypted sheet. The editor, account list, preview, print, PDF, and encrypted backups all use that copy. If the lookup fails, the account still saves. Edit and save it again to retry.

TXT and PDF files can be up to 5 MiB. PDF import supports up to 100 pages and 500,000 extracted characters. Enter codes from scans manually. Unlock password-protected PDFs before import.

The workspace starts in dark mode. Use the sun or moon button in the header to switch themes. The browser remembers the choice. Both themes use white paper for the preview, PDF, and print.

## Recover a saved sheet

You can check the save status under the information button, **Privacy**. Once the sheet is saved, you can reload the page or close the tab and return to the same address in the same browser profile. The saved data includes unfinished edits. Open tabs at the same address share the same sheet.

If the sheet contains saved entries, closing or reloading the tab requests the browser's leave confirmation. Choose to stay to continue editing. Once the browser starts a download for the current sheet in this tab, the warning stays off until the saved accounts change. The browser decides whether to show the prompt. Some mobile browsers can close the app without showing it.

The browser encrypts the sheet with AES-256-GCM. It derives the key from a session cookie and a separate random value in local storage. The static host can receive the cookie on requests. Recovery codes, account identifiers, and the separate key value stay in the browser. If storage is unavailable, the app shows a warning. In that mode, keep the tab open until you print or download.

A browser can restore session cookies after a restart. Closing the last window cannot guarantee removal. **Delete sheet** removes the stored sheet and key material and clears other open copies of the app. Files that you imported, downloaded PDFs, and print jobs remain under your control.

## Encrypted backups

Open the **Backups** menu in the header and select **Export backup**, or press **Ctrl+S** (**⌘+S** on macOS). Enter and confirm a passphrase, then select **Download encrypted backup**. The `.paperkey` file includes the accounts in sheet order, their recovery codes or single values, and the current draft, including unfinished edits. Keep the passphrase. Paperkey needs it to open the file.

To restore a sheet from a backup, open **Backups** and select **Import backup**. Choose the file and enter its passphrase. Select **Replace sheet** to replace all accounts and the draft. Paperkey checks the entire backup before applying it. A failed restore leaves your current sheet intact.

A dedicated web worker reads and writes the file, compresses and decompresses the data, and runs all backup cryptography. Version 1 stores the UTF-8 JSON sheet as gzip data encrypted with AES-256-GCM. The passphrase is encoded as UTF-8, including any spaces. The uncompressed sheet can be up to 16 MiB.

| Byte offset | Length | Version 1 field |
| --- | --- | --- |
| 0 | 4 | ASCII signature `PKEY` |
| 4 | 1 | Format version, `1` |
| 5 | 1 | Compression, `1` for gzip |
| 6 | 1 | Key derivation, `1` for PBKDF2-HMAC-SHA-256 |
| 7 | 1 | Cipher, `1` for AES-256-GCM with a 128-bit tag |
| 8 | 4 | PBKDF2 iteration count, 600,000 as an unsigned big-endian integer |
| 12 | 16 | Random salt |
| 28 | 12 | Random IV |
| 40 | Remaining bytes | Encrypted gzip data followed by the 16-byte authentication tag |

Each export generates a fresh salt and IV. AES-GCM authenticates the full 40-byte header as additional data.

## Local development

### Service catalog

The catalog uses website popularity and account recovery options to select services. The global selection uses the [Tranco list for 28 November 2026](https://tranco-list.eu/list/PY4VJ/full). Account security data comes from [2FA Directory](https://2fa.directory/api/) by [2factorauth](https://github.com/2factorauth) and from [Vercel’s recovery documentation](https://vercel.com/docs/two-factor-authentication). The app includes the [2FA Directory license](public/licenses/2fa-directory.md).

Regional entries use local audience, subscription, and account figures, with preference for services that offer a recovery credential you can keep on paper. These measures guide the selection. They do not measure how often people save codes. Recovery methods vary by provider. Regional sources include [SPIR NetMonitor](https://netmonitor.spir.cz/SPIR-CZ-landscape-2026-06.php), [CZ.NIC registry statistics](https://stats.nic.cz/dashboard/en/Registry.html), [Ofcom’s UK broadband market review](https://www.ofcom.org.uk/siteassets/resources/documents/consultations/statement-promoting-competition-and-investment-in-fibre-networks-telecoms-access-review-2026-31/main-documents/volume-2-market-definition-and-smp-assessment.pdf?v=413673), and [GOV.UK One Login account figures](https://www.gov.uk/government/news/millions-of-people-to-benefit-from-simpler-more-secure-way-to-sign-in-to-government-services).

The source lists and embedded PNG icons are in `src/features/backup-codes/catalog/`. After editing a list, run `node scripts/update-favicons.mjs` with Playwright Chromium installed. Review the icons and commit the updated JSON. The production build uses the checked-in icons.

### Run the app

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

### PostHog Web Analytics

Vite loads the public project token (`VITE_POSTHOG_LIVE_PROJECT_TOKEN`) and the event path (`VITE_POSTHOG_PROXY_PATH=/folio`) from [`.env.production`](.env.production). The browser posts events to `/folio` on Paperkey's own origin. Vercel removes cookies, authorization, and referrer headers before forwarding the request to the EU ingestion endpoint in [`vercel.json`](vercel.json).

The live token applies only to `paperkey.frontendista.cz`. To enable a separate EU project on another Vercel deployment, set `VITE_POSTHOG_PROJECT_TOKEN` before building. For a project in another region, also update the proxy destination.

The configured site sends standard pageview, page exit, and Web Vitals events to PostHog. The Web Vitals dashboard shows LCP, INP, CLS, and FCP when the browser reports them. Paperkey sends numeric measurements without element selectors or resource URLs.

PostHog uses a first-party cookie to recognize returning browsers. If local storage is blocked, analytics uses memory for that visit. URL data is limited to the language page and referring site. The app excludes sheet contents, form entries, query strings, and URL fragments. Analytics stays off during development.

## Vercel

Import the Git repository into Vercel. Vercel uses Node.js 26 to build the app. The install command uses `npx` to run the pnpm version in `package.json` with the frozen lockfile. Vercel serves the static files in `dist/`.
