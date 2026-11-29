const messages = {
  unsupported: {
    en: 'Choose a TXT file or a text-based PDF.',
    cs: 'Vyberte soubor TXT nebo PDF s textem.',
  },
  oversized: {
    en: 'The file is too large. Use a file up to 5 MiB with at most 100 PDF pages and 500,000 characters of PDF text.',
    cs: 'Soubor je příliš velký. Použijte soubor do 5 MiB. PDF může mít nejvýše 100 stran a 500 000 znaků textu.',
  },
  malformed: {
    en: 'The file could not be decoded. Use a valid PDF or a TXT file saved as UTF-8 or UTF-16 with a byte order mark.',
    cs: 'Soubor nelze přečíst. Použijte platné PDF nebo soubor TXT v kódování UTF-8 či UTF-16 se značkou pořadí bajtů.',
  },
  password: {
    en: 'This PDF requires a password. Choose an unlocked copy.',
    cs: 'Toto PDF vyžaduje heslo. Vyberte odemčenou kopii.',
  },
  scanned: {
    en: 'A PDF page has no readable text. For a scan, enter the codes manually or use a PDF with selectable text.',
    cs: 'Stránka PDF neobsahuje čitelný text. U skenu zadejte kódy ručně nebo použijte PDF s textem, který lze vybrat.',
  },
  ambiguous: {
    en: 'The PDF text could not be read exactly. Copy the codes from the original or enter them manually.',
    cs: 'Text PDF nelze přečíst přesně. Zkopírujte kódy z originálu nebo je zadejte ručně.',
  },
  empty: {
    en: 'The file contains no recovery codes.',
    cs: 'Soubor neobsahuje žádné záložní kódy.',
  },
  unreadable: {
    en: 'The file could not be read. Select it again or enter the codes manually.',
    cs: 'Soubor se nepodařilo načíst. Vyberte jej znovu nebo zadejte kódy ručně.',
  },
} as const

export type ImportErrorReason = keyof typeof messages

export function importErrorMessages(language: 'en' | 'cs') {
  return Object.values(messages).map(message => message[language])
}

export class CodeImportError extends Error {
  constructor(readonly reason: ImportErrorReason) {
    super(messages[reason].en)
    this.name = 'CodeImportError'
  }
}

export function getImportError(error: unknown, language: 'en' | 'cs'): string {
  const reason = error instanceof CodeImportError ? error.reason : 'unreadable'
  return messages[reason][language]
}
