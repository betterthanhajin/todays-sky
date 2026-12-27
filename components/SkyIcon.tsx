const icons = {
  share: <path d="M12 15V2m-5 5 5-5 5 5M6 10H4.6c-.9 0-1.6.7-1.6 1.6v8.1C3 21 4 22 5.3 22h13.4c1.3 0 2.3-1 2.3-2.3v-8.1c0-.9-.7-1.6-1.6-1.6H18"/>,
  link: <path d="m9 15 6-6m-5-2 2-2a5 5 0 1 1 7 7l-2 2m-3 3-2 2a5 5 0 1 1-7-7l2-2"/>,
  eye: <><path d="M2 12Q12-4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3.1"/></>,
  crescent: <>
    <path d="M13 2.8A9.3 9.3 0 1 0 21.2 15a8.8 8.8 0 0 1-8.2-12.2Z"/>
    <path fill="currentColor" stroke="none" d="m18 3 1.2 3.2L22.5 7.5 19.2 8.8 18 12l-1.3-3.2-3.2-1.3 3.2-1.3Z"/>
  </>,
  calendar: <>
    <rect x="3.3" y="5" width="17.4" height="16" rx="3.2" />
    <path d="M8 3v4m8-4v4M3.5 10h17M8 14h1m3 0h1m3 0h.1M8 17h1m3 0h1" />
  </>,
  down: <path d="m6 9 6 6 6-6" />,
  sky: <><path d="M2 16h20M5.5 20h13M5 16a7 7 0 0 1 14 0M12 3v2M4.1 6.9l1.5 1.5M20 6.9l-1.5 1.5"/></>,
  constellation: <>
    <path d="m3.7 15 5-9 6 4.5 5-6m-5 6L18 19" />
    <g fill="currentColor">
      <circle cx="3.7" cy="15" r="1.45" /><circle cx="8.7" cy="6" r="1.5" />
      <circle cx="14.7" cy="10.5" r="1.5" /><circle cx="19.7" cy="4.5" r="1" /><circle cx="18" cy="19" r="1.4" />
    </g>
  </>,
  earth: <><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4.25" ry="9"/><path d="M3 12h18M5.5 6.2q6.5 2.8 13 0M5.5 17.8q6.5-2.8 13 0"/></>,
  pin: <><path d="M20 10c0 5.5-8 12-8 12S4 15.5 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/></>,
  sunrise: <path d="M2 18h20M5 21h14M6 18a6 6 0 0 1 12 0M12 8V2m-3 3 3-3 3 3M3 10l1.8 1.8M21 10l-1.8 1.8"/>,
  sunset: <path d="M2 18h20M5 21h14M6 18a6 6 0 0 1 12 0M12 2v6M9 5l3 3 3-3M3 10l1.8 1.8M21 10l-1.8 1.8"/>,
  clock: <path d="M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v5l3 2"/>,
  close: <path d="M5 5l14 14M19 5 5 19"/>,
  locate: <><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3m10 7h-3m-7 7v3M2 12h3"/></>,
  left: <path d="m15 6-6 6 6 6"/>,
  right: <path d="m9 6 6 6-6 6"/>,
};

export default function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}
