// Offline remains closed; web permits its own API and the dedicated Supabase origin.
export const SISPRO_ORIGIN = 'https://ntvxipvivhhjaebnnvcq.supabase.co'
export function applyConnectionPolicy(html, mode) {
  const policy = "connect-src 'none'"
  if (!html.includes(policy) || html.split(policy).length !== 2) throw new Error('SIPRO CSP baseline missing or ambiguous')
  if (mode === 'lab') {
    if (!html.includes('<title>Sistema Procuradorias</title>')) throw new Error('Lab title baseline missing')
    return html.replace(policy, "connect-src 'self'").replace('<title>Sistema Procuradorias</title>', '<title>Lab</title>')
  }
  return mode === 'web' ? html.replace(policy, "connect-src 'self' " + SISPRO_ORIGIN) : html
}
