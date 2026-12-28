/**
 * Das Wetter am Ort dieses Geräts.
 *
 * Quelle ist Open-Meteo: kein Schlüssel, kein Konto, und die Antwort darf
 * vom Browser aus geholt werden. Der Ort gehört dem Gerät wie der Hintergrund
 * — er steht im `meta`-Speicher und fährt nicht mit dem Sync. Und er wird
 * schon beim Speichern auf zwei Nachkommastellen gerundet (rund einen
 * Kilometer): Für das Wetter reicht das, und genauer muss niemand wissen,
 * wo man sitzt.
 *
 * Dieses Modul rechnet nur — Netz und Speicher liegen in `data/weather.tsx`.
 */

/** Was am Himmel los ist, in wenigen Stufen. */
export type SkyKind =
  | 'clear'
  | 'partly'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'storm'

export interface WeatherPlace {
  name: string
  latitude: number
  longitude: number
}

/**
 * Welches Wetter der Wolkenhimmel zeigt: das echte am Ort, keins (ein paar
 * Wolken auf Blau) oder eins, das man selbst wählt.
 */
export type SkyChoice = 'live' | 'off' | SkyKind

export const SKY_KINDS: readonly SkyKind[] = [
  'clear',
  'partly',
  'cloudy',
  'fog',
  'drizzle',
  'rain',
  'snow',
  'storm',
]

export interface WeatherPrefs {
  /** Ohne Ort gibt es kein Wetter. Nichts ist voreingestellt: das Repo ist öffentlich. */
  place: WeatherPlace | null
  /** Was der Wolkenhimmel zeigt. */
  sky: SkyChoice
}

export const WEATHER_DEFAULTS: WeatherPrefs = { place: null, sky: 'live' }

function normalizeSky(value: unknown): SkyChoice {
  // Früher gab es nur einen Schalter „Himmel folgt dem Wetter“.
  if (value === true) return 'live'
  if (value === false) return 'off'
  if (value === 'live' || value === 'off') return value
  if (SKY_KINDS.includes(value as SkyKind)) return value as SkyKind
  return WEATHER_DEFAULTS.sky
}

/** Das Wetter in diesem Augenblick. */
export interface WeatherNow {
  /** Grad Celsius. */
  temperature: number
  /** WMO-Wettercode, wie Open-Meteo ihn liefert. */
  code: number
  kind: SkyKind
  isDay: boolean
  /** Wie viel vom Himmel bedeckt ist, 0 bis 1. */
  cloudCover: number
  /** Windgeschwindigkeit in km/h. */
  wind: number
}

/** Das Wetter zu einer vollen Stunde. */
export interface WeatherHour {
  /** Beginn der Stunde, in Millisekunden. */
  at: number
  temperature: number
  kind: SkyKind
  isDay: boolean
  /** Regenwahrscheinlichkeit in Prozent. */
  chance: number
}

/** Höchst- und Tiefstwert des heutigen Tages. */
export interface WeatherDay {
  high: number
  low: number
}

/** Was zwischen den Starts im Speicher bleibt. */
export interface WeatherCache {
  latitude: number
  longitude: number
  fetchedAt: number
  now: WeatherNow
  /** Die nächsten Stunden; null bei einem Stand aus der Zeit davor. */
  hours: WeatherHour[] | null
  day: WeatherDay | null
}

/** So lange gilt ein geholter Stand als frisch. */
export const WEATHER_MAX_AGE = 30 * 60 * 1000

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/** Auf zwei Nachkommastellen — rund einen Kilometer. */
export function roundCoord(value: number): number {
  return Math.round(value * 100) / 100
}

/** Aus dem, was im Speicher stand, einen brauchbaren Ort machen — oder keinen. */
export function normalizePlace(value: unknown): WeatherPlace | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Partial<WeatherPlace>
  const name = typeof source.name === 'string' ? source.name.trim().slice(0, 80) : ''
  const { latitude, longitude } = source
  if (!name || !finite(latitude) || !finite(longitude)) return null
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return { name, latitude: roundCoord(latitude), longitude: roundCoord(longitude) }
}

export function normalizeWeather(value: unknown): WeatherPrefs {
  const source = (value ?? {}) as Partial<WeatherPrefs>
  return {
    place: normalizePlace(source.place),
    sky: normalizeSky(source.sky),
  }
}

export function mergeWeather(current: WeatherPrefs, patch: Partial<WeatherPrefs>): WeatherPrefs {
  return normalizeWeather({ ...current, ...patch })
}

/* --- Wettercodes ---------------------------------------------------- */

/** Die WMO-Codes von Open-Meteo, gebündelt. Was unbekannt ist, gilt als bedeckt. */
export function kindFromCode(code: number): SkyKind {
  if (code === 0 || code === 1) return 'clear'
  if (code === 2) return 'partly'
  if (code === 45 || code === 48) return 'fog'
  if (code >= 51 && code <= 57) return 'drizzle'
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 95 && code <= 99) return 'storm'
  return 'cloudy'
}

/** Das Wetterwort. Tags ist es sonnig, nachts nur klar. */
export function weatherLabel(kind: SkyKind, isDay: boolean): string {
  switch (kind) {
    case 'clear':
      return isDay ? 'Sonnig' : 'Klar'
    case 'partly':
      return 'Wolkig'
    case 'cloudy':
      return 'Bedeckt'
    case 'fog':
      return 'Nebel'
    case 'drizzle':
      return 'Nieselregen'
    case 'rain':
      return 'Regen'
    case 'snow':
      return 'Schnee'
    case 'storm':
      return 'Gewitter'
  }
}

/** „12°“ — ohne die Null mit Vorzeichen, die `Math.round(-0.4)` liefert. */
export function formatTemperature(value: number): string {
  const rounded = Math.round(value)
  return `${rounded === 0 ? 0 : rounded}°`
}

/* --- Anfragen und Antworten ----------------------------------------- */

const FORECAST = 'https://api.open-meteo.com/v1/forecast'
const GEOCODING = 'https://geocoding-api.open-meteo.com/v1/search'

export function forecastUrl(latitude: number, longitude: number): string {
  const query = new URLSearchParams({
    // Gerundet, auch wenn der Aufrufer es schon getan hat: Was das Netz
    // verlässt, soll nie genauer sein als nötig.
    latitude: String(roundCoord(latitude)),
    longitude: String(roundCoord(longitude)),
    current: 'temperature_2m,weather_code,is_day,cloud_cover,wind_speed_10m',
    hourly: 'temperature_2m,weather_code,is_day,precipitation_probability',
    // Ein ganzer Tag, damit auch ein älterer Stand noch Stunden vor sich hat.
    forecast_hours: '24',
    daily: 'temperature_2m_max,temperature_2m_min',
    forecast_days: '1',
    timeformat: 'unixtime',
    timezone: 'auto',
  })
  return `${FORECAST}?${query}`
}

export function geocodeUrl(name: string): string {
  const query = new URLSearchParams({
    name: name.trim(),
    count: '6',
    language: 'de',
    format: 'json',
  })
  return `${GEOCODING}?${query}`
}

/** Prüft einen Stand — aus der Antwort ebenso wie aus dem Speicher. */
export function cleanNow(value: unknown): WeatherNow | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Partial<WeatherNow>
  if (!finite(source.temperature) || !finite(source.code)) return null
  const cloudCover = finite(source.cloudCover) ? Math.min(1, Math.max(0, source.cloudCover)) : 0.5
  return {
    temperature: source.temperature,
    code: source.code,
    kind: kindFromCode(source.code),
    isDay: source.isDay !== false,
    cloudCover,
    wind: finite(source.wind) ? Math.max(0, source.wind) : 0,
  }
}

/** Die Antwort von Open-Meteo auf unseren Stand. */
export function parseForecast(json: unknown): WeatherNow | null {
  const current = (json as { current?: Record<string, unknown> } | null)?.current
  if (!current || typeof current !== 'object') return null
  const cover = current.cloud_cover
  return cleanNow({
    temperature: current.temperature_2m,
    code: current.weather_code,
    isDay: current.is_day !== 0,
    cloudCover: finite(cover) ? cover / 100 : undefined,
    wind: current.wind_speed_10m,
  })
}

/** Die Stunden aus der Antwort. Was sich nicht lesen lässt, fällt weg. */
export function parseHours(json: unknown): WeatherHour[] {
  const hourly = (json as { hourly?: Record<string, unknown> } | null)?.hourly
  if (!hourly || !Array.isArray(hourly.time)) return []
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
  const temperatures = list(hourly.temperature_2m)
  const codes = list(hourly.weather_code)
  const days = list(hourly.is_day)
  const chances = list(hourly.precipitation_probability)
  const hours: WeatherHour[] = []
  hourly.time.forEach((time: unknown, index) => {
    const temperature = temperatures[index]
    const code = codes[index]
    if (!finite(time) || !finite(temperature) || !finite(code)) return
    const chance = chances[index]
    hours.push({
      at: time * 1000,
      temperature,
      kind: kindFromCode(code),
      isDay: days[index] !== 0,
      chance: finite(chance) ? chance : 0,
    })
  })
  return hours
}

function cleanDay(value: unknown): WeatherDay | null {
  const { high, low } = (value ?? {}) as Partial<WeatherDay>
  return finite(high) && finite(low) ? { high, low } : null
}

/** Höchst- und Tiefstwert aus der Antwort. */
export function parseDay(json: unknown): WeatherDay | null {
  const daily = (json as { daily?: Record<string, unknown[]> } | null)?.daily
  return cleanDay({
    high: daily?.temperature_2m_max?.[0],
    low: daily?.temperature_2m_min?.[0],
  })
}

function cleanHours(value: unknown): WeatherHour[] | null {
  if (!Array.isArray(value)) return null
  return value.filter(
    (hour): hour is WeatherHour =>
      finite(hour?.at) && finite(hour.temperature) && SKY_KINDS.includes(hour.kind),
  )
}

/** Die Stunden, die noch kommen. Davor steht schon „Jetzt“. */
export function upcomingHours(hours: WeatherHour[], nowMs: number): WeatherHour[] {
  return hours.filter((hour) => hour.at > nowMs)
}

const WET: readonly SkyKind[] = ['drizzle', 'rain', 'snow', 'storm']

/** Die Regenwahrscheinlichkeit auf Zehner, und nur, wo etwas fällt; sonst 0. */
export function rainChance(kind: SkyKind, chance = 0): number {
  return WET.includes(kind) ? Math.round(chance / 10) * 10 : 0
}

/** Ein Treffer der Ortssuche: der Ort selbst und eine Zeile zum Unterscheiden. */
export interface PlaceHit extends WeatherPlace {
  detail: string
}

export function parseGeocoding(json: unknown): PlaceHit[] {
  const results = (json as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) return []
  const hits: PlaceHit[] = []
  for (const entry of results) {
    const item = (entry ?? {}) as Record<string, unknown>
    const place = normalizePlace({
      name: item.name,
      latitude: item.latitude,
      longitude: item.longitude,
    })
    if (!place) continue
    const parts = [item.admin1, item.country].filter(
      (part): part is string => typeof part === 'string' && part !== '' && part !== place.name,
    )
    hits.push({ ...place, detail: parts.join(', ') })
  }
  return hits
}

/** Gehört dieser gemerkte Stand zu diesem Ort — und ist er noch frisch? */
export function cacheMatches(cache: WeatherCache, place: WeatherPlace): boolean {
  return cache.latitude === place.latitude && cache.longitude === place.longitude
}

export function cacheFresh(cache: WeatherCache, nowMs: number): boolean {
  // Ein Stand ohne Stunden stammt von vor dem Verlauf: zeigen ja, behalten nein.
  if (!cache.hours) return false
  return nowMs - cache.fetchedAt >= 0 && nowMs - cache.fetchedAt < WEATHER_MAX_AGE
}

export function readCache(value: unknown): WeatherCache | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Partial<WeatherCache>
  const now = cleanNow(source.now)
  if (!now || !finite(source.latitude) || !finite(source.longitude) || !finite(source.fetchedAt)) {
    return null
  }
  return {
    latitude: source.latitude,
    longitude: source.longitude,
    fetchedAt: source.fetchedAt,
    now,
    hours: cleanHours(source.hours),
    day: cleanDay(source.day),
  }
}

/* --- Was der Himmel daraus macht ------------------------------------ */

/** Die Stimmung des Wolkenhimmels, jeder Wert von 0 bis 1. */
export interface SkyMood {
  /** Wie viel vom Himmel zu ist. */
  cover: number
  /** Wie grau und dunkel es ist. */
  gloom: number
  fog: number
  rain: number
  snow: number
  /** Wie kräftig die Sonne ihre Strahlen durch die Luft wirft. */
  sun: number
}

/**
 * Der Himmel, wie er ohne Wetter aussieht: ein paar große Wolken auf Blau.
 * Der Shader rechnet damit genau das Bild, das er vor dem Wetter hatte.
 */
export const NEUTRAL_MOOD: SkyMood = { cover: 0.4, gloom: 0, fog: 0, rain: 0, snow: 0, sun: 0 }

const RAIN_BY_CODE: Record<number, number> = {
  51: 0.2,
  53: 0.3,
  55: 0.4,
  56: 0.3,
  57: 0.4,
  61: 0.5,
  63: 0.75,
  65: 1,
  66: 0.6,
  67: 0.9,
  80: 0.55,
  81: 0.8,
  82: 1,
  95: 0.8,
  96: 0.9,
  99: 1,
}

const SNOW_BY_CODE: Record<number, number> = {
  71: 0.4,
  73: 0.7,
  75: 1,
  77: 0.35,
  85: 0.6,
  86: 1,
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

export function skyMood(now: WeatherNow | null): SkyMood {
  if (!now) return NEUTRAL_MOOD
  const cloud = clamp01(now.cloudCover)
  const rain = RAIN_BY_CODE[now.code] ?? 0
  const snow = SNOW_BY_CODE[now.code] ?? 0

  switch (now.kind) {
    case 'clear':
      return { cover: Math.min(cloud, 0.3), gloom: 0, fog: 0, rain: 0, snow: 0, sun: now.isDay ? 1 : 0 }
    case 'partly':
      return { cover: Math.min(0.7, Math.max(cloud, 0.45)), gloom: 0.12, fog: 0, rain: 0, snow: 0, sun: 0 }
    case 'cloudy':
      return { cover: Math.max(cloud, 0.95), gloom: 0.55, fog: 0, rain: 0, snow: 0, sun: 0 }
    case 'fog':
      return { cover: Math.max(cloud, 0.85), gloom: 0.45, fog: 0.8, rain: 0, snow: 0, sun: 0 }
    case 'drizzle':
      return { cover: 1, gloom: 0.6, fog: 0, rain, snow: 0, sun: 0 }
    case 'rain':
      return { cover: 1, gloom: 0.8, fog: 0, rain, snow: 0, sun: 0 }
    case 'snow':
      return { cover: 1, gloom: 0.62, fog: 0, rain: 0, snow, sun: 0 }
    case 'storm':
      return { cover: 1, gloom: 1, fog: 0, rain, snow: 0, sun: 0 }
  }
}

/**
 * Ein selbst gewähltes Wetter. Sonnig heißt hier: ein paar kleine Wolken,
 * viel Blau und Sonnenstrahlen. Regen und Schnee fallen kräftig genug, dass
 * man sie sieht.
 */
export function manualMood(kind: SkyKind): SkyMood {
  switch (kind) {
    case 'clear':
      return { cover: 0.18, gloom: 0, fog: 0, rain: 0, snow: 0, sun: 1 }
    case 'partly':
      return { cover: 0.55, gloom: 0.12, fog: 0, rain: 0, snow: 0, sun: 0 }
    case 'cloudy':
      return { cover: 1, gloom: 0.55, fog: 0, rain: 0, snow: 0, sun: 0 }
    case 'fog':
      return { cover: 0.9, gloom: 0.45, fog: 0.8, rain: 0, snow: 0, sun: 0 }
    case 'drizzle':
      return { cover: 1, gloom: 0.6, fog: 0, rain: 0.3, snow: 0, sun: 0 }
    case 'rain':
      return { cover: 1, gloom: 0.8, fog: 0, rain: 0.75, snow: 0, sun: 0 }
    case 'snow':
      return { cover: 1, gloom: 0.62, fog: 0, rain: 0, snow: 0.7, sun: 0 }
    case 'storm':
      return { cover: 1, gloom: 1, fog: 0, rain: 1, snow: 0, sun: 0 }
  }
}

/** Die Stimmung, die der Himmel nach der Wahl zeigt. Ohne Wetter: der neutrale Himmel. */
export function chosenMood(sky: SkyChoice, now: WeatherNow | null): SkyMood {
  if (sky === 'off') return NEUTRAL_MOOD
  if (sky === 'live') return skyMood(now)
  return manualMood(sky)
}
