import { seedDummyData } from "./seedData.js";

async function main() {
  console.log("🚀 İstanbul odaklı Dambull dummy verileri yükleniyor...");
  const result = await seedDummyData();
  console.log(
    `✅ Tamamlandı! ${result.usersSeeded} İstanbul kullanıcısı, ${result.vibesSeeded} aktif Vibe ve ${result.matchesLinked} sohbet eşleşmesi oluşturuldu.`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Seed hatası:", err);
  process.exit(1);
});
