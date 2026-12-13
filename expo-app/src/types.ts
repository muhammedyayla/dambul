export type SessionUser = {
  id: string;
  name: string;
  avatar_url: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  height: number | null;
  gender: string | null;
  bio: string | null;
  tags: string[];
  personality_humor: number;
  personality_energy: number;
  personality_lifestyle: number;
  personality_first_step: number;
  personality_love_language: number;
  personality_weekend: number;
  show_on_map: boolean;
  pref_gender: string;
  pref_age_min: number;
  pref_age_max: number;
  pref_distance_km: number;
  pref_height_min: number;
  pref_height_max: number;
  vibration_enabled: boolean;
  notifications_enabled: boolean;
  read_receipts_enabled?: boolean;
  birth_date: string | null;
  extra_photos: unknown;
  abstract_qa: unknown;
  email?: string | null;
  role?: "user" | "admin" | string;
  is_verified?: boolean;
  is_banned?: boolean;
  completionPercent?: number;
  missingPhotosCount?: number;
  preferred_gender?: string | null;
  languages?: string[] | null;
  looking_for?: string | null;
  live_vibe?: string | null;
  personality_type?: string | null;
  alcohol_habit?: string | null;
  smoking_habit?: string | null;
  education_level?: string | null;
  family_plans?: string | null;
  communication_style?: string | null;
  pets?: string | null;
  zodiac_sign?: string | null;
  lifestyle_tags?: string[] | null;
  favorite_activities?: string[] | null;
  sports?: string[] | null;
  spotify_username?: string | null;
  favorite_song?: string | null;
  favorite_artist?: string | null;
  music_genres?: string[] | null;
  free_now_until?: string | null;
  free_now_activity?: string | null;
};

export type PublicAppConfig = {
  default_map_zoom: number;
  max_discovery_distance_km: number;
  vibe_ttl_hours: number;
  maintenance_mode: boolean;
  allow_new_signups: boolean;
};

export const DEFAULT_PUBLIC_CONFIG: PublicAppConfig = {
  default_map_zoom: 11,
  max_discovery_distance_km: 50,
  vibe_ttl_hours: 24,
  maintenance_mode: false,
  allow_new_signups: true,
};

export function profileComplete(u: SessionUser): boolean {
  return Boolean(u.city && u.lat != null && u.lng != null);
}

export type PersonalityKey =
  | "personality_humor"
  | "personality_energy"
  | "personality_lifestyle"
  | "personality_first_step"
  | "personality_love_language"
  | "personality_weekend";
