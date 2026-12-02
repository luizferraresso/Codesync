export type IconName = 'home' | 'compass' | 'user' | 'calendar' | 'search' | 'heart' | 'edit' | 'lock' | 'message' | 'building' | 'check' | 'chevron' | 'back' | 'refresh' | 'image' | 'shield' | 'list' | 'logout' | 'pin';
const paths: Record<IconName, string> = {
  home: 'm3 10 9-7 9 7v10H3V10Zm6 10v-7h6v7',
  compass: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-5-4-3 6-5 2 2-5 6-3Z',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2Zm2-3v6M17 2v6M3 11h18M7 15h3m4 0h3m-10 3h3',
  search: 'm21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
  edit: 'm16 3 5 5-12 12-6 1 1-6L16 3Zm-3 3 5 5',
  lock: 'M6 10h12a2 2 0 0 1 2 2v9H4v-9a2 2 0 0 1 2-2Zm1 0V7a5 5 0 0 1 10 0v3m-5 5v2',
  message: 'M21 4H3v14h5l4 4v-4h9V4ZM7 9h10M7 13h6',
  building: 'M3 21h18M6 21V5l6-3 6 3v16M9 8h1m4 0h1m-6 4h1m4 0h1m-5 9v-5h4v5',
  check: 'm5 12 4 4L19 6',
  chevron: 'm9 5 7 7-7 7',
  back: 'm14 5-7 7 7 7',
  refresh: 'M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 13 2M5 16a8 8 0 0 0 13 2',
  image: 'M3 3h18v18H3V3Zm0 14 6-6 5 5 3-3 4 4M17 7h.01',
  shield: 'm12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4Zm-4 10 3 3 5-6',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01',
  logout: 'M9 3H3v18h6m5-14 5 5-5 5M8 12h13',
  pin: 'M19 9c0 6-7 13-7 13S5 15 5 9a7 7 0 0 1 14 0Zm-4 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
};
export default function Icon({ name, size = 22, className, filled = false }: { name: IconName; size?: number; className?: string; filled?: boolean }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className}><path d={paths[name]} /></svg>;
}
