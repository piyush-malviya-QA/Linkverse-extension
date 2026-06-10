export interface Link {
  id: string;
  url: string;
  originalUrl?: string;
  status: 'ok' | 'dead' | 'unknown';
  errorDetail?: 'auth_gated' | 'bot_blocked' | 'rate_limited'
    | 'bad_request' | 'timeout' | 'connection_failed';
  title: string;
  description: string;
  domain: string;
  platform?: string;
  image?: string;
  favicon?: string;
  createdAt: string;
  lastCheckedAt?: string;
  pinned?: boolean;
  state?: 'unread' | 'archived';
  tags?: string[];
  author?: string;
  ignored?: boolean;
  collectionId?: string;
  resurfaceEnabled?: boolean;
  resurfaceIntervalIdx?: number;
  lastSurfacedAt?: string;
  nextResurfaceAt?: string;
  reminderChoice?: 'tomorrow' | '1week' | '1month';
  readAt?: string;
  skipResurface?: boolean;
  notificationId?: string;
}

export interface Collection {
  id: string;
  name: string;
  color?: string;
  sortOrder?: number;
  createdAt: string;
}

export interface SearchFilters {
  query?: string;
  tag?: string;
  collectionId?: string | null;
  domain?: string;
}
