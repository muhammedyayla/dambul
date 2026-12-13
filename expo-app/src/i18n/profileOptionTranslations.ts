import type { LangCode } from "./translations";

type OptionDict = Record<string, Partial<Record<Exclude<LangCode, "tr">, string>>>;

/**
 * Veritabanında Türkçe canonical değerlerle saklanan profil seçeneklerini,
 * MBTI etiketlerini, ruh hallerini ve alışkanlıkları seçilen uygulama diline çevirir.
 */
const PROFILE_OPTION_TRANSLATIONS: OptionDict = {
  // Alcohol
  "Kullanmıyorum": { en: "Never", ar: "لا أستخدم", es: "Nunca", fr: "Jamais", de: "Nie", ru: "Не употребляю" },
  "Sosyal ortamlarda": { en: "Socially", ar: "اجتماعياً", es: "Socialmente", fr: "En soirée", de: "Gesellig", ru: "В компании" },
  "Bazen": { en: "Sometimes", ar: "أحياناً", es: "A veces", fr: "Parfois", de: "Manchmal", ru: "Иногда" },
  "Hafta sonları": { en: "On weekends", ar: "في العطلات", es: "Fines de semana", fr: "Le week-end", de: "Am Wochenende", ru: "По выходным" },
  "Düzenli": { en: "Regularly", ar: "بانتظام", es: "Regularmente", fr: "Régulièrement", de: "Regelmäßig", ru: "Регулярно" },

  // Smoking
  "Sosyal içici": { en: "Social smoker", ar: "مدخن اجتماعي", es: "Fumador social", fr: "Fumeur occasionnel", de: "Gelegenheitsraucher", ru: "В компании" },
  "Düzenli içici": { en: "Regular smoker", ar: "مدخن منتظم", es: "Fumador habitual", fr: "Fumeur régulier", de: "Raucher", ru: "Курю регулярно" },
  "Bırakmaya çalışıyorum": { en: "Trying to quit", ar: "أحاول الإقلاع", es: "Intentando dejarlo", fr: "J'essaie d'arrêter", de: "Versuche aufzuhören", ru: "Пытаюсь бросить" },
  "Elektronik sigara / Vape": { en: "Vape / E-cig", ar: "فيب / سيجارة إلكترونية", es: "Vape / Cig. electrónico", fr: "Vape / E-cigarette", de: "Vape / E-Zigarette", ru: "Вейп" },

  // Communication styles
  "Sürekli mesajlaşma": { en: "Big texter", ar: "رسائل مستمرة", es: "Mensajes constantes", fr: "Accro aux messages", de: "Schreibe viel", ru: "Постоянно на связи" },
  "Telefonla arama": { en: "Phone calls", ar: "مكالمات هاتفية", es: "Llamadas", fr: "Appels téléphoniques", de: "Telefonieren", ru: "Звонки" },
  "Görüntülü sohbet": { en: "Video chats", ar: "مكالمات فيديو", es: "Videollamadas", fr: "Appels vidéo", de: "Videochats", ru: "Видеозвонки" },
  "Yüz yüze buluşma": { en: "Better in person", ar: "اللقاء المباشر", es: "En persona", fr: "En face à face", de: "Lieber persönlich", ru: "Личные встречи" },
  "Hızlı yanıtlar": { en: "Fast responder", ar: "رد سريع", es: "Respuestas rápidas", fr: "Réponses rapides", de: "Schnelle Antworten", ru: "Быстрые ответы" },
  "Yavaş ama derin sohbetler": { en: "Slow & deep talks", ar: "محادثات عميقة", es: "Charlas profundas", fr: "Discussions profondes", de: "Tiefe Gespräche", ru: "Глубокие беседы" },
  "Sesli mesaj sever": { en: "Voice notes fan", ar: "رسائل صوتية", es: "Notas de voz", fr: "Messages vocaux", de: "Sprachnachrichten", ru: "Голосовые сообщения" },

  // Looking for
  "👫 Arkadaşlık": { en: "👫 Friendship", ar: "👫 صداقة", es: "👫 Amistad", fr: "👫 Amitié", de: "👫 Freundschaft", ru: "👫 Дружба" },
  "💏 Takılmak": { en: "💏 Casual", ar: "💏 لقاءات عابرة", es: "💏 Algo casual", fr: "💏 Sans prise de tête", de: "💏 Locker", ru: "💏 Без обязательств" },
  "❓ Göreceğiz": { en: "❓ Let's see", ar: "❓ سنرى", es: "❓ Ya veremos", fr: "❓ On verra", de: "❓ Mal sehen", ru: "❓ Посмотрим" },
  "💗 Bir ilişki": { en: "💗 A relationship", ar: "💗 علاقة", es: "💗 Una relación", fr: "💗 Une relation", de: "💗 Beziehung", ru: "💗 Отношения" },
  "🎉 Biraz eğlence": { en: "🎉 Some fun", ar: "🎉 بعض المرح", es: "🎉 Diversión", fr: "🎉 S'amuser", de: "🎉 Spaß haben", ru: "🎉 Веселье" },
  "💍 Evlilik": { en: "💍 Marriage", ar: "💍 زواج", es: "💍 Matrimonio", fr: "💍 Mariage", de: "💍 Ehe", ru: "💍 Брак" },
  "💍 Uzun süreli ilişki": { en: "💍 Long-term relationship", ar: "💍 علاقة طويلة الأمد", es: "💍 Relación seria", fr: "💍 Relation sérieuse", de: "💍 Langfristige Beziehung", ru: "💍 Серьёзные отношения" },
  "❤️ Ciddi ilişki": { en: "❤️ Serious relationship", ar: "❤️ علاقة جادة", es: "❤️ Relación seria", fr: "❤️ Relation sérieuse", de: "❤️ Feste Beziehung", ru: "❤️ Серьёзные отношения" },
  "☕ Kahve & Sohbet": { en: "☕ Coffee & Chat", ar: "☕ قهوة ودردشة", es: "☕ Café y charla", fr: "☕ Café & Discussion", de: "☕ Kaffee & Talk", ru: "☕ Кофе и общение" },
  "🎉 Yeni arkadaşlar": { en: "🎉 New friends", ar: "🎉 أصدقاء جدد", es: "🎉 Nuevos amigos", fr: "🎉 Nouveaux amis", de: "🎉 Neue Freunde", ru: "🎉 Новые друзья" },
  "👨‍👩‍👦 Açık ilişki": { en: "👨‍👩‍👦 Open relationship", ar: "👨‍👩‍👦 علاقة مفتوحة", es: "👨‍👩‍👦 Relación abierta", fr: "👨‍👩‍👦 Relation libre", de: "👨‍👩‍👦 Offene Beziehung", ru: "👨‍👩‍👦 Свободные отношения" },
  "💣 Suç ortağı": { en: "💣 Partner in crime", ar: "💣 شريك مغامرة", es: "💣 Cómplice", fr: "💣 Complice", de: "💣 Komplize", ru: "💣 Сообщник" },

  // Live Vibe / Mood
  "🔥 Alev Alev": { en: "🔥 On Fire", ar: "🔥 مشتعل حماساً", es: "🔥 A tope", fr: "🔥 En feu", de: "🔥 Voll dabei", ru: "🔥 В ударе" },
  "🙂 Aptalca Hissediyorum": { en: "🙂 Feeling Silly", ar: "🙂 مزاج مرح", es: "🙂 Modo gracioso", fr: "🙂 D'humeur joueuse", de: "🙂 Albern drauf", ru: "🙂 Игривое настроение" },
  "💩 Aptallık Yapıyorum": { en: "💩 Being Goofy", ar: "💩 أمزح كثيراً", es: "💩 Haciendo el tonto", fr: "💩 Mode délire", de: "💩 Quatsch machen", ru: "💩 Дурачусь" },
  "🥵 Ateşli Hissediyorum": { en: "🥵 Feeling Hot", ar: "🥵 مزاج ساخن", es: "🥵 Con calor", fr: "🥵 Chaud bouillant", de: "🥵 Heiß drauf", ru: "🥵 Жаркое настроение" },
  "😍 Aşktan Başım Dönüyor": { en: "😍 Head Over Heels", ar: "😍 في مزاج رومانسي", es: "😍 Enamoradísimo", fr: "😍 Amoureux", de: "😍 Verliebt", ru: "😍 Влюблён" },
  "😎 Aşırı Havalı": { en: "😎 Super Chill", ar: "😎 رائع وهادئ", es: "😎 Super cool", fr: "😎 Super cool", de: "😎 Super entspannt", ru: "😎 На чиле" },
  "🤒 Berbat Hissediyorum": { en: "🤒 Feeling Down", ar: "🤒 لا أشعر بخير", es: "🤒 Regular", fr: "🤒 Pas au top", de: "🤒 Nicht so fit", ru: "🤒 Неважно" },
  "😤 Biraz Kızgınım": { en: "😤 A Bit Feisty", ar: "😤 غاضب قليلاً", es: "😤 Algo molesto", fr: "😤 Un peu agacé", de: "😤 Etwas genervt", ru: "😤 Немного зол" },
  "🛸 Bu Dünyadan Değil": { en: "🛸 Out of This World", ar: "🛸 من عالم آخر", es: "🛸 De otro planeta", fr: "🛸 Hors du commun", de: "🛸 Abgehoben", ru: "🛸 Не от мира сего" },
  "🥶 Buz Gibi": { en: "🥶 Ice Cold", ar: "🥶 بارد جداً", es: "🥶 Helado", fr: "🥶 Glacé", de: "🥶 Eiskalt", ru: "🥶 Холоден как лёд" },
  "😴 Dalmışım": { en: "😴 Sleepy", ar: "😴 نعسان", es: "😴 Con sueño", fr: "😴 Endormi", de: "😴 Müde", ru: "😴 Сонный" },
  "😭 Dibe Vurdum": { en: "😭 Emotional", ar: "😭 متأثر جداً", es: "😭 Emocional", fr: "😭 Émotif", de: "😭 Emotional", ru: "😭 На эмоциях" },
  "⚠️ Dikkat Et!": { en: "⚠️ Watch Out!", ar: "⚠️ انتبه!", es: "⚠️ ¡Cuidado!", fr: "⚠️ Attention !", de: "⚠️ Achtung!", ru: "⚠️ Осторожно!" },
  "💋 Flört Modundayım": { en: "💋 Flirty Mode", ar: "💋 مزاج رومانسي", es: "💋 Modo coqueto", fr: "💋 Mode flirt", de: "💋 Flirt-Modus", ru: "💋 Режим флирта" },
  "🤧 Formdan Düşmüşüm": { en: "🤧 Under the Weather", ar: "🤧 متعب قليلاً", es: "🤧 Resfriado", fr: "🤧 Patraque", de: "🤧 Angeschlagen", ru: "🤧 Приболел" },

  // Zodiac
  "Koç": { en: "Aries", ar: "الحمل", es: "Aries", fr: "Bélier", de: "Widder", ru: "Овен" },
  "Boğa": { en: "Taurus", ar: "الثور", es: "Tauro", fr: "Taureau", de: "Stier", ru: "Телец" },
  "İkizler": { en: "Gemini", ar: "الجوزاء", es: "Géminis", fr: "Gémeaux", de: "Zwillinge", ru: "Близнецы" },
  "Yengeç": { en: "Cancer", ar: "السرطان", es: "Cáncer", fr: "Cancer", de: "Krebs", ru: "Рак" },
  "Aslan": { en: "Leo", ar: "الأسد", es: "Leo", fr: "Lion", de: "Löwe", ru: "Лев" },
  "Başak": { en: "Virgo", ar: "العذراء", es: "Virgo", fr: "Vierge", de: "Jungfrau", ru: "Дева" },
  "Terazi": { en: "Libra", ar: "الميزان", es: "Libra", fr: "Balance", de: "Waage", ru: "Весы" },
  "Akrep": { en: "Scorpio", ar: "العقرب", es: "Escorpio", fr: "Scorpion", de: "Skorpion", ru: "Скорпион" },
  "Yay": { en: "Sagittarius", ar: "القوس", es: "Sagitario", fr: "Sagittaire", de: "Schütze", ru: "Стрелец" },
  "Oğlak": { en: "Capricorn", ar: "الجدي", es: "Capricornio", fr: "Capricorne", de: "Steinbock", ru: "Козерог" },
  "Kova": { en: "Aquarius", ar: "الدلو", es: "Acuario", fr: "Verseau", de: "Wassermann", ru: "Водолей" },
  "Balık": { en: "Pisces", ar: "الحوت", es: "Piscis", fr: "Poissons", de: "Fische", ru: "Рыбы" },

  // Pets
  "Köpek": { en: "Dog", ar: "كلب", es: "Perro", fr: "Chien", de: "Hund", ru: "Собака" },
  "Kedi": { en: "Cat", ar: "قطة", es: "Gato", fr: "Chat", de: "Katze", ru: "Кошка" },
  "Kuş": { en: "Bird", ar: "طائر", es: "Pájaro", fr: "Oiseau", de: "Vogel", ru: "Птица" },
  "Sürüngen": { en: "Reptile", ar: "زاحف", es: "Reptil", fr: "Reptile", de: "Reptil", ru: "Рептилия" },
  "Evcil hayvanım yok": { en: "No pets", ar: "بدون حيوانات أليفة", es: "Sin mascotas", fr: "Pas d'animaux", de: "Keine Haustiere", ru: "Нет питомцев" },
  "Alerjim var": { en: "Allergic", ar: "لدي حساسية", es: "Alérgico", fr: "Allergique", de: "Allergisch", ru: "Аллергия" },
  "Tüm hayvanları severim": { en: "Love all pets", ar: "أحب كل الحيوانات", es: "Amo a todos", fr: "J'aime tous les animaux", de: "Tierlieb", ru: "Люблю всех животных" },

  // Education
  "Lise": { en: "High School", ar: "ثانوية", es: "Secundaria", fr: "Lycée", de: "Abitur", ru: "Среднее" },
  "Ön Lisans": { en: "Associate", ar: "دبلوم", es: "Técnico", fr: "Bac+2", de: "Ausbildung", ru: "Колледж" },
  "Lisans": { en: "Bachelor's", ar: "بكالوريوس", es: "Grado", fr: "Licence", de: "Bachelor", ru: "Бакалавриат" },
  "Yüksek Lisans": { en: "Master's", ar: "ماجستير", es: "Máster", fr: "Master", de: "Master", ru: "Магистратура" },
  "Doktora": { en: "PhD", ar: "دكتوراه", es: "Doctorado", fr: "Doctorat", de: "Promotion", ru: "Аспирантура" },
  "Doktora / Tıp": { en: "MD / PhD", ar: "دكتوراه / طب", es: "Doctorado / Medicina", fr: "Doctorat / Médecine", de: "Doktor / Medizin", ru: "Медицина / PhD" },
  "Öğrenci": { en: "Student", ar: "طالب", es: "Estudiante", fr: "Étudiant", de: "Student", ru: "Студент" },

  // MBTI categories
  "İçe Dönük": { en: "Introvert", ar: "انطوائي", es: "Introvertido", fr: "Introverti", de: "Introvertiert", ru: "Интроверт" },
  "Dışa Dönük": { en: "Extrovert", ar: "اجتماعي", es: "Extrovertido", fr: "Extraverti", de: "Extrovertiert", ru: "Экстраверт" },

  // Activities
  "Kahve keşfi": { en: "Coffee hunting", ar: "استكشاف القهوة", es: "Cafeterías", fr: "Découverte café", de: "Kaffee entdecken", ru: "Кофейни" },
  "Doğa yürüyüşü": { en: "Hiking", ar: "المشي في الطبيعة", es: "Senderismo", fr: "Randonnée", de: "Wandern", ru: "Походы" },
  "Canlı müzik": { en: "Live music", ar: "موسيقى حية", es: "Música en vivo", fr: "Musique live", de: "Live-Musik", ru: "Живая музыка" },
  "Müze gezileri": { en: "Museums", ar: "المتاحف", es: "Museos", fr: "Musées", de: "Museen", ru: "Музеи" },
  "Fotoğrafçılık": { en: "Photography", ar: "التصوير", es: "Fotografía", fr: "Photographie", de: "Fotografie", ru: "Фотография" },
  "Kampçılık": { en: "Camping", ar: "التخييم", es: "Camping", fr: "Camping", de: "Camping", ru: "Кемпинг" },
  "Yemek pişirme": { en: "Cooking", ar: "الطبخ", es: "Cocina", fr: "Cuisine", de: "Kochen", ru: "Кулинария" },
  "Sinema & Film": { en: "Movies & Cinema", ar: "السينما والأفلام", es: "Cine", fr: "Cinéma", de: "Kino & Filme", ru: "Кино" },
  "Tiyatro & Gösteri": { en: "Theater", ar: "المسرح", es: "Teatro", fr: "Théâtre", de: "Theater", ru: "Театр" },
  "Kitap okuma": { en: "Reading", ar: "القراءة", es: "Lectura", fr: "Lecture", de: "Lesen", ru: "Чтение" },
  "Seyahat": { en: "Travel", ar: "السفر", es: "Viajar", fr: "Voyage", de: "Reisen", ru: "Путешествия" },
  "Bisiklet turu": { en: "Cycling", ar: "ركوب الدراجة", es: "Ciclismo", fr: "Vélo", de: "Radfahren", ru: "Велопрогулки" },
  "Yazılım / Teknoloji": { en: "Tech & Coding", ar: "التقنية", es: "Tecnología", fr: "Tech", de: "Tech", ru: "Технологии" },
  "Konser & Festival": { en: "Concerts & Festivals", ar: "الحفلات", es: "Conciertos", fr: "Concerts", de: "Konzerte", ru: "Концерты" },
  "Piknik": { en: "Picnic", ar: "نزهة", es: "Picnic", fr: "Pique-nique", de: "Picknick", ru: "Пикник" },
  "Stand-up gösterileri": { en: "Stand-up Comedy", ar: "كوميديا", es: "Stand-up", fr: "Stand-up", de: "Stand-up", ru: "Стендап" },
  "Sanat galerisi": { en: "Art galleries", ar: "معارض فنية", es: "Galerías de arte", fr: "Galeries d'art", de: "Kunstgalerien", ru: "Арт-галереи" },
  "Kutu oyunları (Board games)": { en: "Board games", ar: "ألعاب لوحية", es: "Juegos de mesa", fr: "Jeux de société", de: "Brettspiele", ru: "Настольные игры" },
  "Yolculuk / Road trip": { en: "Road trips", ar: "رحلات برية", es: "Road trips", fr: "Road trips", de: "Roadtrips", ru: "Автопутешествия" },
  "Şehir keşfi": { en: "City exploring", ar: "استكشاف المدينة", es: "Explorar la ciudad", fr: "Explorer la ville", de: "Stadt erkunden", ru: "Прогулки по городу" },
  "Plaj & Güneş": { en: "Beach & Sun", ar: "الشاطئ والشمس", es: "Playa y sol", fr: "Plage & Soleil", de: "Strand & Sonne", ru: "Пляж и солнце" },
  "Karaoke": { en: "Karaoke", ar: "كاريوكي", es: "Karaoke", fr: "Karaoké", de: "Karaoke", ru: "Караоке" },
  "Yelken": { en: "Sailing", ar: "الإبحار", es: "Vela", fr: "Voile", de: "Segeln", ru: "Парусный спорт" },

  // Sports
  "Fitness / Gym": { en: "Fitness / Gym", ar: "لياقة / جيم", es: "Gimnasio", fr: "Fitness / Gym", de: "Fitness / Gym", ru: "Фитнес" },
  "Koşu": { en: "Running", ar: "الجري", es: "Correr", fr: "Course", de: "Laufen", ru: "Бег" },
  "Pilates": { en: "Pilates", ar: "بيلاتس", es: "Pilates", fr: "Pilates", de: "Pilates", ru: "Пилатес" },
  "Yoga": { en: "Yoga", ar: "يوغا", es: "Yoga", fr: "Yoga", de: "Yoga", ru: "Йога" },
  "Yüzme": { en: "Swimming", ar: "السباحة", es: "Natación", fr: "Natation", de: "Schwimmen", ru: "Плавание" },
  "Basketbol": { en: "Basketball", ar: "كرة السلة", es: "Baloncesto", fr: "Basket", de: "Basketball", ru: "Баскетбол" },
  "Futbol": { en: "Football", ar: "كرة القدم", es: "Fútbol", fr: "Football", de: "Fußball", ru: "Футбол" },
  "Tenis": { en: "Tennis", ar: "تنس", es: "Tenis", fr: "Tennis", de: "Tennis", ru: "Теннис" },
  "Voleybol": { en: "Volleyball", ar: "كرة الطائرة", es: "Voleibol", fr: "Volley", de: "Volleyball", ru: "Волейбол" },
  "Boks": { en: "Boxing", ar: "ملاكمة", es: "Boxeo", fr: "Boxe", de: "Boxen", ru: "Бокс" },
  "Tırmanış": { en: "Climbing", ar: "التسلق", es: "Escalada", fr: "Escalade", de: "Klettern", ru: "Скалолазание" },
  "Kaykay": { en: "Skateboarding", ar: "التزلج", es: "Skate", fr: "Skate", de: "Skateboard", ru: "Скейтборд" },
  "Snowboard / Kayak": { en: "Ski / Snowboard", ar: "تزلج على الجليد", es: "Esquí / Snowboard", fr: "Ski / Snowboard", de: "Ski / Snowboard", ru: "Лыжи / Сноуборд" },
  "Dans": { en: "Dance", ar: "الرقص", es: "Baile", fr: "Danse", de: "Tanzen", ru: "Танцы" },
  "Dövüş sporları": { en: "Martial Arts", ar: "فنون قتالية", es: "Artes marciales", fr: "Arts martiaux", de: "Kampfsport", ru: "Единоборства" },
  "Masa tenisi": { en: "Table Tennis", ar: "تنس طاولة", es: "Ping-pong", fr: "Ping-pong", de: "Tischtennis", ru: "Настольный теннис" },
  "Bilek güreşi": { en: "Arm Wrestling", ar: "مصارعة الذراع", es: "Pulsos", fr: "Bras de fer", de: "Armdrücken", ru: "Армрестлинг" },
  "Bisiklet": { en: "Cycling", ar: "دراجات", es: "Ciclismo", fr: "Cyclisme", de: "Radfahren", ru: "Велосипед" },

  // Common Lifestyle Tags
  "Erken Kalkan": { en: "Early Bird", ar: "مبكر الاستيقاظ", es: "Madrugador", fr: "Lève-tôt", de: "Frühaufsteher", ru: "Жаворонок" },
  "Gece Kuşu": { en: "Night Owl", ar: "كائن ليلي", es: "Noctámbulo", fr: "Oiseau de nuit", de: "Nachteule", ru: "Сова" },
  "Kahve Tutkunu": { en: "Coffee Lover", ar: "عاشق القهوة", es: "Amante del café", fr: "Fan de café", de: "Kaffeeliebhaber", ru: "Кофеман" },
  "Çay Tiryakisi": { en: "Tea Lover", ar: "عاشق الشاي", es: "Amante del té", fr: "Fan de thé", de: "Teeliebhaber", ru: "Любитель чая" },
  "Minimalist": { en: "Minimalist", ar: "بسيط", es: "Minimalista", fr: "Minimaliste", de: "Minimalist", ru: "Минималист" },
  "Gurme": { en: "Foodie", ar: "ذواق طعام", es: "Foodie", fr: "Gourmet", de: "Foodie", ru: "Гурман" },
  "Gezgin": { en: "Traveler", ar: "مسافر", es: "Viajero", fr: "Voyageur", de: "Reisender", ru: "Путешественник" },
  "Sanatsever": { en: "Art Lover", ar: "محب للفن", es: "Amante del arte", fr: "Amateur d'art", de: "Kunstliebhaber", ru: "Ценитель искусства" },
  "Tasarımcı": { en: "Designer", ar: "مصمم", es: "Diseñador", fr: "Designer", de: "Designer", ru: "Дизайнер" },
  "Kitap Kurdu": { en: "Bookworm", ar: "قارئ نهم", es: "Lector", fr: "Rat de bibliothèque", de: "Bücherwurm", ru: "Книголюб" },
  "Kedi İnsanı": { en: "Cat Person", ar: "محب للقطط", es: "Amante de gatos", fr: "Fan de chats", de: "Katzenmensch", ru: "Кошатник" },
  "Köpek İnsanı": { en: "Dog Person", ar: "محب للكلاب", es: "Amante de perros", fr: "Fan de chiens", de: "Hundemensch", ru: "Собачник" },
  "Derin Sohbetler": { en: "Deep Talks", ar: "حوارات عميقة", es: "Charlas profundas", fr: "Discussions profondes", de: "Tiefe Gespräche", ru: "Глубокие беседы" },
  "Fitness Meraklısı": { en: "Fitness Fan", ar: "محب للياقة", es: "Fitness", fr: "Fan de fitness", de: "Fitnessfan", ru: "Фитнес-фанат" },
  "Yoga Tutkunu": { en: "Yogi", ar: "محب لليوغا", es: "Yogui", fr: "Yogi", de: "Yogi", ru: "Йог" },
  "Pozitif": { en: "Positive", ar: "إيجابي", es: "Positivo", fr: "Positif", de: "Positiv", ru: "Позитивный" },
  "Sahil Sevdalısı": { en: "Beach Lover", ar: "عاشق البحر", es: "Amante de la playa", fr: "Amoureux de la mer", de: "Strandliebhaber", ru: "Любитель моря" },
  "Müziksever": { en: "Music Lover", ar: "محب للموسيقى", es: "Melómano", fr: "Mélomane", de: "Musikliebhaber", ru: "Меломан" },
  "Konser Tutkunu": { en: "Concert Goer", ar: "محب للحفلات", es: "Conciertos", fr: "Fan de concerts", de: "Konzertgänger", ru: "Фанат концертов" },
  "Teknoloji Meraklısı": { en: "Tech Enthusiast", ar: "شغوف بالتقنية", es: "Tech Lover", fr: "Passionné de tech", de: "Tech-Fan", ru: "Гик" },
  "Modasever": { en: "Fashionista", ar: "محب للموضة", es: "Moda", fr: "Mode", de: "Modebewusst", ru: "Модник" },
  "Sinemasever": { en: "Cinephile", ar: "محب للسينما", es: "Cinéfilo", fr: "Cinéphile", de: "Filmfan", ru: "Киноман" },
  "Spontane": { en: "Spontaneous", ar: "عفوي", es: "Espontáneo", fr: "Spontané", de: "Spontan", ru: "Спонтанный" },
  "Planlı": { en: "Organized", ar: "منظم", es: "Organizado", fr: "Organisé", de: "Organisiert", ru: "Организованный" },
  "Maceraperest": { en: "Adventurous", ar: "مغامر", es: "Aventurero", fr: "Aventurier", de: "Abenteuerlustig", ru: "Авантюрист" },
  "Şehirli": { en: "City Explorer", ar: "حضري", es: "Urbano", fr: "Urbain", de: "Stadtmensch", ru: "Горожанин" },
  "Kariyer Odaklı": { en: "Career Driven", ar: "طموح مهنياً", es: "Enfocado en su carrera", fr: "Ambitieux", de: "Karriereorientiert", ru: "Карьерист" },
  "Fotoğrafçı": { en: "Photographer", ar: "مصور", es: "Fotógrafo", fr: "Photographe", de: "Fotograf", ru: "Фотограф" },
  "Müzisyen": { en: "Musician", ar: "موسيقي", es: "Músico", fr: "Musicien", de: "Musiker", ru: "Музыкант" },
  "Yazar": { en: "Writer", ar: "كاتب", es: "Escritor", fr: "Écrivain", de: "Autor", ru: "Писатель" },
  "Nostaljik": { en: "Nostalgic", ar: "حنين للماضي", es: "Nostálgico", fr: "Nostalgique", de: "Nostalgisch", ru: "Ностальгичный" },
  "Vintage Tutkunu": { en: "Vintage Lover", ar: "محب للكلاسيك", es: "Vintage", fr: "Fan de vintage", de: "Vintage-Fan", ru: "Любитель винтажа" },
  "Bitki Sever": { en: "Plant Lover", ar: "محب للنباتات", es: "Amante de plantas", fr: "Amoureux des plantes", de: "Pflanzenfreund", ru: "Любитель растений" },
  "Mizah Sever": { en: "Humor Lover", ar: "محب للفكاهة", es: "Buen humor", fr: "Sens de l'humour", de: "Humorvoll", ru: "С чувством юмора" },
  "Sosyal Kelebek": { en: "Social Butterfly", ar: "اجتماعي جداً", es: "Muy sociable", fr: "Très sociable", de: "Gesellig", ru: "Душа компании" },
  "Tiyatrosever": { en: "Theater Lover", ar: "محب للمسرح", es: "Amante del teatro", fr: "Fan de théâtre", de: "Theaterfan", ru: "Театрал" },
  "Bisikletçi": { en: "Cyclist", ar: "دراج", es: "Ciclista", fr: "Cycliste", de: "Radfahrer", ru: "Велосипедист" },
  "Şarap Sever": { en: "Wine Lover", ar: "محب للنبيذ", es: "Amante del vino", fr: "Amateur de vin", de: "Weinliebhaber", ru: "Ценитель вина" },
  "Festival Müdavimi": { en: "Festival Goer", ar: "عاشق المهرجانات", es: "Festivalero", fr: "Festivalier", de: "Festivalfan", ru: "Любитель фестивалей" },

  // Spoken Languages
  "🇺🇸 İngilizce": { en: "🇺🇸 English", ar: "🇺🇸 الإنجليزية", es: "🇺🇸 Inglés", fr: "🇺🇸 Anglais", de: "🇺🇸 Englisch", ru: "🇺🇸 Английский" },
  "🇬🇧 İngilizce (English)": { en: "🇬🇧 English", ar: "🇬🇧 الإنجليزية", es: "🇬🇧 Inglés", fr: "🇬🇧 Anglais", de: "🇬🇧 Englisch", ru: "🇬🇧 Английский" },
  "🇪🇸 İspanyolca": { en: "🇪🇸 Spanish", ar: "🇪🇸 الإسبانية", es: "🇪🇸 Español", fr: "🇪🇸 Espagnol", de: "🇪🇸 Spanisch", ru: "🇪🇸 Испанский" },
  "🇪🇸 İspanyolca (Español)": { en: "🇪🇸 Spanish", ar: "🇪🇸 الإسبانية", es: "🇪🇸 Español", fr: "🇪🇸 Espagnol", de: "🇪🇸 Spanisch", ru: "🇪🇸 Испанский" },
  "🇨🇳 Basitleştirilmiş Çince": { en: "🇨🇳 Chinese", ar: "🇨🇳 الصينية", es: "🇨🇳 Chino", fr: "🇨🇳 Chinois", de: "🇨🇳 Chinesisch", ru: "🇨🇳 Китайский" },
  "🇫🇷 Fransızca": { en: "🇫🇷 French", ar: "🇫🇷 الفرنسية", es: "🇫🇷 Francés", fr: "🇫🇷 Français", de: "🇫🇷 Französisch", ru: "🇫🇷 Французский" },
  "🇫🇷 Fransızca (Français)": { en: "🇫🇷 French", ar: "🇫🇷 الفرنسية", es: "🇫🇷 Francés", fr: "🇫🇷 Français", de: "🇫🇷 Französisch", ru: "🇫🇷 Французский" },
  "🇯🇵 Japonca": { en: "🇯🇵 Japanese", ar: "🇯🇵 اليابانية", es: "🇯🇵 Japonés", fr: "🇯🇵 Japonais", de: "🇯🇵 Japanisch", ru: "🇯🇵 Японский" },
  "🇮🇳 Hintçe": { en: "🇮🇳 Hindi", ar: "🇮🇳 الهندية", es: "🇮🇳 Hindi", fr: "🇮🇳 Hindi", de: "🇮🇳 Hindi", ru: "🇮🇳 Хинди" },
  "🇰🇷 Korece": { en: "🇰🇷 Korean", ar: "🇰🇷 الكورية", es: "🇰🇷 Coreano", fr: "🇰🇷 Coréen", de: "🇰🇷 Koreanisch", ru: "🇰🇷 Корейский" },
  "🇩🇪 Almanca": { en: "🇩🇪 German", ar: "🇩🇪 الألمانية", es: "🇩🇪 Alemán", fr: "🇩🇪 Allemand", de: "🇩🇪 Deutsch", ru: "🇩🇪 Немецкий" },
  "🇩🇪 Almanca (Deutsch)": { en: "🇩🇪 German", ar: "🇩🇪 الألمانية", es: "🇩🇪 Alemán", fr: "🇩🇪 Allemand", de: "🇩🇪 Deutsch", ru: "🇩🇪 Немецкий" },
  "🇵🇹 Portekizce": { en: "🇵🇹 Portuguese", ar: "🇵🇹 البرتغالية", es: "🇵🇹 Portugués", fr: "🇵🇹 Portugais", de: "🇵🇹 Portugiesisch", ru: "🇵🇹 Португальский" },
  "🇮🇹 İtalyanca": { en: "🇮🇹 Italian", ar: "🇮🇹 الإيطالية", es: "🇮🇹 Italiano", fr: "🇮🇹 Italien", de: "🇮🇹 Italienisch", ru: "🇮🇹 Итальянский" },
  "🇮🇹 İtalyanca (Italiano)": { en: "🇮🇹 Italian", ar: "🇮🇹 الإيطالية", es: "🇮🇹 Italiano", fr: "🇮🇹 Italien", de: "🇮🇹 Italienisch", ru: "🇮🇹 Итальянский" },
  "🇦🇪 Arapça": { en: "🇦🇪 Arabic", ar: "🇦🇪 العربية", es: "🇦🇪 Árabe", fr: "🇦🇪 Arabe", de: "🇦🇪 Arabisch", ru: "🇦🇪 Арабский" },
  "🇷🇺 Rusça": { en: "🇷🇺 Russian", ar: "🇷🇺 الروسية", es: "🇷🇺 Ruso", fr: "🇷🇺 Russe", de: "🇷🇺 Russisch", ru: "🇷🇺 Русский" },
  "🇹🇷 Türkçe": { en: "🇹🇷 Turkish", ar: "🇹🇷 التركية", es: "🇹🇷 Turco", fr: "🇹🇷 Turc", de: "🇹🇷 Türkisch", ru: "🇹🇷 Турецкий" },
  "🇬🇷 Yunanca": { en: "🇬🇷 Greek", ar: "🇬🇷 اليونانية", es: "🇬🇷 Griego", fr: "🇬🇷 Grec", de: "🇬🇷 Griechisch", ru: "🇬🇷 Греческий" },
  "🇳🇱 Hollandaca": { en: "🇳🇱 Dutch", ar: "🇳🇱 الهولندية", es: "🇳🇱 Neerlandés", fr: "🇳🇱 Néerlandais", de: "🇳🇱 Niederländisch", ru: "🇳🇱 Нидерландский" },
  "🇵🇱 Lehçe": { en: "🇵🇱 Polish", ar: "🇵🇱 البولندية", es: "🇵🇱 Polaco", fr: "🇵🇱 Polonais", de: "🇵🇱 Polnisch", ru: "🇵🇱 Польский" },
  "🇸🇪 İsveççe": { en: "🇸🇪 Swedish", ar: "🇸🇪 السويدية", es: "🇸🇪 Sueco", fr: "🇸🇪 Suédois", de: "🇸🇪 Schwedisch", ru: "🇸🇪 Шведский" },
};

export function translateProfileOption(raw: string | null | undefined, lang: LangCode): string {
  if (!raw) return "";
  if (lang === "tr") return raw;

  const exact = PROFILE_OPTION_TRANSLATIONS[raw];
  if (exact) {
    return exact[lang] || exact.en || raw;
  }

  // Handle "ENFP - Dışa Dönük" style MBTI values
  if (raw.includes(" - ")) {
    const [code, rest] = raw.split(" - ");
    const translatedRest = PROFILE_OPTION_TRANSLATIONS[rest]?.[lang] || PROFILE_OPTION_TRANSLATIONS[rest]?.en;
    if (translatedRest) return `${code} - ${translatedRest}`;
  }

  // Handle comma-separated values
  if (raw.includes(", ")) {
    return raw
      .split(", ")
      .map((part) => translateProfileOption(part.trim(), lang))
      .join(", ");
  }

  return raw;
}

export function translateNotificationAction(
  action: string,
  lang: LangCode,
  t: (key: any, vars?: Record<string, string | number>) => string
): string {
  if (!action || lang === "tr") return action;
  const lower = action.toLowerCase();
  if (lower.includes("seni beğendi")) return t("notif.likedYou");
  if (lower.includes("el salladı")) return t("notif.wavedYou");
  if (lower.includes("profilini görüntüledi")) return t("notif.viewedProfile");
  if (lower.startsWith("vibe sohbetine yazdı:")) {
    const quote = action.slice("vibe sohbetine yazdı:".length).trim();
    return `${t("notif.vibeReplied")} ${quote}`;
  }
  return action;
}
