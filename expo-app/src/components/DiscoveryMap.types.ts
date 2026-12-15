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
  cinematicFlyToLocation: (lat: number, lng: number, targetZoom?: number) => void;
};

export type MapCrossingSpot = {
  place: string;
  lat: number;
  lng: number;
  distance_m?: number | null;
  at: string;
};

export type MapCrossing = {
  id: string;
  crossing_count: number;
  last_location_name: string | null;
  last_lat: number | null;
  last_lng: number | null;
  spots: MapCrossingSpot[];
  last_crossed_at: string;
  thread_id?: string | null;
  user: {
    id: string;
    name: string;
    age: number | null;
    city: string | null;
    is_verified: boolean;
    avatar_url: string | null;
    live_vibe: string | null;
  };
};

export type DiscoveryMapProps = {
  initialLat: number;
  initialLng: number;
  initialZoom: number;
  users: MapUser[];
  vibes: MapVibe[];
  crossings?: MapCrossing[];
  destinationMarker: DestinationPin | null;
  pickedSpot?: { lat: number; lng: number; label?: string; emoji?: string } | null;
  onUserPress: (userId: string) => void;
  onVibePress: (vibeId: string) => void;
  onCrossingPress?: (crossing: MapCrossing) => void;
  onBoundsChange?: (bounds: MapBounds) => void;
  onMapPress?: (coords: { lat: number; lng: number }) => void;
};
