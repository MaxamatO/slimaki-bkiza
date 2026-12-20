export function Snail({ color = '#7147eb', className = '' }: { color?: string; className?: string }) {
  return <svg viewBox="0 0 220 140" className={className} aria-hidden="true">
    <path d="M22 116h176" stroke="currentColor" strokeOpacity=".09" strokeWidth="3" strokeLinecap="round" />
    <path d="M39 104c18-1 35-3 50-8l51-10 24-19c11-9 24-4 23 10l-1 18 17 10c6 4 3 10-4 10H56c-17 0-25-3-17-11Z" fill="#d9ddb5" />
    <path d="m169 71-1-24m15 22 10-22" stroke="#a9b084" strokeWidth="5" strokeLinecap="round" />
    <circle cx="167" cy="44" r="5" fill="#343647" /><circle cx="195" cy="44" r="5" fill="#343647" />
    <circle cx="104" cy="73" r="43" fill={color} />
    <circle cx="99" cy="66" r="32" fill="white" fillOpacity=".13" />
    <path d="M131 83c-4 18-34 25-46 7-14-20-4-42 14-44 17-2 29 9 26 23-3 13-21 17-27 6-4-7 0-13 6-13" fill="none" stroke="white" strokeOpacity=".76" strokeWidth="5" strokeLinecap="round" />
    <path d="M178 93c4 4 8 4 11 0" fill="none" stroke="#6e7652" strokeWidth="2.5" strokeLinecap="round" />
  </svg>;
}
