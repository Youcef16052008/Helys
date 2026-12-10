const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

export function Icon({ name, size = 20 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', ...base }
  switch (name) {
    case 'menu':
      return (
        <svg {...p}>
          <path d="M4 7h16" />
          <path d="M4 12h16" />
          <path d="M4 17h16" />
        </svg>
      )
    case 'layout':
      return (
        <svg {...p}>
          <rect x="3" y="3" width="7" height="9" rx="1" />
          <rect x="14" y="3" width="7" height="5" rx="1" />
          <rect x="14" y="12" width="7" height="9" rx="1" />
          <rect x="3" y="16" width="7" height="5" rx="1" />
        </svg>
      )
    case 'desk':
      return (
        <svg {...p}>
          <path d="M4 19V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11" />
          <path d="M4 13h16" />
          <path d="M9 19v-6" />
          <path d="M15 19v-6" />
        </svg>
      )
    case 'calendar':
      return (
        <svg {...p}>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18" />
          <path d="M8 3v4" />
          <path d="M16 3v4" />
        </svg>
      )
    case 'book':
      return (
        <svg {...p}>
          <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 0-3 3V4z" />
          <path d="M8 4v16" />
        </svg>
      )
    case 'bed':
      return (
        <svg {...p}>
          <path d="M3 18V9a2 2 0 0 1 2-2h6a3 3 0 0 1 3 3v8" />
          <path d="M3 14h18" />
          <path d="M21 18V12a2 2 0 0 0-2-2h-5" />
          <path d="M3 18h18" />
        </svg>
      )
    case 'users':
      return (
        <svg {...p}>
          <circle cx="9" cy="8" r="3" />
          <path d="M3 19a6 6 0 0 1 12 0" />
          <circle cx="17" cy="9" r="2.2" />
          <path d="M16.5 19a4.5 4.5 0 0 1 5-4.2" />
        </svg>
      )
    case 'receipt':
      return (
        <svg {...p}>
          <path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21V3z" />
          <path d="M9 8h6" />
          <path d="M9 12h6" />
          <path d="M9 16h3" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      )
    case 'search':
      return (
        <svg {...p}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
      )
    case 'plus':
      return (
        <svg {...p}>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      )
    case 'x':
      return (
        <svg {...p}>
          <path d="M6 6l12 12" />
          <path d="M18 6L6 18" />
        </svg>
      )
    case 'chevL':
      return (
        <svg {...p}>
          <path d="M15 5l-7 7 7 7" />
        </svg>
      )
    case 'chevR':
      return (
        <svg {...p}>
          <path d="M9 5l7 7-7 7" />
        </svg>
      )
    case 'chevU':
      return (
        <svg {...p}>
          <path d="M5 15l7-7 7 7" />
        </svg>
      )
    case 'chevD':
      return (
        <svg {...p}>
          <path d="M5 9l7 7 7-7" />
        </svg>
      )
    case 'print':
      return (
        <svg {...p}>
          <path d="M6 9V4h12v5" />
          <path d="M6 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1" />
          <rect x="6" y="14" width="12" height="6" />
        </svg>
      )
    case 'logout':
      return (
        <svg {...p}>
          <path d="M10 17l-5-5 5-5" />
          <path d="M5 12h11" />
          <path d="M14 5h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4" />
        </svg>
      )
    case 'globe':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <path d="M12 3a14 14 0 0 1 0 18" />
          <path d="M12 3a14 14 0 0 0 0 18" />
        </svg>
      )
    case 'check':
      return (
        <svg {...p}>
          <path d="M5 12l5 5L20 7" />
        </svg>
      )
    case 'alert':
      return (
        <svg {...p}>
          <path d="M12 4l9 16H3L12 4z" />
          <path d="M12 10v4" />
          <path d="M12 17h.01" />
        </svg>
      )
    case 'wrench':
      return (
        <svg {...p}>
          <path d="M14.5 6.2a5 5 0 0 0-6.3 6.3L3.8 17a2.2 2.2 0 0 0 3.1 3.1l4.5-4.5a5 5 0 0 0 6.3-6.3l-3.1 3.1-3.2-3.2 3.1-3z" />
        </svg>
      )
    case 'chart':
      return (
        <svg {...p}>
          <path d="M4 19V5" />
          <path d="M4 19h16" />
          <path d="M8 16v-5" />
          <path d="M12 16V8" />
          <path d="M16 16v-8" />
        </svg>
      )
    case 'cash':
      return (
        <svg {...p}>
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M7 10v4" />
          <path d="M17 10v4" />
        </svg>
      )
    case 'broom':
      return (
        <svg {...p}>
          <path d="M5 20l7-7" />
          <path d="M14 4l6 6" />
          <path d="M9 15l-5 2 2 5 6-6" />
          <path d="M12 10l2 2" />
        </svg>
      )
    case 'door':
      return (
        <svg {...p}>
          <path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
          <path d="M4 21h16" />
          <path d="M14 12h.01" />
        </svg>
      )
    case 'user':
      return (
        <svg {...p}>
          <circle cx="12" cy="8" r="3.2" />
          <path d="M5 19a7 7 0 0 1 14 0" />
        </svg>
      )
    case 'arrow':
      return (
        <svg {...p}>
          <path d="M5 12h14" />
          <path d="M13 6l6 6-6 6" />
        </svg>
      )
    case 'download':
      return (
        <svg {...p}>
          <path d="M12 4v12" />
          <path d="M7 11l5 5 5-5" />
          <path d="M5 20h14" />
        </svg>
      )
    case 'upload':
      return (
        <svg {...p}>
          <path d="M12 20V8" />
          <path d="M7 13l5-5 5 5" />
          <path d="M5 4h14" />
        </svg>
      )
    case 'info':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v6" />
          <path d="M12 8h.01" />
        </svg>
      )
    case 'moon':
      return (
        <svg {...p}>
          <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z" />
        </svg>
      )
    case 'sun':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M5 12H3M21 12h-2M6.2 6.2l1.4 1.4M16.4 16.4l1.4 1.4M6.2 17.8l1.4-1.4M16.4 7.6l1.4-1.4" />
        </svg>
      )
    case 'mail':
      return (
        <svg {...p}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 7l9 6 9-6" />
        </svg>
      )
    case 'bell':
      return (
        <svg {...p}>
          <path d="M6 9a6 6 0 0 1 12 0c0 7 2 8 2 8H4s2-1 2-8" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
      )
    case 'fork':
      return (
        <svg {...p}>
          <path d="M5 3v7a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3" />
          <path d="M7 12v9" />
          <path d="M11 3v4" />
          <path d="M15 3c2 0 4 2 4 5v13" />
          <path d="M15 8h4" />
        </svg>
      )
    case 'lock':
      return (
        <svg {...p}>
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      )
    case 'trash':
      return (
        <svg {...p}>
          <path d="M3 6h18" />
          <path d="M8 6V4h8v2" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          <path d="M10 11v6M14 11v6" />
        </svg>
      )
    default:
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="8" />
        </svg>
      )
  }
}
