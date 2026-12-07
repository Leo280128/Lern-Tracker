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
