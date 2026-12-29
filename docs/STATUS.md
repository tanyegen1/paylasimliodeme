# Durum, test sonuçları ve ölçümler

Son doğrulama: 29 Aralık 2026, yerel ortam (Node 22, PostgreSQL 16, Chromium / iPhone 13 görünümü).

## Test sonuçları

| Paket | Sonuç |
|---|---|
| `npm test` (hesap motoru + PostgreSQL servis testleri) | 144 / 144 geçti |
| `npm run test:e2e` (mobil: davet → katılım → harcama → ödeş) | 12 / 12 adım geçti |
| `npm run test:e2e:features` (ortak fiş, galeriden yükleme, metinden taslak) | bkz. son çalıştırma |
| `npm run test:e2e:company` (şirket giderleri) | 10 / 10 adım geçti |
| `npm run test:e2e:email` (e-posta doğrulama, parola sıfırlama, belge kuralı, Finansım; sahte e-posta servisiyle) | 7 / 7 adım geçti |
| `npm run test:e2e:assistant` (destek asistanı; sahte yapay zekâ sunucusuyla) | 6 / 6 adım geçti |
| `npm run test:e2e:admin` (yönetici paneli: 404, parola, çerez/başlıklar, arama, ayrıntı, not, Arapça, çıkış) | 8 / 8 adım geçti |
| `npm run test:e2e:social` (Google/Apple girişi; sahte sağlayıcıyla) | 10 / 10 adım geçti |
| `npm run test:e2e:2fa` (iki adımlı doğrulama: kurulum, kod, kurtarma kodu, Google girişi, kapatma, Arapça) | 7 / 7 adım geçti |
| `npx tsc --noEmit`, `npm run build` | Hatasız |

İstenen senaryoların testlerdeki karşılığı (`tests/engine.test.ts`, `tests/services.test.ts`):

| Senaryo | Test |
|---|---|
| 100 TL'nin üç kişiye dağıtılması | "100 TL üç kişiye…" (33,34 + 33,33 + 33,33) |
| Birden fazla ödeyen | "birden fazla ödeyen" |
| Bir kalemden hariç tutulan üye | "bir kalemden hariç tutulan üye", "örnek cümle…" |
| İndirim ve servis bedeli | "indirim ve servis bedeli orantılı…", "…eşit dağıtım seçeneği" |
| Döviz hassasiyeti | "döviz hassasiyeti: BigInt…", "döviz: özgün tutar ve onaylanan kur…" |
| Harcama değişikliği sonrası bakiye | "harcama değişince bakiye yeniden hesaplanır…" |
| Kısmi ödeme | "kısmi ödeme: talep açık kalır…" |
| Aynı webhook'un tekrar gelmesi | "…aynı webhook tekrar gelince…", "eşzamanlı aynı webhook…" |
| Başarısız ödemenin borcu kapatmaması | "başarısız ödeme borcu kapatmaz…" |
| Başka grubun verisine erişim engeli | "başka grubun verisine erişilemez" |
| Süresi dolan davet | "süresi dolan, iptal edilen ve geçersiz davet" |
| Tekrarlayan giderin çift oluşmaması | "zamanlanmış görev aynı dönemi iki kez üretmez…" |
| Sıklıklar, ay sonu/29 Şubat, dövizli yıllık abonelik, seçilen kişiler | "sıklıklar…", "dövizli yıllık abonelik…", "günlük gider…" ; `npm run test:e2e:recurring` |
| Eşzamanlı fiş seçimleri | "eşzamanlı seçimler tutarlı…", "onay ile eşzamanlı gelen seçim…" |
| Paylar toplamı = tutar | 500 rastgele dağıtım + her harcama yazımında sunucu doğrulaması |
| Her para biriminde netler toplamı sıfır | 200 rastgele grup |
| Sadeleştirme net bakiyeyi değiştirmez | aynı rastgele test + "sadeleştirme ayarı…" |
| Bir ödeme aynı borca iki kez işlenmez | çift onay, çift webhook, çift durum sorgusu testleri |

Testlerin yakaladığı ve düzeltilen iki gerçek hata: çok ödeyenli harcamalarda ikili borç dökümünde kuruş kayması; "1.240" yazımında cümle bölme hatası.

## Özellik durumu

**Çalışıyor** = dış servis gerekmeden uçtan uca çalışır. **Dış sağlayıcı bekliyor** = adaptör hazır, sağlayıcı bağlanmadı.

| Özellik | Durum | Not |
|---|---|---|
| Yalnızca adla hızlı başlangıç, e-posta + parola ile hesap | Çalışıyor | Misafir hesap sonradan güvenceye alınır, aynı kimlik korunur |
| E-posta doğrulama, parola sıfırlama | Dış sağlayıcı bekliyor | Akış yazıldı ve sahte e-posta servisiyle uçtan uca sınandı (`npm run test:e2e:email`). Canlıda Resend hesabı + alan adı doğrulaması + üç ortam değişkeni gelene kadar gizli kalır ("Parolamı unuttum" bağlantısı görünmez). Bağlantılar tek kullanımlık, sıfırlama 30 dk, doğrulama 3 gün geçerli; kullanıcı başına saatte en çok 3 e-posta; kayıtlı olmayan adres de aynı yanıtı alır |
| Grup kurma, türler, geçici isimle üye | Çalışıyor | |
| Davet bağlantısı (süreli, iptal edilebilir), WhatsApp / sistem paylaşımı | Çalışıyor | Paylaşımı kullanıcı başlatır |
| Güvenli davet önizlemesi, yönetici onaylı sahiplenme, kişiye özel davet | Çalışıyor | |
| Roller: yönetici / üye / sınırlı misafir | Çalışıyor | |
| Harcama: tek/çok ödeyen, eşit, tutar, yüzde, pay, kalem | Çalışıyor | |
| Düzenleme, geri alınabilir silme, değişiklik geçmişi | Çalışıyor | Eşzamanlı düzenlemede sürüm denetimi |
| Yorum ve düzeltme talebi | Çalışıyor | Açık talep hatırlatmayı durdurur |
| Belge ekleme (harcama formundan) | Çalışıyor | Her harcamaya isteğe bağlı fotoğraf ya da PDF (en çok 8 MB); harcama ayrıntısında görünür, listede ataş simgesi. Grup kurulurken ya da ayarlardan yönetici "her harcamaya belge zorunlu" kuralını açabilir (varsayılan kapalı); kural sunucuda denetlenir. Fiş bölüşmesi, tekrarlayan gider ve taslaklar kuraldan muaf |
| Bakiyeler, bakiye dökümü, sadeleştirme aç/kapat | Çalışıyor | |
| Çok para birimi, onaylı kur ile çevirme | Çalışıyor | Kur elle girilir |
| Kur önerisi (TCMB) | Dış sağlayıcı bekliyor | `FX_PROVIDER=tcmb` kodu var; bu ortamda ağdan sınanmadı |
| Ödeme talebi, kişiye özel ödeme bağlantısı | Çalışıyor | |
| IBAN ile ödeme, "Ödeme yaptım", alıcı onayı, geri alma | Çalışıyor | Üç ayrı etiket; beyan bakiyeyi değiştirmez |
| Destek asistanı (alttaki küçük düğme, yapay zekâ) | Dış sağlayıcı bekliyor | Kod hazır, sahte API ile uçtan uca sınandı. Soruları yanıtlar, grupları ve kendi bakiyeni okur, harcama taslağı hazırlar; kayıt yalnızca kullanıcı onayıyla. `ASSISTANT_PROVIDER=anthropic` + anahtar olmadan görünmez. Kullanıcı gizleyebilir. Aylık kota: ücretsiz 40, premium 400 |
| Finansım (kişisel harcama raporu) | Çalışıyor | Alt menüde. Hafta / ay / yıl; payına düşen, kendi ödediğin, önceki döneme göre değişim, gün/ay grafiği (dokununca değer yazıyla, tablo görünümü), kategori ve grup kırılımı, en büyük harcamalar. Yalnızca kişinin kendi payı; ödeşmeler harcama sayılmaz; para birimleri çevrilmez, ayrı gösterilir |
| Yönetici paneli / iç CRM (`/admin`) | Çalışıyor (ayar bekliyor) | `ADMIN_EMAILS` + `ADMIN_PASSWORD_HASH` girilince açılır; yoksa 404. Normal giriş + ayrı yönetici parolası, 30 dk boşta kapanan ayrı oturum, 5 hatada 15 dk kilit, işlem günlüğü. Özet sayılar, 30 günlük kayıt grafiği, arama/filtre/sıralama, kullanıcı ayrıntısı (kayıt, son görülme, nasıl geldi, grup ve harcama sayıları), iç notlar. IBAN, harcama başlığı, grup adı, fiş/dekont içeriği gösterilmez. `npm run test:e2e:admin` |
| Google / Apple ile giriş | Çalışıyor (ayar bekliyor) | Ayar girilen sağlayıcının düğmesi görünür (docs/INTEGRATIONS.md). Yeni hesap, tekrar giriş, Profil'den bağla/kaldır, misafiri güvenceye alma. Jeton imzası doğrulanır; tek kullanımlık state + tarayıcı çerezi; Google'da PKCE. Doğrulanmamış aynı e-postalı hesaba otomatik bağlanmaz. Apple için ücretli geliştirici üyeliği gerekir. `npm run test:e2e:social` |
| İki adımlı doğrulama | Çalışıyor | Profil → Güvenlik: karekodla doğrulama uygulaması (Google Authenticator, Microsoft Authenticator, 1Password vb.), 10 kurtarma kodu (indir/kopyala), yeni kod üretme, kapatma (kod ister). Açıksa parola, parola sıfırlama ve Google/Apple girişinde ikinci adım. Aynı kod iki kez geçmez; 5 hatalı denemede bekleyen giriş iptal. Yönetici panelinde açık/kapalı görünür. `npm run test:e2e:2fa` |
| Ödeme sayfasında tek dokunuşla IBAN kopyalama | Çalışıyor | IBAN, alıcı adı ve tutar (banka biçiminde: ayıraçsız, tam tutarda kuruşsuz) ayrı ayrı kopyalanır; kopyalanamazsa "kopyalandı" denmez. Para yine kişinin kendi banka uygulamasından gider; banka bağlantısı ya da yönlendirme yok |
| Dekont yükleme (ödeme bağlantısından, görsel ya da PDF) | Çalışıyor | Yalnızca ödeyen, alıcı ve yönetici görür; bildirime eklenmeyen dekont bir gün sonra silinir. Dekont beyan olarak etiketlenir, ödemeyi kanıtlamaz |
| Kısmi ödeme, ödeme tarihi önerisi | Çalışıyor | |
| Uygulama içi ödeme (sağlayıcı ile) | Dış sağlayıcı bekliyor | Gerçek sağlayıcı bağlı değil; altyapı testlerde sahte sağlayıcıyla sınanıyor |
| İmzalı webhook, idempotency, sıra dışı olay, durum sorgusu, ters işlem | Çalışıyor | Testlerde sahte sağlayıcıyla sınandı; gerçek sağlayıcıyla sınanmadı |
| Fiş: elle kalem girişi, ortak seçim, nihai onay, yeniden açma | Çalışıyor | Seçimler 5 saniyede bir yenilenir |
| Fiş OCR | Dış sağlayıcı bekliyor | `anthropic` adaptörü yazıldı, anahtar olmadığı için canlı sınanmadı |
| Yazarak harcama taslağı (kural tabanlı) | Çalışıyor | Belirsizlikte soru sorar |
| Yazarak taslak (dil modeli) | Dış sağlayıcı bekliyor | Adaptör yazıldı, canlı sınanmadı |
| Konuşarak ekleme | Çalışıyor (tarayıcıya bağlı) | Web Speech API; otomatik testte sınanmadı. Sunucu tarafı konuşma çözümleme yok |
| Tekrarlayan gider (günlük/haftalık/aylık/yıllık), dövizli tutar, seçilen kişiler arasında bölme, değişken fatura taslağı, gün bazlı paylaşım | Çalışıyor | Dövizli kayıt kendi para biriminde tutulur; otomatik kur çevrimi yok |
| Arayüz dili: Türkçe, İngilizce, Almanca, İspanyolca, Rusça, Arapça (sağdan sola) (Profil → Dil; giriş, davet ve ödeme sayfalarında dil düğmesi). Dil seçilmemişse ziyaretçinin ülkesine göre açılır (IP; çevrimdışı veritabanı). Para ve tarih biçimi dile uyar | Çalışıyor | Çeviriler insan çevirmen tarafından gözden geçirilmedi. Hukuki metinler yalnızca Türkçe. "Yazarak ekle" kural ayrıştırıcısı yalnızca Türkçe cümle anlar |
| Aylık özet / gezi özeti, paylaşılabilir metin | Çalışıyor | |
| Sonradan katılanı harcamalara dahil etme, çiftlerin birlikte hesaplaşması | Çalışıyor | |
| Hatırlatmalar (uygulama içi), sıklık sınırı, durdurma kuralları | Çalışıyor | Zamanlayıcı kurulmalı |
| Telefon bildirimi (Web Push) | Çalışıyor | Profil'den cihaz başına açılır; hatırlatmalar gece gitmez. Sahte bildirim servisiyle ve gerçek service worker ile sınandı; gerçek iPhone/Android cihazda henüz sınanmadı. iPhone'da yalnızca ana ekrana eklenmiş uygulamada |
| E-posta / WhatsApp Business bildirimi | Dış sağlayıcı bekliyor | Kanal yok; arayüzde böyle yazıyor |
| Bildirim tercihleri, pazarlama izni ayrımı | Çalışıyor | |
| Hesap dışa aktarımı (JSON), hesap silme | Çalışıyor | |
| KVKK / gizlilik / koşullar | Taslak | Hukuki inceleme yapılmadı |
| Premium: kotalar, grup kuralı, CSV, gelişmiş rapor | Çalışıyor | Yetki elle verilir (`npm run premium:grant`) |
| PDF dışa aktarım | Kısmen | Tarayıcının "yazdır → PDF" özelliğiyle |
| Abonelik satın alma | Dış sağlayıcı bekliyor | Düğme kapalı, fiyat yok |
| Analitik olay katmanı | Çalışıyor | Varsayılan: yerel tablo |
| Amplitude'a gönderim | Dış sağlayıcı bekliyor | Kod var, anahtarla sınanmadı |
| PWA (manifest, ana ekrana ekleme, çevrimdışı uyarı) | Çalışıyor | Finansal veri önbelleğe alınmaz |

## Analitik

16 olay `src/server/analytics.ts` içinde tanımlıdır. Yalnızca izinli alanlar gider (grup türü, bölüşme türü, para birimi, tutar, sayılar). İsim, IBAN, açıklama, fiş içeriği gönderilmez; kullanıcı ve grup kimlikleri HMAC ile takma ada çevrilir.

Yerel `analytics_events` tablosundan örnek ölçümler:

```sql
-- Davetten katılıma dönüşüm
select (select count(*) from analytics_events where name='member_joined')::float
     / nullif((select count(*) from analytics_events where name='invite_opened'),0);

-- Grup başına ilk harcamaya kadar geçen süre
select g.group_hash, min(e.created_at) - min(g.created_at) as sure
from analytics_events g join analytics_events e using (group_hash)
where g.name='group_created' and e.name='first_expense_created' group by 1;

-- Talep edilen tutarın ödenme oranı
select (select sum((props->>'amount_minor')::bigint) from analytics_events where name in ('payment_verified','manual_payment_confirmed'))::float
     / nullif((select sum((props->>'amount_minor')::bigint) from analytics_events where name='payment_request_created'),0);

-- 7 günlük aktif grup
select count(distinct group_hash) from analytics_events where created_at > now() - interval '7 days';
```

İlk hesaplaşmaya kadar süre (`group_settled`), ödeme tamamlama oranı (`payment_started` → `payment_verified`), 30 günlük devamlılık, grup başına aktif üye (`actor_hash`) ve yeniden grup kurma (`group_created.kind = repeat`) aynı tablodan türetilir.
