import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
  Alert,
  Animated,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import type { ImagePickerAsset } from "expo-image-picker";
import {
  Camera,
  MapPin,
  Check,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Disc3,
  Heart,
  Sliders,
  User as UserIcon,
  SkipForward,
} from "lucide-react-native";
import { apiPatch, apiPost } from "../src/api";
import { uploadImageAsset } from "../src/upload";
import { PersonalitySliders } from "../src/components/PersonalitySliders";
import { AnimatedSlider } from "../src/components/AnimatedSlider";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import {
  ALCOHOL_OPTIONS,
  COMMUNICATION_STYLES,
  EDUCATION_OPTIONS,
  LIFESTYLE_TAGS,
  LOOKING_FOR_OPTIONS,
  PERSONALITY_TYPES,
  PETS_OPTIONS,
  SMOKING_OPTIONS,
  ZODIAC_SIGNS,
} from "../src/constants/profileOptions";

const POPULAR_CITIES = [
  { label: "İstanbul", lat: 41.0082, lng: 28.9784 },
  { label: "Ankara", lat: 39.9334, lng: 32.8597 },
  { label: "İzmir", lat: 38.4237, lng: 27.1428 },
  { label: "Antalya", lat: 36.8969, lng: 30.7133 },
  { label: "Bursa", lat: 40.1885, lng: 29.061 },
  { label: "Eskişehir", lat: 39.7767, lng: 30.5206 },
];

const MUSIC_GENRES = [
  "Türkçe Pop",
  "Türkçe Alternatif",
  "Indie Rock",
  "Elektronik",
  "Rap / Hip-Hop",
  "R&B",
  "Rock",
  "House",
  "Lo-Fi",
  "Caz",
  "Akustik",
  "Pop",
];

function ageToBirthDate(age: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - age);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const TOTAL_STEPS = 4;

export default function OnboardingScreen() {
  const router = useRouter();
  const { user, setUser, refreshUser, showToast } = useUser();
  const { t } = useI18n();

  const [step, setStep] = useState<number>(1);
  const scrollRef = useRef<any>(null);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const progressAnim = useRef(new Animated.Value(1 / TOTAL_STEPS)).current;

  // Step 1 — Core Profile
  const [name, setName] = useState(user?.name || "");
  const [city, setCity] = useState(user?.city || "İstanbul");
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: user?.lat ?? 41.0082,
    lng: user?.lng ?? 28.9784,
  });
  const [age, setAge] = useState(24);
  const [heightCm, setHeightCm] = useState(user?.height || 175);
  const [gender, setGender] = useState<"female" | "male" | null>(
    user?.gender === "female" || user?.gender === "male" ? user.gender : null
  );
  const [prefGender, setPrefGender] = useState<"female" | "male" | "everyone">(
    (user?.pref_gender as "female" | "male" | "everyone") || "everyone"
  );
  const [imageUri, setImageUri] = useState<string | null>(user?.avatar_url || null);
  const [pickedAsset, setPickedAsset] = useState<ImagePickerAsset | null>(null);

  // Step 2 — Personality & Bio
  const [bio, setBio] = useState(user?.bio || "");
  const [personality, setPersonality] = useState({
    personality_humor: user?.personality_humor ?? 55,
    personality_energy: user?.personality_energy ?? 60,
    personality_lifestyle: user?.personality_lifestyle ?? 50,
    personality_first_step: user?.personality_first_step ?? 50,
    personality_love_language: user?.personality_love_language ?? 65,
    personality_weekend: user?.personality_weekend ?? 55,
  });

  // Step 3 — Profile Details (Optional)
  const [lookingFor, setLookingFor] = useState<string | null>(user?.looking_for || null);
  const [zodiacSign, setZodiacSign] = useState<string | null>(user?.zodiac_sign || null);
  const [personalityType, setPersonalityType] = useState<string | null>(user?.personality_type || null);
  const [alcoholHabit, setAlcoholHabit] = useState<string | null>(user?.alcohol_habit || null);
  const [smokingHabit, setSmokingHabit] = useState<string | null>(user?.smoking_habit || null);
  const [educationLevel, setEducationLevel] = useState<string | null>(user?.education_level || null);
  const [communicationStyle, setCommunicationStyle] = useState<string | null>(
    user?.communication_style || null
  );
  const [pets, setPets] = useState<string | null>(user?.pets || null);
  const [lifestyleTags, setLifestyleTags] = useState<string[]>(user?.lifestyle_tags || []);

  // Step 4 — Spotify Connect (MakroMusic style — no manual song entry!)
  const [spotifyUsername, setSpotifyUsername] = useState(user?.spotify_username || "");
  const [musicGenres, setMusicGenres] = useState<string[]>(user?.music_genres || []);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    Animated.spring(progressAnim, {
      toValue: step / TOTAL_STEPS,
      useNativeDriver: false,
      tension: 120,
      friction: 18,
    }).start();

    fadeAnim.setValue(0.35);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    }).start();
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, [step, fadeAnim, progressAnim]);

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t("onboarding.permissionTitle"), t("onboarding.permissionGallery"));
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.78,
      base64: true,
      exif: false,
    });
    if (!res.canceled && res.assets && res.assets.length > 0) {
      setImageUri(res.assets[0].uri);
      setPickedAsset(res.assets[0]);
      setErrorMsg(null);
    }
  };

  const validateStep1 = (): boolean => {
    setErrorMsg(null);
    if (!imageUri) {
      setErrorMsg(t("onboarding.photoRequired"));
      return false;
    }
    if (!name.trim()) {
      setErrorMsg(t("onboarding.nameRequired"));
      return false;
    }
    if (!city.trim()) {
      setErrorMsg(t("onboarding.cityRequired"));
      return false;
    }
    if (!gender) {
      setErrorMsg(t("onboarding.genderRequired"));
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (step === 1 && !validateStep1()) return;
    setErrorMsg(null);
    if (step < TOTAL_STEPS) {
      setStep((s) => s + 1);
    }
  };

  const toggleTag = (tag: string, list: string[], setter: (v: string[]) => void, max: number) => {
    if (list.includes(tag)) {
      setter(list.filter((x) => x !== tag));
    } else if (list.length < max) {
      setter([...list, tag]);
    }
  };

  const handleSubmit = async (skipRemaining = false) => {
    if (!validateStep1()) {
      setStep(1);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      let avatar_url = imageUri;
      let uploadedPublicId: string | undefined;

      if (pickedAsset) {
        const uploaded = await uploadImageAsset(pickedAsset);
        if (!uploaded?.url) {
          throw new Error(t("onboarding.uploadFailed"));
        }
        avatar_url = uploaded.url;
        uploadedPublicId = uploaded.public_id || undefined;
      }

      const cleanSpotify = spotifyUsername.trim().replace(/^@+/, "");

      const payload: Record<string, unknown> = {
        name: name.trim(),
        city: city.trim(),
        lat: coords.lat,
        lng: coords.lng,
        birth_date: ageToBirthDate(age),
        height: heightCm,
        gender,
        pref_gender: prefGender,
        preferred_gender: prefGender,
        avatar_url,
        tags: lifestyleTags.slice(0, 5),
        ...personality,
      };

      if (!skipRemaining || bio.trim()) {
        payload.bio = bio.trim() || null;
      }
      if (lookingFor) payload.looking_for = lookingFor;
      if (zodiacSign) payload.zodiac_sign = zodiacSign;
      if (personalityType) payload.personality_type = personalityType;
      if (alcoholHabit) payload.alcohol_habit = alcoholHabit;
      if (smokingHabit) payload.smoking_habit = smokingHabit;
      if (educationLevel) payload.education_level = educationLevel;
      if (communicationStyle) payload.communication_style = communicationStyle;
      if (pets) payload.pets = pets;
      if (lifestyleTags.length > 0) payload.lifestyle_tags = lifestyleTags;
      if (cleanSpotify) payload.spotify_username = cleanSpotify;
      if (musicGenres.length > 0) payload.music_genres = musicGenres;

      await apiPatch("/api/users/me", payload);

      if (uploadedPublicId && avatar_url) {
        await apiPost("/api/users/me/photos", {
          url: avatar_url,
          public_id: uploadedPublicId,
          order_index: 0,
        }).catch(() => undefined);
      }

      // ÖNEMLİ: UserContext'i anında güncelle ki map ekranı eski state yüzünden /gender döngüsüne sokmasın!
      setUser((prev) =>
        prev
          ? {
              ...prev,
              name: name.trim(),
              city: city.trim(),
              lat: coords.lat,
              lng: coords.lng,
              height: heightCm,
              gender,
              pref_gender: prefGender,
              avatar_url,
              spotify_username: cleanSpotify || prev.spotify_username,
            }
          : prev
      );
      await refreshUser({ silent: true });

      showToast(
        skipRemaining
          ? "Profilin oluşturuldu! Kalan detayları istediğin zaman tamamlayabilirsin ✨"
          : "Harika! Profilin hazır, keşfetmeye başla 🚀",
        "success"
      );
      router.replace("/(tabs)/map");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t("onboarding.saveError"));
    } finally {
      setLoading(false);
    }
  };

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  const stepMeta = [
    { num: 1, title: "Temel Profil", subtitle: "Seni tanıyalım — fotoğraf, yaş, boy ve şehir", icon: UserIcon, color: "#FF007F" },
    { num: 2, title: "Kişilik & Enerji", subtitle: "Parmağınla kaydırarak vibe'ını ayarla", icon: Sliders, color: "#f59e0b" },
    { num: 3, title: "Detaylar & Yaşam", subtitle: "İsteğe bağlı — uyumlu eşleşmeler için", icon: Heart, color: "#a78bfa" },
    { num: 4, title: "Spotify Eşleşmesi", subtitle: "Şarkı girmene gerek yok, sadece hesabını bağla", icon: Disc3, color: "#1DB954" },
  ][step - 1];

  const StepIcon = stepMeta.icon;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      {/* Top Progress Header */}
      <View className="px-5 pt-3 pb-3 border-b border-zinc-900">
        <View className="flex-row items-center justify-between mb-3">
          <View className="flex-row items-center gap-2.5">
            {step > 1 ? (
              <Pressable
                onPress={() => setStep((s) => Math.max(1, s - 1))}
                className="h-9 w-9 rounded-full bg-zinc-900 border border-zinc-800 items-center justify-center active:bg-zinc-800"
              >
                <ChevronLeft size={18} color="#ffffff" />
              </Pressable>
            ) : (
              <View
                style={{ backgroundColor: `${stepMeta.color}22`, borderColor: `${stepMeta.color}55` }}
                className="h-9 w-9 rounded-full border items-center justify-center"
              >
                <StepIcon size={17} color={stepMeta.color} />
              </View>
            )}
            <View>
              <Text className="text-[11px] font-black uppercase tracking-widest text-zinc-400">
                Adım {step} / {TOTAL_STEPS}
              </Text>
              <Text className="text-lg font-black text-white leading-tight">
                {stepMeta.title}
              </Text>
            </View>
          </View>

          {step >= 2 ? (
            <Pressable
              onPress={() => void handleSubmit(true)}
              disabled={loading}
              className="flex-row items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1.5 active:bg-zinc-800"
            >
              <SkipForward size={13} color="#a1a1aa" />
              <Text className="text-xs font-bold text-zinc-300">Sonra Tamamla</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Animated Progress Bar */}
        <View className="h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden">
          <Animated.View
            style={{
              width: progressWidth,
              height: "100%",
              backgroundColor: stepMeta.color,
              borderRadius: 999,
            }}
          />
        </View>
        <Text className="text-xs text-zinc-400 mt-2">{stepMeta.subtitle}</Text>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120, paddingTop: 18 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={{ opacity: fadeAnim }}>
          {/* ================= STEP 1: CORE PROFILE ================= */}
          {step === 1 && (
            <View className="gap-5">
              {/* Avatar Picker */}
              <View className="items-center">
                <Pressable
                  onPress={pickImage}
                  className="relative h-32 w-32 items-center justify-center rounded-full active:opacity-85"
                  style={{
                    borderWidth: 3,
                    borderColor: imageUri ? "#FF007F" : "#3f3f46",
                    backgroundColor: "#18181b",
                    shadowColor: "#FF007F",
                    shadowOpacity: imageUri ? 0.35 : 0,
                    shadowRadius: 14,
                  }}
                >
                  {imageUri ? (
                    <Image
                      source={{ uri: imageUri }}
                      className="h-full w-full rounded-full"
                      resizeMode="cover"
                    />
                  ) : (
                    <View className="items-center">
                      <Camera size={30} color="#f472b6" />
                      <Text className="mt-1.5 text-[11px] font-bold text-pink-300">
                        {t("onboarding.addPhoto")}
                      </Text>
                    </View>
                  )}
                  <View className="absolute bottom-0 right-0 h-9 w-9 rounded-full bg-pink-600 border-2 border-zinc-950 items-center justify-center">
                    <Camera size={16} color="#ffffff" />
                  </View>
                </Pressable>
                <Text className="text-[11px] text-zinc-500 mt-2">
                  En sevdiğin fotoğrafını seç — daha fazla fotoğrafı sonra ekleyebilirsin
                </Text>
              </View>

              {/* Name Input */}
              <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
                <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-2">
                  {t("onboarding.name")} *
                </Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder={t("onboarding.namePlaceholder")}
                  placeholderTextColor="#52525b"
                  className="h-12 rounded-xl border border-zinc-800 bg-zinc-950 px-4 text-base font-semibold text-white"
                />
              </View>

              {/* Gender Selection */}
              <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
                <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-2.5">
                  Cinsiyetin *
                </Text>
                <View className="flex-row gap-3">
                  {(
                    [
                      { value: "female", label: t("gender.female"), emoji: "👩" },
                      { value: "male", label: t("gender.male"), emoji: "👨" },
                    ] as const
                  ).map((opt) => {
                    const active = gender === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => {
                          setGender(opt.value);
                          setErrorMsg(null);
                        }}
                        className={`flex-1 flex-row items-center justify-center gap-2 py-3.5 rounded-2xl border ${
                          active
                            ? "border-pink-500 bg-pink-600/20"
                            : "border-zinc-800 bg-zinc-950"
                        }`}
                      >
                        <Text style={{ fontSize: 18 }}>{opt.emoji}</Text>
                        <Text
                          className={`text-sm font-black ${
                            active ? "text-pink-200" : "text-zinc-300"
                          }`}
                        >
                          {opt.label}
                        </Text>
                        {active ? <Check size={15} color="#f472b6" /> : null}
                      </Pressable>
                    );
                  })}
                </View>

                <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mt-4 mb-2.5">
                  {t("onboarding.interestedIn")}
                </Text>
                <View className="flex-row gap-2">
                  {(
                    [
                      { value: "female", label: t("gender.female") },
                      { value: "male", label: t("gender.male") },
                      { value: "everyone", label: "Herkes" },
                    ] as const
                  ).map((opt) => {
                    const active = prefGender === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => setPrefGender(opt.value)}
                        className={`flex-1 py-2.5 rounded-xl border items-center ${
                          active
                            ? "border-violet-500 bg-violet-600/25"
                            : "border-zinc-800 bg-zinc-950"
                        }`}
                      >
                        <Text
                          className={`text-xs font-black ${
                            active ? "text-violet-200" : "text-zinc-400"
                          }`}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Animated Age Slider */}
              <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
                <View className="flex-row items-center justify-between mb-1">
                  <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                    {t("onboarding.age")}
                  </Text>
                  <View className="rounded-full bg-pink-600/20 border border-pink-500/40 px-3 py-1">
                    <Text className="text-base font-black text-pink-300">{age} yaş</Text>
                  </View>
                </View>
                <AnimatedSlider
                  value={age}
                  min={18}
                  max={65}
                  step={1}
                  accentColor="#FF007F"
                  trackBg="#18181b"
                  height={9}
                  thumbSize={28}
                  onChange={(v) => setAge(Math.round(v))}
                />
                <View className="flex-row justify-between">
                  <Text className="text-[10px] font-bold text-zinc-500">18</Text>
                  <Text className="text-[10px] font-bold text-zinc-500">40</Text>
                  <Text className="text-[10px] font-bold text-zinc-500">65</Text>
                </View>
              </View>

              {/* Animated Height Slider */}
              <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
                <View className="flex-row items-center justify-between mb-1">
                  <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                    {t("onboarding.height")}
                  </Text>
                  <View className="rounded-full bg-cyan-500/20 border border-cyan-400/40 px-3 py-1">
                    <Text className="text-base font-black text-cyan-300">{heightCm} cm</Text>
                  </View>
                </View>
                <AnimatedSlider
                  value={heightCm}
                  min={140}
                  max={215}
                  step={1}
                  accentColor="#06b6d4"
                  trackBg="#18181b"
                  height={9}
                  thumbSize={28}
                  onChange={(v) => setHeightCm(Math.round(v))}
                />
                <View className="flex-row justify-between">
                  <Text className="text-[10px] font-bold text-zinc-500">140 cm</Text>
                  <Text className="text-[10px] font-bold text-zinc-500">175 cm</Text>
                  <Text className="text-[10px] font-bold text-zinc-500">215 cm</Text>
                </View>
              </View>

              {/* City Selection */}
              <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
                <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-2">
                  {t("onboarding.city")} *
                </Text>
                <View className="flex-row items-center h-12 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 gap-2">
                  <MapPin size={16} color="#a78bfa" />
                  <TextInput
                    value={city}
                    onChangeText={setCity}
                    placeholder={t("onboarding.cityPlaceholder")}
                    placeholderTextColor="#52525b"
                    className="flex-1 text-base font-semibold text-white"
                  />
                </View>
                <View className="flex-row flex-wrap gap-2 mt-3">
                  {POPULAR_CITIES.map((c) => {
                    const active = city.toLowerCase().includes(c.label.toLowerCase());
                    return (
                      <Pressable
                        key={c.label}
                        onPress={() => {
                          setCity(c.label);
                          setCoords({ lat: c.lat, lng: c.lng });
                        }}
                        className={`rounded-full px-3 py-1.5 border ${
                          active
                            ? "border-violet-400 bg-violet-600/25"
                            : "border-zinc-800 bg-zinc-950"
                        }`}
                      >
                        <Text
                          className={`text-xs font-bold ${
                            active ? "text-violet-200" : "text-zinc-400"
                          }`}
                        >
                          {c.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          )}

          {/* ================= STEP 2: PERSONALITY & BIO ================= */}
          {step === 2 && (
            <View className="gap-5">
              <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
                <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-2">
                  {t("onboarding.bio")}
                </Text>
                <TextInput
                  value={bio}
                  onChangeText={setBio}
                  placeholder={t("onboarding.bioPlaceholder")}
                  placeholderTextColor="#52525b"
                  multiline
                  numberOfLines={3}
                  maxLength={240}
                  textAlignVertical="top"
                  className="min-h-[84px] rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-sm text-white"
                />
                <Text className="text-[10px] text-zinc-500 text-right mt-1">
                  {bio.length} / 240
                </Text>
              </View>

              <View>
                <View className="flex-row items-center gap-2 mb-3">
                  <Sparkles size={15} color="#f59e0b" />
                  <Text className="text-xs font-black uppercase tracking-wider text-zinc-300">
                    {t("onboarding.personality")} (Parmağınla Kaydır)
                  </Text>
                </View>
                <PersonalitySliders
                  values={personality}
                  onChange={(key, val) =>
                    setPersonality((prev) => ({ ...prev, [key]: val }))
                  }
                />
              </View>
            </View>
          )}

          {/* ================= STEP 3: PROFILE DETAILS ================= */}
          {step === 3 && (
            <View className="gap-5">
              {/* Looking For */}
              <OptionGroup
                title="Ne Arıyorsun?"
                options={LOOKING_FOR_OPTIONS}
                selected={lookingFor}
                onSelect={(v) => setLookingFor(lookingFor === v ? null : v)}
                accent="pink"
              />

              {/* Zodiac */}
              <OptionGroup
                title="Burcun"
                options={ZODIAC_SIGNS}
                selected={zodiacSign}
                onSelect={(v) => setZodiacSign(zodiacSign === v ? null : v)}
                accent="violet"
              />

              {/* MBTI */}
              <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
                <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-2.5">
                  Kişilik Tipi (MBTI)
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {PERSONALITY_TYPES.map((pt) => {
                    const active = personalityType === pt.code;
                    return (
                      <Pressable
                        key={pt.code}
                        onPress={() => setPersonalityType(active ? null : pt.code)}
                        className={`rounded-xl px-3 py-2 border ${
                          active
                            ? "border-cyan-400 bg-cyan-500/20"
                            : "border-zinc-800 bg-zinc-950"
                        }`}
                      >
                        <Text
                          className={`text-xs font-bold ${
                            active ? "text-cyan-200" : "text-zinc-300"
                          }`}
                        >
                          {pt.code}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Lifestyle Habits */}
              <OptionGroup
                title="Alkol"
                options={ALCOHOL_OPTIONS}
                selected={alcoholHabit}
                onSelect={(v) => setAlcoholHabit(alcoholHabit === v ? null : v)}
                accent="amber"
              />
              <OptionGroup
                title="Sigara"
                options={SMOKING_OPTIONS}
                selected={smokingHabit}
                onSelect={(v) => setSmokingHabit(smokingHabit === v ? null : v)}
                accent="amber"
              />
              <OptionGroup
                title="Eğitim"
                options={EDUCATION_OPTIONS}
                selected={educationLevel}
                onSelect={(v) => setEducationLevel(educationLevel === v ? null : v)}
                accent="violet"
              />
              <OptionGroup
                title="İletişim Tarzı"
                options={COMMUNICATION_STYLES}
                selected={communicationStyle}
                onSelect={(v) =>
                  setCommunicationStyle(communicationStyle === v ? null : v)
                }
                accent="pink"
              />
              <OptionGroup
                title="Evcil Hayvan"
                options={PETS_OPTIONS}
                selected={pets}
                onSelect={(v) => setPets(pets === v ? null : v)}
                accent="emerald"
              />

              {/* Lifestyle Tags */}
              <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
                <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-2.5">
                  Yaşam Tarzı Etiketleri ({lifestyleTags.length}/6)
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {LIFESTYLE_TAGS.slice(0, 24).map((tag) => {
                    const active = lifestyleTags.includes(tag);
                    return (
                      <Pressable
                        key={tag}
                        onPress={() => toggleTag(tag, lifestyleTags, setLifestyleTags, 6)}
                        className={`rounded-full px-3 py-1.5 border ${
                          active
                            ? "border-pink-500 bg-pink-600/25"
                            : "border-zinc-800 bg-zinc-950"
                        }`}
                      >
                        <Text
                          className={`text-xs font-bold ${
                            active ? "text-pink-200" : "text-zinc-400"
                          }`}
                        >
                          {tag}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          )}

          {/* ================= STEP 4: SPOTIFY CONNECT ================= */}
          {step === 4 && (
            <View className="gap-5">
              <View
                className="rounded-3xl border p-5"
                style={{
                  borderColor: "rgba(29, 185, 84, 0.4)",
                  backgroundColor: "rgba(29, 185, 84, 0.08)",
                }}
              >
                <View className="flex-row items-center gap-3 mb-3">
                  <View
                    style={{ backgroundColor: "#1DB954" }}
                    className="h-12 w-12 rounded-2xl items-center justify-center"
                  >
                    <Disc3 size={24} color="#000000" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-base font-black text-white">
                      Spotify Hesabını Bağla
                    </Text>
                    <Text className="text-xs text-emerald-300/90 mt-0.5">
                      İsteğe bağlı — MakroMusic tarzı otomatik müzik eşleşmesi
                    </Text>
                  </View>
                </View>

                <Text className="text-xs leading-5 text-zinc-300 mb-4">
                  Manuel şarkı yazmana gerek yok! Spotify kullanıcı adını girmen yeterli; dinlediğin tarza ve Spotify profiline göre seninle aynı frekansta olan kişilerle otomatik eşleşirsin.
                </Text>

                <Text className="text-[11px] font-black uppercase tracking-wider text-emerald-300 mb-1.5">
                  Spotify Kullanıcı Adı (Opsiyonel)
                </Text>
                <View className="flex-row items-center h-12 rounded-2xl border border-emerald-500/40 bg-zinc-950 px-4">
                  <Text className="text-base font-black text-emerald-400 mr-1">@</Text>
                  <TextInput
                    value={spotifyUsername}
                    onChangeText={setSpotifyUsername}
                    placeholder="spotify.kullaniciadin"
                    placeholderTextColor="#52525b"
                    autoCapitalize="none"
                    autoCorrect={false}
                    className="flex-1 h-12 text-base font-semibold text-white"
                  />
                </View>
              </View>

              <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
                <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-2.5">
                  Dinlediğin Müzik Türleri ({musicGenres.length}/5)
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {MUSIC_GENRES.map((g) => {
                    const active = musicGenres.includes(g);
                    return (
                      <Pressable
                        key={g}
                        onPress={() => toggleTag(g, musicGenres, setMusicGenres, 5)}
                        className={`rounded-full px-3.5 py-2 border ${
                          active
                            ? "border-emerald-400 bg-emerald-500/20"
                            : "border-zinc-800 bg-zinc-950"
                        }`}
                      >
                        <Text
                          className={`text-xs font-bold ${
                            active ? "text-emerald-200" : "text-zinc-300"
                          }`}
                        >
                          {g}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          )}

          {errorMsg ? (
            <View className="mt-4 rounded-2xl border border-rose-500/40 bg-rose-950/50 px-4 py-3">
              <Text className="text-xs font-bold text-rose-300">{errorMsg}</Text>
            </View>
          ) : null}
        </Animated.View>
      </ScrollView>

      {/* Sticky Bottom Action Bar */}
      <View className="absolute bottom-0 left-0 right-0 border-t border-zinc-900 bg-zinc-950/95 px-5 pt-3 pb-6">
        {step < TOTAL_STEPS ? (
          <View className="flex-row gap-3">
            {step === 1 ? (
              <Pressable
                onPress={() => void handleSubmit(true)}
                disabled={loading}
                className="flex-1 h-14 rounded-2xl border border-zinc-800 bg-zinc-900 items-center justify-center active:bg-zinc-800"
              >
                <Text className="text-xs font-black text-zinc-300">Hızlı Başla</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={handleNext}
              disabled={loading}
              style={{ backgroundColor: stepMeta.color }}
              className={`${step === 1 ? "flex-[1.6]" : "flex-1"} h-14 flex-row items-center justify-center gap-2 rounded-2xl active:opacity-90`}
            >
              <Text className="text-base font-black text-white">Devam Et</Text>
              <ChevronRight size={20} color="#ffffff" />
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => void handleSubmit(false)}
            disabled={loading}
            style={{ backgroundColor: "#FF007F" }}
            className="h-14 flex-row items-center justify-center gap-2 rounded-2xl active:opacity-90"
          >
            {loading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Sparkles size={18} color="#ffffff" />
                <Text className="text-base font-black text-white">Profilimi Oluştur ve Başla</Text>
              </>
            )}
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

function OptionGroup({
  title,
  options,
  selected,
  onSelect,
  accent,
}: {
  title: string;
  options: readonly string[];
  selected: string | null;
  onSelect: (v: string) => void;
  accent: "pink" | "violet" | "amber" | "emerald";
}) {
  const activeStyle = {
    pink: "border-pink-500 bg-pink-600/25",
    violet: "border-violet-400 bg-violet-600/25",
    amber: "border-amber-400 bg-amber-500/20",
    emerald: "border-emerald-400 bg-emerald-500/20",
  }[accent];
  const activeText = {
    pink: "text-pink-200",
    violet: "text-violet-200",
    amber: "text-amber-200",
    emerald: "text-emerald-200",
  }[accent];

  return (
    <View className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4">
      <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-2.5">
        {title}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((opt) => {
          const active = selected === opt;
          return (
            <Pressable
              key={opt}
              onPress={() => onSelect(opt)}
              className={`rounded-full px-3.5 py-2 border ${
                active ? activeStyle : "border-zinc-800 bg-zinc-950"
              }`}
            >
              <Text className={`text-xs font-bold ${active ? activeText : "text-zinc-300"}`}>
                {opt}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
