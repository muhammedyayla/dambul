Dambull uygulamasını ışık hızında, çok düşük kaynak/pil (RAM, CPU, network) tüketecek şekilde optimize et ve aşağıdaki geliştirmeleri eksiksiz uygula (mevcut stack'te kal, Rust geçişi yapma):

1. **Harita Değişimi ve Maksimum Optimizasyon:**
   - Mevcut harita yapısını incele; kasma/takılma yapmayacak, en hafif ve hızlı çalışan harita altyapısına geç veya mevcut kütüphaneyi agresif biçimde optimize et.
   - Sadece görünür koordinat sınırları (`minLat`, `maxLat`, `minLng`, `maxLng`) içindeki veriyi çek, hareket bitiminde (`debounce`) istek at, clustering uygula ve pin bileşenlerini `React.memo` ile hafiflet (ağır gölge, blur, gereksiz animasyon ve re-render olmasın).

2. **Hızlı Yüklenen Hafif Fotoğraflar & Düşük Kaynak Tüketimi:**
   - Kullanıcı fotoğraflarını aşırı yüksek çözünürlükte tutma; yükleme/işleme sırasında makul boyuta ve sıkıştırmaya (örneğin webp/jpeg optimize boyut ve thumbnail) indir ki ekrana "tak" diye anında gelsin ve veri/pil harcamasın.
   - Uygulama genelinde gereksiz polling, ağır arka plan işleri ve bellek sızıntılarını temizle.

3. **Profil Fotoğraflarında Sürükle-Bırak Sıralama & Ana Fotoğraf:**
   - Kullanıcının kendi profil fotoğrafı yükleme/düzenleme ekranında fotoğrafları **tut-sürükle** ile yeniden sıralama özelliği ekle.
   - İlk sıradaki fotoğraf (veya sürüklenip başa alınan fotoğraf) otomatik olarak **ana fotoğraf** olsun ve sıralama veritabanına/backend'e kalıcı olarak kaydedilsin.

4. **Tam Responsive Tasarım (Admin Paneli Dahil):**
   - Tüm ekranları ve özellikle **Admin Paneli**ni (`Genel Bakış`, `Kullanıcılar` vb. sekme/butonlar, tablolar, kartlar, modallar) en dar telefon ekranlarından masaüstüne kadar taşma, kırpma veya üst üste binme olmadan **tam responsive** hale getir.

5. **Tam Kapsamlı Çoklu Dil Desteği (i18n):**
   - Uygulamaya en önemli dilleri kapsayan (örneğin Türkçe, İngilizce, Arapça, İspanyolca, Fransızca, Almanca, Rusça vb.) **dil tercihi** ekle.
   - Dil değiştiğinde sadece birkaç başlık değil; menüler, butonlar, formlar, uyarılar, profiller, harita arayüzü ve admin paneli dahil **tüm uygulama dili** anında ve kalıcı olarak değişsin.

Tüm değişiklikleri tamamladıktan sonra yapılanları kısa ve net maddeler halinde özetle.