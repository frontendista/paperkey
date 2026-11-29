# Paperkey

[Paperkey](https://paperkey.frontendista.cz/) makes a printable recovery sheet for multiple accounts. It runs in the browser. Vite builds static files that include the fonts, PDF reader, and PDF writer.

## Make a sheet

1. Type a service name or domain to search the built-in suggestions, or open the list with the arrow beside **Service name**. Choose a suggestion or enter your own name. Add an account identifier, such as an email address, to distinguish accounts at the same service.
2. Choose **Backup codes** to enter one code per line. To import a list, drop a TXT file or PDF with selectable text onto the recovery codes field, or select **choose a file**. For a key or phrase, choose **Code**. Enter the value on one line and add a label if needed. Review the entry and select **Add account**. From any field in the account form, you can also press **Ctrl+Enter** (**⌘+Enter** on macOS) to add the account or save an edit.
3. Check the preview. Select **Print** or use the browser print shortcut. To download the PDF, select the arrow beside **Print**, then **Download PDF**. The A4 sheet has a box for each backup code. Mark it with a pen after use. A single value prints as plain text, with its label above it. Long values wrap.
4. Select **More actions → Delete sheet** to remove the draft and accounts from this browser. Keep the printed sheet and any downloaded PDF in a safe place.

Press **⌘K** on macOS or **Ctrl+K** on Windows and Linux to search the actions in the **More actions** menu. Select **Language** in either place to choose **English** or **Čeština**.

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| Export backup | ⌘S | Ctrl+S |
| Import backup | ⌘O | Ctrl+O |
| Switch theme | ⌥⇧D | Alt+Shift+D |
| Choose language | ⌥⇧L | Alt+Shift+L |
| Lock this tab | ⌥⇧K | Alt+Shift+K |
| Open the delete confirmation | ⌥⇧X | Alt+Shift+X |

The language choice sets the language for the editor and the sheet. It also sets the service suggestions. **English** includes 20 services used in the United Kingdom. **Čeština** includes 20 services used in Czechia, including Seznam.cz. Both lists include the same 180 global services.

To share the app in a specific language, select the language and copy the URL. English uses `/en` and Czech uses `/cs`. The link opens in that language. Both URLs use the same saved sheet in your browser. The home page at `/` uses your saved language or, on the first visit, your browser language. English is the fallback.

The built-in services and their icons work offline after the app loads. For a custom service, enter its domain as the service name, or give it a name and fill in the optional **Website** field. You can also leave the website empty and use the default icon.

When you save a custom website, Paperkey sends its hostname to Icon Horse to find the favicon. Typing and searching stay local. A successful lookup stores the icon with the encrypted sheet. The editor, account list, preview, print, PDF, and encrypted backups all use that copy. If the lookup fails, the account still saves. Edit and save it again to retry.

TXT and PDF files can be up to 5 MiB. PDF import supports up to 100 pages and 500,000 extracted characters. Enter codes from scans manually. Unlock password-protected PDFs before import.

The workspace starts in dark mode. Select **More actions → Light theme** to switch to light mode. Select **Dark theme** to switch back. The browser remembers the choice. Both themes use white paper for the preview, PDF, and print.

## Recover a saved sheet

On your first visit, choose and confirm a long, unique passphrase to start an empty sheet. To start with a saved list, drop a `.paperkey` file anywhere on the opening card or select **Import backup** to choose one. Then enter the backup’s passphrase. The same passphrase protects the imported sheet in this browser. Paperkey saves the accounts and unfinished edits in local storage. The encrypted sheet stays in this browser profile across visits. If there is a sheet from the previous version, Paperkey asks you to protect it with a passphrase. It removes the old copy after it saves the new one.

Enter the passphrase to unlock the sheet. Independently opened tabs each ask for it and share edits after you unlock them. **Keep this tab unlocked on reload** is off by default. Select it to reopen the sheet when you reload the same tab. A browser can also restore a tab session after a restart or copy it when you duplicate a tab. Use **More actions → Lock this tab** to end access in the current tab.

The browser derives the sheet key with PBKDF2-HMAC-SHA-256, 600,000 iterations, and a random 16-byte salt. Each save uses AES-256-GCM with a fresh 12-byte IV. Encrypted backups use the unlocked sheet key and include its salt so you can restore them in another browser.

When you select the checkbox, session storage holds the wrapped sheet key. IndexedDB holds a non-extractable AES-GCM wrapping key for that sheet and browser session. A random session cookie binds the wrapped key to the browser session. Paperkey never writes the passphrase to browser storage. A copy of web storage alone cannot unlock the sheet. Code running in an unlocked page can still read the codes or capture a passphrase as you type it.

If browser storage is unavailable, a warning appears in the workspace. You can continue working in the current tab. The passphrase you choose when starting the sheet protects its encrypted backup downloads. Print or download your sheet before you leave. The browser can ask for confirmation when you close a tab with saved accounts. A PDF or backup download in that tab clears the warning until the accounts change.

**Delete sheet** removes the saved sheet and clears open copies. If you forget the passphrase, you can delete the encrypted sheet from the unlock dialog and start again. Keep a printed copy or an encrypted backup with a known passphrase if you need to recover the codes.

## Encrypted backups

Open the **More actions** menu in the header and select **Export backup**, or press **Ctrl+S** (**⌘+S** on macOS). The encrypted download starts immediately. The `.paperkey` file includes the accounts in sheet order, their recovery codes or single values, and the current draft, including unfinished edits. Use the sheet’s passphrase to open the file. Older backups use the passphrase you chose when you exported them.

To restore a sheet from a backup, open **More actions** and select **Import backup**. Choose the file and enter its passphrase. Select **Replace sheet** to replace all accounts and the draft. Paperkey checks the entire backup before applying it. A failed restore leaves your current sheet intact.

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

Each export includes the sheet’s 16-byte salt and generates a fresh 12-byte IV. AES-GCM authenticates the full 40-byte header as additional data.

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
| `src/components/i18n/` | Keep language controls, such as `LanguageMenuItems.tsx`. |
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
