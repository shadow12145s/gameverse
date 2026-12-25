export type UserRole = 'USER' | 'DEVELOPER' | 'ADMIN';
export type PublishStatus = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
export type SourceType = 'URL' | 'ZIP' | 'GITHUB' | 'MANUAL';
export type LaunchMode = 'EMBED_ONLY' | 'EXTERNAL_ONLY' | 'BOTH' | 'AUTO_FALLBACK';
export type AvailabilityStatus =
  | 'PENDING_URL'
  | 'PENDING_VERIFICATION'
  | 'VERIFIED_LIVE'
  | 'FRAME_BLOCKED_EXTERNAL_ONLY'
  | 'UNREACHABLE';

export interface DeveloperProfile {
  studioName: string;
  websiteUrl: string | null;
  bio: string | null;
  verified: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: UserRole;
  avatarUrl: string | null;
  bio: string | null;
  isActive: boolean;
  createdAt: string;
  developerProfile?: DeveloperProfile | null;
}

export interface GameCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string | null;
  accentColor: string | null;
  gameCount?: number;
}

export interface GamePlatform {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
}

export interface GameUrls {
  originalUrl: string | null;
  embedUrl: string | null;
  externalUrl: string | null;
  hostedEntryUrl: string | null;
  repoUrl: string | null;
  websiteDomain: string | null;
  iframePermitted: boolean | null;
  xFrameOptions: string | null;
  cspFrameAncestors: string | null;
  lastHttpStatus: number | null;
  lastCheckError: string | null;
  lastCheckedAt: string | null;
  robotsNote: string | null;
}

export interface Game {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  gameType: string | null;
  developerName: string;
  category: { id: string; slug: string; name: string; accentColor: string | null };
  sourceType: SourceType;
  publishStatus: PublishStatus;
  availabilityStatus: AvailabilityStatus;
  launchMode: LaunchMode;
  isFeatured: boolean;
  isTrending: boolean;
  thumbnailUrl: string | null;
  bannerUrl: string | null;
  faviconUrl: string | null;
  controls: string | null;
  tags: string[];
  currentVersion: string;
  viewCount: number;
  playCount: number;
  downloadCount: number;
  averageRating: number;
  ratingCount: number;
  urls: GameUrls;
  platforms: GamePlatform[];
  hasDownloadablePackage: boolean;
  lastVerifiedAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GameVersion {
  id: string;
  version: string;
  changelog: string | null;
  entryFile: string | null;
  sizeBytes: number;
  isActive: boolean;
  isHosted: boolean;
  createdAt: string;
}

export interface GameReview {
  id: string;
  title: string;
  body: string;
  rating: number;
  createdAt: string;
  author: {
    id: string;
    displayName: string;
    username: string;
    avatarUrl: string | null;
  };
}

export interface FetchedMetadata {
  requestedUrl: string;
  finalUrl: string;
  websiteDomain: string;
  httpStatus: number;
  title: string | null;
  ogTitle: string | null;
  description: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
  siteName: string | null;
  robotsAllowed: boolean;
  robotsNote: string;
  iframePermitted: boolean | null;
  xFrameOptions: string | null;
  cspFrameAncestors: string | null;
  frameVerdict: string;
  warnings: string[];
  suggestedLaunchMode: 'BOTH' | 'EXTERNAL_ONLY' | 'AUTO_FALLBACK';
  httpsUsed: boolean;
  redirectChain: string[];
}

export interface PaginatedGames {
  items: Game[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
