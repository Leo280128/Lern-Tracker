type IconName =
  | 'home'
  | 'write'
  | 'chart'
  | 'calendar'
  | 'flag'
  | 'settings'
  | 'play'
  | 'pause'
  | 'plus'
  | 'sun'
  | 'moon'
  | 'check'
  | 'arrowLeft'
  | 'arrowRight'
  | 'target'
  | 'clock'
  | 'list'
  | 'book'
  | 'sync'
  | 'user'
  | 'palette'
  | 'archive'
  | 'search'
  | 'chevron'
  | 'grid'
  | 'dots'
  | 'tasks'
  | 'pin'
  | 'pipette'
  | 'swap'
  | 'gear'
  | 'expand'
  | 'shrink'

interface Props {
  name: IconName
  size?: number
  strokeWidth?: number
  className?: string
}

/** Schlanke Strich-Icons, einheitlich auf einem 24er-Raster. */
const PATHS: Record<IconName, JSX.Element> = {
  home: (
    <>
      <path d="M3.5 10.2 12 3.6l8.5 6.6" />
      <path d="M5.5 9v10.4h13V9" />
      <path d="M9.8 19.4v-5.6h4.4v5.6" />
    </>
  ),
  write: (
    <>
      <path d="M4 20h4.3l9.4-9.4a2.1 2.1 0 0 0 0-3l-1.3-1.3a2.1 2.1 0 0 0-3 0L4 15.7Z" />
      <path d="M14.2 6.6 17.4 9.8" />
    </>
  ),
  chart: (
    <>
      <path d="M4 4v15.2a.8.8 0 0 0 .8.8H20" />
      <path d="M7.8 15.6v-3.2" />
      <path d="M11.9 15.6V8.4" />
      <path d="M16 15.6v-5.4" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.6" y="5.2" width="16.8" height="15.2" rx="2.6" />
      <path d="M3.6 10h16.8" />
      <path d="M8.4 3.6v3M15.6 3.6v3" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V4" />
      <path d="M6 4.6h9.6l-1.8 3.6 1.8 3.6H6" />
    </>
  ),
  expand: (
    <>
      <path d="M4 9.2V4h5.2M20 9.2V4h-5.2M4 14.8V20h5.2M20 14.8V20h-5.2" />
    </>
  ),
  shrink: (
    <>
      <path d="M9.2 4v5.2H4M14.8 4v5.2H20M9.2 20v-5.2H4M14.8 20v-5.2H20" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
  settings: (
    <>
      <path d="M3.8 7.4h5M13.4 7.4h6.8" />
      <path d="M3.8 16.6h6.8M15.2 16.6h5" />
      <circle cx="11.2" cy="7.4" r="2.3" />
      <circle cx="12.8" cy="16.6" r="2.3" />
    </>
  ),
  play: <path d="M8.5 5.6 18 12l-9.5 6.4Z" />,
  pause: <path d="M9.4 5.6v12.8M14.6 5.6v12.8" />,
  plus: <path d="M12 5.2v13.6M5.2 12h13.6" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.6v2.2M12 19.2v2.2M21.4 12h-2.2M4.8 12H2.6M18.6 5.4l-1.6 1.6M7 17l-1.6 1.6M18.6 18.6 17 17M7 7 5.4 5.4" />
    </>
  ),
  moon: <path d="M20 13.4A8.2 8.2 0 0 1 10.6 4a8.2 8.2 0 1 0 9.4 9.4Z" />,
  check: <path d="M5.2 12.6l4.4 4.4 9.2-10" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <circle cx="12" cy="12" r="3.4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.2V12l3.4 2.1" />
    </>
  ),
  list: (
    <>
      <path d="M8.6 6.6h11M8.6 12h11M8.6 17.4h11" />
      <path d="M4.6 6.6h.01M4.6 12h.01M4.6 17.4h.01" />
    </>
  ),
  book: (
    <>
      <path d="M5 4.6h9.4a3 3 0 0 1 3 3v11.8H8a3 3 0 0 1-3-3Z" />
      <path d="M17.4 19.4H8a3 3 0 0 0-3 3" />
    </>
  ),
  sync: (
    <>
      <path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6" />
      <path d="M17.7 3v3.4h-3.4M6.3 21v-3.4h3.4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.4" r="3.8" />
      <path d="M4.8 20c0-3.6 3.2-5.6 7.2-5.6s7.2 2 7.2 5.6" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3.6a8.4 8.4 0 0 0 0 16.8c1.4 0 2-1 2-1.8 0-1.6-1.4-1.8-1.4-3 0-.9.7-1.6 1.7-1.6h1.9a4.2 4.2 0 0 0 4.2-4.2c0-3.6-3.6-6.2-8.4-6.2Z" />
      <path d="M7.8 11.2h.01M10.6 7.8h.01M14.6 7.8h.01" />
    </>
  ),
  archive: (
    <>
      <path d="M3.8 5.6h16.4v3.6H3.8z" />
      <path d="M5.4 9.2v9.2h13.2V9.2" />
      <path d="M10 12.6h4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.4" />
      <path d="m15.8 15.8 3.6 3.6" />
    </>
  ),
  chevron: <path d="m8.6 10.4 3.4 3.4 3.4-3.4" />,
  grid: (
    <>
      <path d="M4.6 4.6h5.6v5.6H4.6zM13.8 4.6h5.6v5.6h-5.6zM4.6 13.8h5.6v5.6H4.6zM13.8 13.8h5.6v5.6h-5.6z" />
    </>
  ),
  arrowLeft: (
    <>
      <path d="M19 12H5.6" />
      <path d="M11 5.8 4.8 12l6.2 6.2" />
    </>
  ),
  arrowRight: (
    <>
      <path d="M5 12h13.4" />
      <path d="M13 5.8 19.2 12 13 18.2" />
    </>
  ),
  /* Drei Punkte: gefüllt statt gestrichelt, sonst sind es drei Ringe. */
  dots: (
    <>
      <circle cx="5.6" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="18.4" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  tasks: (
    <>
      <path d="M4.4 7.2 6.2 9l3.2-3.4" />
      <path d="M4.4 16.4 6.2 18.2l3.2-3.4" />
      <path d="M12.6 7.4h7M12.6 16.6h7" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21.2s6.6-6.1 6.6-10.6a6.6 6.6 0 1 0-13.2 0C5.4 15.1 12 21.2 12 21.2Z" />
      <circle cx="12" cy="10.4" r="2.4" />
    </>
  ),
  pipette: (
    <>
      <path d="m13.4 7.2 3.4 3.4" />
      <path d="M15.1 5.5a2.4 2.4 0 0 1 3.4 3.4l-1.1 1.1-3.4-3.4Z" />
      <path d="m14.4 8.2-7 7v3.4h3.4l7-7" />
    </>
  ),
  swap: (
    <>
      <path d="m8.4 9.6 3.6-3.6 3.6 3.6" />
      <path d="m8.4 14.4 3.6 3.6 3.6-3.6" />
    </>
  ),
}

export function Icon({ name, size = 22, strokeWidth = 1.7, className }: Props) {
  const filled = name === 'play'
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}
