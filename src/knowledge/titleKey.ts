// Keep numbers and meaningful symbols: a sequel is not the original title.
export function titleKey(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/([a-z])[\u0300-\u036f]+/g, '$1')
    .normalize('NFC')
    .replace(/[’'.,:]/g, '')
    .replace(/[-‐‑–—\s]+/g, ' ')
    .trim();
}
