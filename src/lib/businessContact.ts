/** Only ordinary public HTTP(S) sites are exposed as clickable URLs. */
export function publicWebsite(value?: string | null): string {
  const raw = String(value || '').trim()
  if (!raw || /\s/.test(raw)) return ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) return ''
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw)
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.username || url.password) return ''
    return url.href
  } catch { return '' }
}
export function websiteLabel(value: string): string {
  try { return new URL(value).hostname.replace(/^www\./i, '') } catch { return '' }
}
