export interface SupabaseConfig {
  url: string
  anonKey: string
}

const STORAGE_KEY = 'lern-tracker:supabase'

/**
 * Zugangsdaten kommen entweder aus dem Build (.env / GitHub-Secret) oder
 * werden einmalig in der App eingetragen. Beide Werte sind öffentlich gedacht:
 * geschützt wird über Row-Level-Security und den Login, nicht über Geheimhaltung
 * des anon-Keys.
 */
export function getConfig(): SupabaseConfig | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      const parsed = JSON.parse(stored) as SupabaseConfig
      if (parsed.url && parsed.anonKey) return parsed
    }
  } catch {
    // Kein lokaler Speicher — dann zählt nur die Build-Konfiguration.
  }

  const url = import.meta.env.VITE_SUPABASE_URL
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (url && anonKey) return { url, anonKey }
  return null
}

export function setConfig(config: SupabaseConfig | null): void {
  try {
    if (config) localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignorieren: ohne Speicher gilt die Konfiguration nur für diese Sitzung
  }
}

export function isConfigured(): boolean {
  return getConfig() !== null
}
