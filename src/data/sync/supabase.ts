import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { getConfig, type SupabaseConfig } from './config'

let client: SupabaseClient | null = null
let activeConfig: SupabaseConfig | null = null

/** Erzeugt den Client erst, wenn er gebraucht wird — ohne Konfiguration null. */
export function getClient(): SupabaseClient | null {
  const config = getConfig()
  if (!config) {
    client = null
    activeConfig = null
    return null
  }
  if (!client || activeConfig?.url !== config.url || activeConfig?.anonKey !== config.anonKey) {
    client = createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: 'lern-tracker:auth',
      },
    })
    activeConfig = config
  }
  return client
}

export function resetClient(): void {
  client = null
  activeConfig = null
}
