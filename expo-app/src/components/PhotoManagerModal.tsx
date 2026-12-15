import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Modal,
  Pressable,
  Image,
  PanResponder,
  Animated,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Camera,
  ChevronDown,
  Plus,
  Star,
  Trash2,
  GripVertical,
} from "lucide-react-native";
import { apiDelete, apiGet, apiPatch, apiPost } from "../api";
import { pickAndUploadPhoto } from "../upload";
import { optimizeImageUrl } from "../lib/imageUrl";
import { useUser } from "../context/UserContext";
import { useI18n } from "../i18n";
import { AppLoader } from "./AppLoader";
import type { SessionUser } from "../types";

export type UserPhoto = {
  id: string;
  url: string;
  order_index: number;
};

type Props = {
  visible: boolean;
  user: SessionUser;
  onClose: () => void;
  onUpdate: (u: SessionUser) => void;
};

const MAX_SLOTS = 9;
const COLS = 3;

export function PhotoManagerModal({ visible, user, onClose, onUpdate }: Props) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { showToast } = useUser();
  const { t } = useI18n();

  const [photos, setPhotos] = useState<UserPhoto[]>([]);
  const [loading, setLoading] = useState(false);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const dragXY = useRef(new Animated.ValueXY()).current;
  const photosRef = useRef<UserPhoto[]>([]);
  photosRef.current = photos;

  const gridWidth = Math.min(windowWidth - 32, 440);
  const gap = 10;
  const cellSize = Math.floor((gridWidth - gap * (COLS - 1)) / COLS);
  const cellHeight = Math.round(cellSize * 1.18);

  const loadPhotos = useCallback(async () => {
    try {
      const list = await apiGet<UserPhoto[]>(`/api/users/${user.id}/photos`);
      const sorted = [...list].sort((a, b) => a.order_index - b.order_index);
      setPhotos(sorted);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  }, [user.id, showToast]);

  useEffect(() => {
    if (visible) void loadPhotos();
  }, [visible, loadPhotos]);

  const persistOrder = useCallback(
    async (ordered: UserPhoto[]) => {
      const normalized = ordered.map((p, idx) => ({ ...p, order_index: idx }));
      setPhotos(normalized);

      const mainUrl = normalized[0]?.url ?? user.avatar_url;
      if (mainUrl && mainUrl !== user.avatar_url) {
        onUpdate({ ...user, avatar_url: mainUrl });
      }

      try {
        const res = await apiPatch<{ ok: boolean; avatar_url?: string | null; photos?: UserPhoto[] }>(
          "/api/users/me/photos/reorder",
          {
            photos: normalized.map((p) => ({ id: p.id, order_index: p.order_index })),
          }
        );
        if (res.photos) {
          setPhotos(res.photos.sort((a, b) => a.order_index - b.order_index));
        }
        if (res.avatar_url !== undefined) {
          onUpdate({ ...user, avatar_url: res.avatar_url });
        }
        showToast(t("photos.reordered"), "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
        void loadPhotos();
      }
    },
    [user, onUpdate, showToast, t, loadPhotos]
  );

  const reorderByIndex = useCallback(
    (fromIndex: number, toIndex: number) => {
      const current = photosRef.current;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= current.length ||
        toIndex >= current.length
      ) {
        return;
      }
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      void persistOrder(next);
    },
    [persistOrder]
  );

  const uploadToSlot = useCallback(
    async (slotIndex: number) => {
      if (loading) return;
      setLoading(true);
      try {
        const uploaded = await pickAndUploadPhoto();
        if (!uploaded) return;

        const targetIndex = Math.min(slotIndex, photosRef.current.length);
        const created = await apiPost<UserPhoto>("/api/users/me/photos", {
          url: uploaded.url,
          public_id: uploaded.public_id,
          order_index: targetIndex,
        });

        const next = [...photosRef.current, created].sort((a, b) => a.order_index - b.order_index);
        setPhotos(next);

        if (targetIndex === 0 || next.length === 1) {
          onUpdate({ ...user, avatar_url: uploaded.url });
        }
        const me = await apiGet<SessionUser>("/api/auth/me").catch(() => null);
        if (me) onUpdate(me);
        showToast(t("common.done"), "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
      } finally {
        setLoading(false);
      }
    },
    [loading, user, onUpdate, showToast, t]
  );

  const handleDeletePhoto = useCallback(
    async (photoId: string) => {
      if (loading) return;
      setLoading(true);
      try {
        const res = await apiDelete<{ ok: boolean; avatar_url?: string | null }>(
          `/api/users/me/photos/${photoId}`
        );
        const remaining = photosRef.current
          .filter((p) => p.id !== photoId)
          .map((p, idx) => ({ ...p, order_index: idx }));
        setPhotos(remaining);
        if (res.avatar_url !== undefined) {
          onUpdate({ ...user, avatar_url: res.avatar_url });
        }
        showToast(t("photos.deleted"), "info");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
      } finally {
        setLoading(false);
      }
    },
    [loading, user, onUpdate, showToast, t]
  );

  const computeTargetSlot = useCallback(
    (startIndex: number, dx: number, dy: number): number => {
      const startRow = Math.floor(startIndex / COLS);
      const startCol = startIndex % COLS;
      const stepX = cellSize + gap;
      const stepY = cellHeight + gap;
      const nextCol = Math.max(0, Math.min(COLS - 1, Math.round(startCol + dx / stepX)));
      const nextRow = Math.max(0, Math.min(2, Math.round(startRow + dy / stepY)));
      const candidate = nextRow * COLS + nextCol;
      const maxFilled = Math.max(0, photosRef.current.length - 1);
      return Math.min(candidate, maxFilled);
    },
    [cellSize, cellHeight]
  );

  const createTileResponder = (index: number) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_e, g) =>
        index < photosRef.current.length &&
        (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6),
      onPanResponderGrant: () => {
        setDraggingIdx(index);
        setHoverIdx(index);
        dragXY.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: (_e, g) => {
        dragXY.setValue({ x: g.dx, y: g.dy });
        const target = computeTargetSlot(index, g.dx, g.dy);
        setHoverIdx(target);
      },
      onPanResponderRelease: (_e, g) => {
        const target = computeTargetSlot(index, g.dx, g.dy);
        setDraggingIdx(null);
        setHoverIdx(null);
        dragXY.setValue({ x: 0, y: 0 });
        if (target !== index) {
          reorderByIndex(index, target);
        }
      },
      onPanResponderTerminate: () => {
        setDraggingIdx(null);
        setHoverIdx(null);
        dragXY.setValue({ x: 0, y: 0 });
      },
    });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-black/75">
        <View
          style={{
            maxHeight: "90%",
            paddingBottom: Math.max(insets.bottom, 16) + 12,
          }}
          className="rounded-t-3xl border-t border-zinc-800 bg-zinc-950 px-4 pt-5"
        >
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <Camera size={17} color="#ec4899" />
              <Text className="text-lg font-black text-white">{t("photos.title")}</Text>
            </View>
            <Pressable
              onPress={onClose}
              className="h-9 w-9 items-center justify-center rounded-full bg-zinc-900"
            >
              <ChevronDown size={19} color="#ffffff" />
            </Pressable>
          </View>

          <Text className="mt-2 text-xs leading-5 text-zinc-400">
            {t("photos.dragHint")}
          </Text>

          <ScrollView
            scrollEnabled={draggingIdx === null}
            contentContainerStyle={{
              alignItems: "center",
              paddingTop: 16,
              paddingBottom: 24,
            }}
            showsVerticalScrollIndicator={false}
          >
            {loading ? (
              <View className="mb-3 flex-row items-center gap-2">
                <AppLoader size="xs" accentColor="#ec4899" />
                <Text className="text-xs text-zinc-400">{t("common.saving")}</Text>
              </View>
            ) : null}

            <View
              style={{
                width: gridWidth,
                flexDirection: "row",
                flexWrap: "wrap",
                gap,
              }}
            >
              {Array.from({ length: MAX_SLOTS }).map((_, index) => {
                const photo = photos[index] || null;
                const isMain = index === 0;
                const isDragging = draggingIdx === index;
                const isHover = hoverIdx === index && draggingIdx !== null && draggingIdx !== index;
                const thumbUrl = optimizeImageUrl(
                  photo?.url || (isMain && photos.length === 0 ? user.avatar_url : null),
                  "card"
                );
                const responder = photo ? createTileResponder(index) : null;

                return (
                  <Animated.View
                    key={photo?.id || `empty-${index}`}
                    {...(responder ? responder.panHandlers : {})}
                    style={[
                      {
                        width: cellSize,
                        height: cellHeight,
                        borderRadius: 18,
                        overflow: "hidden",
                        borderWidth: isHover || isMain ? 2 : 1,
                        borderColor: isHover
                          ? "#38bdf8"
                          : isMain
                            ? "#FF007F"
                            : "#27272a",
                        backgroundColor: "#111116",
                        zIndex: isDragging ? 99 : 1,
                      },
                      isDragging
                        ? {
                            transform: [
                              { translateX: dragXY.x },
                              { translateY: dragXY.y },
                              { scale: 1.05 },
                            ],
                            opacity: 0.92,
                          }
                        : undefined,
                    ]}
                  >
                    {thumbUrl ? (
                      <View className="flex-1 relative">
                        <Image
                          source={{ uri: thumbUrl }}
                          style={{ width: "100%", height: "100%" }}
                          resizeMode="cover"
                        />

                        {/* Sıra / Ana Fotoğraf rozeti */}
                        <View className="absolute top-1.5 left-1.5 flex-row items-center gap-1 rounded-full bg-black/75 px-2 py-0.5">
                          <GripVertical size={10} color="#e4e4e7" />
                          <Text className="text-[9px] font-black text-white">
                            {isMain ? t("photos.mainBadge") : `#${index + 1}`}
                          </Text>
                        </View>

                        {/* Alt aksiyon çubuğu: Ana Yap + Sil */}
                        {photo ? (
                          <View className="absolute bottom-1.5 left-1.5 right-1.5 flex-row items-center justify-between">
                            {!isMain ? (
                              <Pressable
                                onPress={() => reorderByIndex(index, 0)}
                                hitSlop={6}
                                className="flex-row items-center gap-1 rounded-full bg-black/80 border border-pink-500/60 px-2 py-1"
                              >
                                <Star size={10} color="#f472b6" fill="#f472b6" />
                                <Text className="text-[9px] font-bold text-pink-200">
                                  {t("photos.makeMain")}
                                </Text>
                              </Pressable>
                            ) : (
                              <View />
                            )}
                            <Pressable
                              onPress={() => void handleDeletePhoto(photo.id)}
                              hitSlop={6}
                              className="h-7 w-7 items-center justify-center rounded-full bg-black/80 border border-rose-500/50"
                            >
                              <Trash2 size={12} color="#fb7185" />
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    ) : (
                      <Pressable
                        onPress={() => void uploadToSlot(index)}
                        disabled={loading}
                        className="flex-1 items-center justify-center active:bg-zinc-900"
                      >
                        <View className="h-9 w-9 items-center justify-center rounded-full bg-zinc-900 border border-zinc-700">
                          <Plus size={18} color="#FF007F" />
                        </View>
                        <Text className="mt-1.5 text-[10px] font-bold text-zinc-400">
                          {t("photos.addSlot")}
                        </Text>
                      </Pressable>
                    )}
                  </Animated.View>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
