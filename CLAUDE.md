# Proje notları (kalıcı kararlar)

## Kimlik — unutma
- **Ürün adı (kullanıcıya görünen): Payda.** Logo ve yazı "Payda / Logo kullanım rehberi v2.0"ya göre.
- **Alan adı: paydatr.com.** Bağlantılar `APP_URL=https://paydatr.com` ile üretilir (`render.yaml`).
- **Teknik ad: paydatr.** Paket adı, geliştirme/test/Codespaces veritabanları (`paydatr_dev`, `paydatr_test`, `paydatr_demo`).
- Eski adlar **kullanılmaz**: "Payımız", "payimiztr.com". Yeni metin, örnek ya da belgeye yazma.
- Bilerek eski kalanlar (değiştirme): Render hizmet/veritabanı adları `payimiz`, `payimiz-db` (değiştirmek Render'da
  yeni kaynak açar); çerez adları `pz_s`, `pz_theme` (değiştirmek herkesin oturumunu ve tema seçimini sıfırlar);
  uygulanmış migration dosyalarındaki yorumlar.

## Marka
- Ad ve slogan tek yerde: `src/config/brand.ts`. Arayüzde adı elle yazma, `brand.name` kullan.
- Logo yolları rehber PDF'inden birebir çıkarıldı: `src/components/logo-paths.ts`, dosyalar `public/brand/`. Elle çizme.
- Renkler: Kobalt `#2459E8` (varsayılan tema), koyu zemin `#101828`. Açık zeminde kobalt fiş + siyah yazı,
  koyu/renkli zeminde tamamı beyaz. Temalar `src/config/themes.ts`; her tema WCAG AA kontrastını geçmeli.

## İçerik kuralları
- Arayüz dili Türkçe; tüm metinler `src/locales/tr.ts`.
- Örnek ve demo verilerde **"Ece" adı kullanılmaz** (kullanıcı isteği). Örnek kişiler: Tan, Zeynep, Can, Defne, Mert.
- Gecikmiş borçlarda utandırıcı/yargılayıcı dil yok. Renk tek başına anlam taşımaz (her zaman metin de olur).
- Ödeme: gerçek sağlayıcı yok; manuel beyan, alıcı onayı ve sağlayıcı doğrulaması ayrı etiketlerle gösterilir.

## Komutlar
- `npm test` (PostgreSQL `paydatr_test` gerekir), `npm run test:e2e`, `npm run test:e2e:demo`
- Demo verisi yalnızca adı "demo" içeren veritabanına ve `DEMO_MODE=true` ile yazılır: `npm run db:seed:demo`
