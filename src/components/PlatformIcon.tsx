import { PlatformId } from '../types';

interface PlatformIconProps {
  platformId: PlatformId;
  className?: string;
}

export function PlatformIcon({ platformId, className = 'w-4 h-4' }: PlatformIconProps) {
  switch (platformId) {
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M16.6 5.82s.51.5 0 0A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48Z" />
        </svg>
      );
    case 'instagram_reels':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <path d="M3 9h18" />
          <path d="m9 3 2.5 6" />
          <path d="m14.5 3 2.5 6" />
          <polygon points="10 12.5 15 15 10 17.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'youtube_shorts':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M16.5 4.2a3.3 3.3 0 0 1 1.6 6.2l-1.1.6.9.5a3.3 3.3 0 0 1 .2 5.7l-7.2 4a3.3 3.3 0 0 1-3.3-5.7l1.1-.6-.9-.5a3.3 3.3 0 0 1-.2-5.7l7.2-4c.5-.3 1.1-.5 1.7-.5Z" />
          <polygon points="10.5 9.5 15 12 10.5 14.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="2.5" y="5" width="19" height="14" rx="4" />
          <polygon points="10 9 15.5 12 10 15" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 11v5" />
          <path d="M8 8v.01" />
          <path d="M12 16v-5" />
          <path d="M16 16v-3a2 2 0 0 0-4 0" />
        </svg>
      );
    case 'x_twitter':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M18.244 3H21l-6.56 7.498L22.15 21h-6.04l-4.73-6.186L5.97 21H3.21l7.02-8.02L2.85 3h6.19l4.27 5.646L18.244 3Zm-1.06 16.2h1.68L7.9 4.71H6.1l11.084 14.49Z" />
        </svg>
      );
    case 'kwai':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="3" y="5" width="13" height="14" rx="3" />
          <path d="m16 10 5-3v10l-5-3" />
        </svg>
      );
    case 'facebook_reels':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M13 21v-8h2.6l.4-3H13V8.2c0-.9.3-1.4 1.5-1.4H16V4.2c-.3 0-1.2-.2-2.2-.2-2.2 0-3.8 1.3-3.8 3.8V10H7.5v3H10v8" />
        </svg>
      );
  }
}
