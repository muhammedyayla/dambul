import type { MapBounds } from "../lib/mapCluster";

export type MapUser = {
  id: string;
  name: string;
  avatar_url: string | null;
  lat: number;
  lng: number;
  city?: string | null;
  age?: number | null;
  gender?: string | null;
  height?: number | null;
  distance_km?: number | null;
  is_verified?: boolean;
  live_vibe?: string | null;
};

export type MapVibe = {
  id: string;
  user_id: string;
  title: string;
  emoji?: string | null;
  location_tag: string | null;
  lat?: number | null;
  lng?: number | null;
  category?: string | null;
  created_at: string;
  author_name: string;
  author_avatar: string | null;
  author_city?: string | null;
  author_verified?: boolean;
  message_count?: number;
  last_message?: string | null;
};

export type DestinationPin = {
  latitude: number;
  longitude: number;
  title: string;
};

export type DiscoveryMapHandle = {
  flyTo: (lat: number, lng: number, zoomOrDelta?: { zoom?: number; delta?: number }) => void;
};

export type DiscoveryMapProps = {
  initialLat: number;
  initialLng: number;
  initialZoom: number;
  users: MapUser[];
  vibes: MapVibe[];
  destinationMarker: DestinationPin | null;
  pickedSpot?: { lat: number; lng: number; label?: string; emoji?: string } | null;
  onUserPress: (userId: string) => void;
  onVibePress: (vibeId: string) => void;
  onBoundsChange?: (bounds: MapBounds) => void;
  onMapPress?: (coords: { lat: number; lng: number }) => void;
};
