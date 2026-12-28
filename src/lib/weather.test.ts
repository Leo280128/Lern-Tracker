import { describe, expect, it } from 'vitest'
import {
  NEUTRAL_MOOD,
  WEATHER_DEFAULTS,
  WEATHER_MAX_AGE,
  cacheFresh,
  cacheMatches,
  forecastUrl,
  formatTemperature,
  geocodeUrl,
  kindFromCode,
  mergeWeather,
  normalizePlace,
  normalizeWeather,
  parseDay,
  parseForecast,
  parseGeocoding,
  parseHours,
  readCache,
  rainChance,
  roundCoord,
  skyMood,
  upcomingHours,
  weatherLabel,
  type WeatherNow,
} from './weather'

const now = (patch: Partial<WeatherNow> = {}): WeatherNow => ({
  temperature: 7.4,
  code: 3,
  kind: 'cloudy',
  isDay: true,
  cloudCover: 0.82,
  wind: 9,
  ...patch,
})

describe('kindFromCode', () => {
  it('bündelt die WMO-Codes', () => {
    expect(kindFromCode(0)).toBe('clear')
    expect(kindFromCode(1)).toBe('clear')
    expect(kindFromCode(2)).toBe('partly')
    expect(kindFromCode(3)).toBe('cloudy')
    expect(kindFromCode(45)).toBe('fog')
    expect(kindFromCode(53)).toBe('drizzle')
    expect(kindFromCode(63)).toBe('rain')
    expect(kindFromCode(81)).toBe('rain')
    expect(kindFromCode(73)).toBe('snow')
    expect(kindFromCode(86)).toBe('snow')
    expect(kindFromCode(95)).toBe('storm')
    expect(kindFromCode(99)).toBe('storm')
  })

  it('hält Unbekanntes für bedeckt', () => {
    expect(kindFromCode(42)).toBe('cloudy')
    expect(kindFromCode(-1)).toBe('cloudy')
  })
})

describe('weatherLabel', () => {
  it('unterscheidet Tag und Nacht nur beim klaren Himmel', () => {
    expect(weatherLabel('clear', true)).toBe('Sonnig')
    expect(weatherLabel('clear', false)).toBe('Klar')
    expect(weatherLabel('rain', true)).toBe(weatherLabel('rain', false))
  })
})

describe('formatTemperature', () => {
  it('rundet und kennt keine Minus-Null', () => {
    expect(formatTemperature(12.4)).toBe('12°')
    expect(formatTemperature(12.5)).toBe('13°')
    expect(formatTemperature(-0.4)).toBe('0°')
    expect(formatTemperature(-3.6)).toBe('-4°')
  })
})

describe('normalizePlace', () => {
  it('rundet auf zwei Nachkommastellen', () => {
    expect(normalizePlace({ name: 'Berlin', latitude: 52.52437, longitude: 13.41053 })).toEqual({
      name: 'Berlin',
      latitude: 52.52,
      longitude: 13.41,
    })
  })

  it('verwirft Unbrauchbares', () => {
    expect(normalizePlace(null)).toBeNull()
    expect(normalizePlace({ name: '', latitude: 1, longitude: 1 })).toBeNull()
    expect(normalizePlace({ name: 'X', latitude: 91, longitude: 1 })).toBeNull()
    expect(normalizePlace({ name: 'X', latitude: 1, longitude: 181 })).toBeNull()
    expect(normalizePlace({ name: 'X', latitude: '1', longitude: 1 })).toBeNull()
    expect(normalizePlace({ name: 'X', latitude: NaN, longitude: 1 })).toBeNull()
  })

  it('kürzt zu lange Namen', () => {
    const place = normalizePlace({ name: 'a'.repeat(200), latitude: 1, longitude: 1 })
    expect(place?.name).toHaveLength(80)
  })
})

describe('normalizeWeather', () => {
  it('hat ohne Eingabe keinen Ort', () => {
    expect(normalizeWeather(undefined)).toEqual(WEATHER_DEFAULTS)
    expect(WEATHER_DEFAULTS.place).toBeNull()
  })

  it('überlebt Müll', () => {
    expect(normalizeWeather({ place: 'Berlin', sky: 'ja' })).toEqual(WEATHER_DEFAULTS)
  })

  it('behält Ort und Schalter', () => {
    const prefs = normalizeWeather({
      place: { name: 'Köln', latitude: 50.94, longitude: 6.96 },
      sky: 'rain',
    })
    expect(prefs.place?.name).toBe('Köln')
    expect(prefs.sky).toBe('rain')
  })

  it('übernimmt den alten An/Aus-Schalter', () => {
    expect(normalizeWeather({ sky: true }).sky).toBe('live')
    expect(normalizeWeather({ sky: false }).sky).toBe('off')
  })
})

describe('mergeWeather', () => {
  it('lässt den Rest stehen und kann den Ort entfernen', () => {
    const base = mergeWeather(WEATHER_DEFAULTS, {
      place: { name: 'Köln', latitude: 50.94, longitude: 6.96 },
      sky: 'off',
    })
    expect(mergeWeather(base, { place: null })).toEqual({ place: null, sky: 'off' })
    expect(mergeWeather(base, { sky: 'clear' }).place?.name).toBe('Köln')
  })
})

describe('Anfragen', () => {
  it('rundet die Koordinaten vor dem Absenden', () => {
    const url = new URL(forecastUrl(52.524371, 13.410531))
    expect(url.searchParams.get('latitude')).toBe('52.52')
    expect(url.searchParams.get('longitude')).toBe('13.41')
    expect(url.hostname).toBe('api.open-meteo.com')
  })

  it('fragt nur ab, was gebraucht wird', () => {
    const current = new URL(forecastUrl(1, 2)).searchParams.get('current') ?? ''
    expect(current.split(',').sort()).toEqual(
      ['cloud_cover', 'is_day', 'temperature_2m', 'weather_code', 'wind_speed_10m'].sort(),
    )
  })

  it('sucht Orte auf Deutsch', () => {
    const url = new URL(geocodeUrl('  Bad Homburg '))
    expect(url.searchParams.get('name')).toBe('Bad Homburg')
    expect(url.searchParams.get('language')).toBe('de')
  })

  it('rundet auch die Rundung', () => {
    expect(roundCoord(1.005)).toBeCloseTo(1, 1)
    expect(roundCoord(-13.4167)).toBe(-13.42)
  })
})

describe('parseForecast', () => {
  const answer = {
    current: {
      time: '2026-12-19T11:15',
      temperature_2m: 5.4,
      weather_code: 61,
      is_day: 1,
      cloud_cover: 82,
      wind_speed_10m: 9.2,
    },
  }

  it('liest die Antwort von Open-Meteo', () => {
    expect(parseForecast(answer)).toEqual({
      temperature: 5.4,
      code: 61,
      kind: 'rain',
      isDay: true,
      cloudCover: 0.82,
      wind: 9.2,
    })
  })

  it('erkennt die Nacht', () => {
    const night = parseForecast({ current: { ...answer.current, is_day: 0 } })
    expect(night?.isDay).toBe(false)
  })

  it('gibt bei Unbrauchbarem null', () => {
    expect(parseForecast(null)).toBeNull()
    expect(parseForecast({})).toBeNull()
    expect(parseForecast({ current: {} })).toBeNull()
    expect(parseForecast({ current: { temperature_2m: 'warm', weather_code: 1 } })).toBeNull()
  })
})

describe('Stunden', () => {
  const start = 1_798_480_800
  const answer = {
    hourly: {
      time: Array.from({ length: 24 }, (_, i) => start + i * 3600),
      temperature_2m: Array.from({ length: 24 }, (_, i) => i - 3),
      weather_code: Array.from({ length: 24 }, () => 61),
      precipitation_probability: Array.from({ length: 24 }, () => 20),
      is_day: Array.from({ length: 24 }, (_, i) => (i < 4 ? 0 : 1)),
    },
  }

  it('liest Zeit, Grad, Wetter und Tageslicht', () => {
    const hours = parseHours(answer)
    expect(hours).toHaveLength(24)
    expect(hours[0]).toEqual({ at: start * 1000, temperature: -3, kind: 'rain', isDay: false, chance: 20 })
    expect(hours[4]?.isDay).toBe(true)
  })

  it('lässt Unlesbares weg', () => {
    expect(parseHours(null)).toEqual([])
    expect(parseHours({ hourly: { time: 'x' } })).toEqual([])
    expect(
      parseHours({ hourly: { time: [1, 2], temperature_2m: [null, 4], weather_code: [0, 0] } }),
    ).toHaveLength(1)
  })

  it('beginnt mit der nächsten vollen Stunde', () => {
    const next = upcomingHours(parseHours(answer), (start + 30 * 60) * 1000)
    expect(next).toHaveLength(23)
    expect(next[0]?.at).toBe((start + 3600) * 1000)
  })

  it('nennt die Regenwahrscheinlichkeit in Zehnern und nur, wo etwas fällt', () => {
    expect(rainChance('rain', 38)).toBe(40)
    expect(rainChance('rain', 3)).toBe(0)
    expect(rainChance('cloudy', 80)).toBe(0)
  })

  it('liest Höchst- und Tiefstwert', () => {
    const daily = { temperature_2m_max: [9.3], temperature_2m_min: [-4.3] }
    expect(parseDay({ daily })).toEqual({ high: 9.3, low: -4.3 })
    expect(parseDay({})).toBeNull()
  })

  it('zeigt nichts Vergangenes', () => {
    expect(upcomingHours(parseHours(answer), (start + 48 * 3600) * 1000)).toEqual([])
  })
})

describe('parseGeocoding', () => {
  it('macht aus der Antwort Treffer mit einer Unterscheidungszeile', () => {
    const hits = parseGeocoding({
      results: [
        {
          name: 'Berlin',
          latitude: 52.52437,
          longitude: 13.41053,
          country: 'Deutschland',
          admin1: 'Land Berlin',
        },
        {
          name: 'Berlin',
          latitude: 44.46867,
          longitude: -71.18508,
          country: 'Vereinigte Staaten',
          admin1: 'New Hampshire',
        },
        { name: 'Kaputt', latitude: 'x', longitude: 1 },
      ],
    })
    expect(hits).toHaveLength(2)
    expect(hits[0]).toEqual({
      name: 'Berlin',
      latitude: 52.52,
      longitude: 13.41,
      detail: 'Land Berlin, Deutschland',
    })
    expect(hits[1]?.detail).toBe('New Hampshire, Vereinigte Staaten')
  })

  it('wiederholt den Namen nicht in der Zeile darunter', () => {
    const [hit] = parseGeocoding({
      results: [{ name: 'Luxemburg', latitude: 49.6, longitude: 6.1, admin1: 'Luxemburg', country: 'Luxemburg' }],
    })
    expect(hit?.detail).toBe('')
  })

  it('findet nichts, wo nichts steht', () => {
    expect(parseGeocoding({})).toEqual([])
    expect(parseGeocoding(null)).toEqual([])
    expect(parseGeocoding({ results: 'nein' })).toEqual([])
  })
})

describe('Zwischenspeicher', () => {
  const cache = { latitude: 52.52, longitude: 13.41, fetchedAt: 1_000_000, now: now(), hours: [], day: null }

  it('liest, was es selbst geschrieben hat', () => {
    expect(readCache(JSON.parse(JSON.stringify(cache)))).toEqual(cache)
  })

  it('verwirft Beschädigtes', () => {
    expect(readCache(null)).toBeNull()
    expect(readCache({ ...cache, now: null })).toBeNull()
    expect(readCache({ ...cache, fetchedAt: 'gestern' })).toBeNull()
  })

  it('zeigt einen Stand ohne Stunden, holt ihn aber neu', () => {
    const old = readCache({ ...cache, hours: undefined })
    expect(old?.now).toEqual(cache.now)
    expect(old?.hours).toBeNull()
    expect(old && cacheFresh(old, cache.fetchedAt + 1000)).toBe(false)
  })

  it('gehört nur zum eigenen Ort', () => {
    const here = { name: 'Berlin', latitude: 52.52, longitude: 13.41 }
    expect(cacheMatches(cache, here)).toBe(true)
    expect(cacheMatches(cache, { ...here, latitude: 50.94 })).toBe(false)
  })

  it('ist eine halbe Stunde frisch, aber nie aus der Zukunft', () => {
    expect(cacheFresh(cache, cache.fetchedAt + 1000)).toBe(true)
    expect(cacheFresh(cache, cache.fetchedAt + WEATHER_MAX_AGE)).toBe(false)
    expect(cacheFresh(cache, cache.fetchedAt - 1)).toBe(false)
  })
})

describe('skyMood', () => {
  it('ohne Wetter bleibt der Himmel, wie er war', () => {
    expect(skyMood(null)).toBe(NEUTRAL_MOOD)
  })

  it('klarer Himmel ist fast leer und nicht grau', () => {
    const mood = skyMood(now({ code: 0, kind: 'clear', cloudCover: 0.6 }))
    expect(mood.cover).toBeLessThanOrEqual(0.3)
    expect(mood.gloom).toBe(0)
    expect(mood.rain).toBe(0)
  })

  it('Sonnenstrahlen gibt es nur bei klarem Himmel und nur am Tag', () => {
    const clear = { code: 0, kind: 'clear', cloudCover: 0.1 } as const
    expect(skyMood(now({ ...clear, isDay: true })).sun).toBe(1)
    expect(skyMood(now({ ...clear, isDay: false })).sun).toBe(0)
    expect(skyMood(now({ code: 61, kind: 'rain', isDay: true })).sun).toBe(0)
  })

  it('bedeckter Himmel ist zu und grau', () => {
    const mood = skyMood(now())
    expect(mood.cover).toBeGreaterThanOrEqual(0.9)
    expect(mood.gloom).toBeGreaterThan(0.4)
  })

  it('Regen wird mit dem Code stärker', () => {
    const light = skyMood(now({ code: 61, kind: 'rain' })).rain
    const heavy = skyMood(now({ code: 65, kind: 'rain' })).rain
    expect(light).toBeGreaterThan(0)
    expect(heavy).toBeGreaterThan(light)
    expect(heavy).toBeLessThanOrEqual(1)
  })

  it('Schnee fällt als Schnee, nicht als Regen', () => {
    const mood = skyMood(now({ code: 73, kind: 'snow' }))
    expect(mood.snow).toBeGreaterThan(0)
    expect(mood.rain).toBe(0)
  })

  it('Nebel hat keinen Niederschlag, aber Dunst', () => {
    const mood = skyMood(now({ code: 45, kind: 'fog' }))
    expect(mood.fog).toBeGreaterThan(0.5)
    expect(mood.rain).toBe(0)
  })

  it('bleibt in den Grenzen', () => {
    for (const code of [0, 1, 2, 3, 45, 51, 61, 65, 71, 75, 82, 95, 99, 123]) {
      const mood = skyMood(now({ code, kind: kindFromCode(code), cloudCover: 1 }))
      for (const value of Object.values(mood)) {
        expect(value).toBeGreaterThanOrEqual(0)
        expect(value).toBeLessThanOrEqual(1)
      }
    }
  })
})
