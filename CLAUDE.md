# Proje notları (kalıcı kararlar)

## Kimlik — unutma
- **Ürün adı (kullanıcıya görünen): Payda.** Logo ve yazı "Payda / Logo kullanım rehberi v2.0"ya göre.
- **Alan adı: paydatr.com.** Bağlantılar `APP_URL=https://paydatr.com` ile üretilir (`render.yaml`).
- **Teknik ad: paydatr.** Paket adı, geliştirme/test/Codespaces veritabanları (`paydatr_dev`, `paydatr_test`).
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
- Diller: Türkçe (asıl), İngilizce, Almanca, İspanyolca, Rusça, Arapça. Tüm metinler `src/locales/*.ts`; elle yazılmış arayüz metni yok.
  Yeni anahtar **altı dosyaya birden** eklenir (eksik anahtar derleme hatası; `tests/i18n.test.ts` yer tutucuları da denetler).
  Dil sırası: çerez `pz_lang` (kullanıcının seçimi her zaman kazanır) → IP ülkesi (`src/server/geo.ts`: Cloudflare başlığı,
  yoksa çevrimdışı CC0 veritabanı; IP dışarı gönderilmez, saklanmaz) → tarayıcı dili → Türkçe. Ülke→dil eşlemesi `geo.ts`'te
  (Arnavutluk → Rusça kullanıcı isteği). Para/tarih biçimi dile göre (`formatMoney`, `intlLocale()`).
  Arapça sağdan sola: yön sınıfları mantıksal olmalı (`ms/me/ps/pe/start/end/text-start/text-end`), `left/right`, `ml/mr`,
  `pl/pr` kullanma; `space-x` yanına `rtl:space-x-reverse`; ok simgelerine `rtl:-scale-x-100`.
  Hukuki metinler (`src/content/legal`) yalnızca Türkçe. "Yazarak ekle" kural ayrıştırıcısı yalnızca Türkçe anlar.
- **Demo yok:** demo hesabı, demo verisi, demo şeridi ya da sahte ödeme/fiş ekranı geri eklenmez (kullanıcı kararı).
  Testlerdeki sahte ödeme sağlayıcısı yalnızca `NODE_ENV=test` iken açılır.
- Örneklerde ve test verilerinde **"Ece" adı kullanılmaz** (kullanıcı isteği). Örnek kişiler: Tan, Zeynep, Can, Defne, Mert.
- Gecikmiş borçlarda utandırıcı/yargılayıcı dil yok. Renk tek başına anlam taşımaz (her zaman metin de olur).
- Ödeme: gerçek sağlayıcı yok; manuel beyan, alıcı onayı ve sağlayıcı doğrulaması ayrı etiketlerle gösterilir.

## Canlı ortam (Render, ücretli)
- `render.yaml`: plan satırı bilerek yok (Render panelde seçilen planı korur). Veritabanı **free olmamalı**
  (ücretsiz veritabanı 30 gün sonra silinir, yedeklenmez).
- Yayından önce: `npm run db:migrate`. Render veritabanının adı `payimiz_demo` olarak kaldı (değiştirilemez); içeriği canlı veridir.
- Zamanlanmış işler uygulama içinde (`src/instrumentation.ts`, `RUN_JOBS=true`); ayrı cron hizmeti yok.
- Fiş fotoğrafları kalıcı diskte: `STORAGE_DIR=/var/data/uploads`.
- E-posta (yalnızca hesap doğrulama + parola sıfırlama): Resend, `EMAIL_PROVIDER=resend` + `RESEND_API_KEY` + `EMAIL_FROM`
  (`src/server/email.ts`, `account-email.ts`). Ayarlanmadıkça arayüzde gizli; o zamana kadar parola sıfırlama Render Shell'den
  `npm run user:reset-password -- <e-posta>`. `EMAIL_TEST_BASE_URL` yalnızca e2e içindir, canlıda tanımlanmaz.
- Harcamaya belge: her harcamada isteğe bağlı; grup ayarı `require_attachment` (varsayılan kapalı, yalnızca yönetici) açıkken
  sunucu belgesiz harcamayı reddeder. Fiş bölüşmesi, tekrarlayan gider ve taslak muaf.
- Destek asistanı (`src/server/assistant.ts`, alttaki küçük düğme): `ASSISTANT_PROVIDER=anthropic` + `ANTHROPIC_API_KEY` ile açılır
  (ücretli; açmak kullanıcı onayı ister). Yalnızca taslak hazırlar, kaydetmez; kayıt kullanıcı "Harcamayı ekle"ye basınca.
  Konuşma sunucuda saklanmaz. Kullanıcı Profil'den gizleyebilir. Testler sahte API ile (`ANTHROPIC_BASE_URL`).
- Finansım (`/finances`): kişinin kendi payı; alt menüde "Gruplar" yerine. Gruplar ana sayfada ve `/groups`'ta.
- Premium elle: `PREMIUM_EMAILS` (virgülle ayrılmış e-postalar).
- Yönetici paneli / iç CRM (`/admin`, `src/server/admin.ts`): iki katman: `ADMIN_EMAILS`'teki hesapla normal giriş + yönetici parolası
  (`ADMIN_PASSWORD_HASH`, yalnızca scrypt özeti; `npm run admin:hash-password`). Yönetici değilse 404. Oturum ayrı çerez `pz_admin`
  (path `/admin`, Strict), 30 dk boşta / 8 saatte kapanır; 5 hatalı denemede 15 dk kilit. Tüm girişler ve görüntülemeler `admin_audit`'te.
  Panel IBAN, harcama başlığı, grup adı, fiş/dekont içeriği GÖSTERMEZ (yeni alan eklerken bu kurala uy). İç notlar hesap silinince silinir.
- Google / Apple ile giriş (`src/server/oauth.ts`, `/auth/<google|apple>/start|callback`): `GOOGLE_CLIENT_ID`+`GOOGLE_CLIENT_SECRET`,
  `APPLE_CLIENT_ID`+`APPLE_TEAM_ID`+`APPLE_KEY_ID`+`APPLE_PRIVATE_KEY`; girilmeyenin düğmesi gizli. Apple üyeliği ücretli (açmak kullanıcı onayı ister).
  Jeton imzası JWKS ile doğrulanır; state tek kullanımlık + `pz_oauth` bağlama çerezi; Google'da PKCE. Sağlayıcı jetonu saklanmaz.
  Aynı e-postalı hesaba yalnızca o hesabın e-postası doğrulanmışsa otomatik bağlanır (aksi hâlde hesap ele geçirme riski) — gevşetme.
  Son giriş yolu kaldırılamaz. `OAUTH_TEST_BASE_URL` yalnızca e2e içindir, canlıda tanımlanmaz.
- İki adımlı doğrulama (`src/server/twofactor.ts`, `totp.ts`; Profil → Güvenlik): doğrulama uygulaması (TOTP, RFC 6238) + 10 tek kullanımlık
  kurtarma kodu (yalnızca özetleri). Açıksa TÜM oturum açma yollarında ikinci adım (`/login/2fa`): parola, parola sıfırlama, Google/Apple.
  Yeni bir oturum açma yolu eklerken `startSessionOr2fa`/`requiresTwoFactor` kullan, doğrudan `startSession` çağırma. Aynı kod iki kez
  kabul edilmez; bekleyen giriş 10 dk / 5 deneme. Gizli anahtar APP_SECRET'tan türetilen anahtarla şifreli: APP_SECRET değişirse
  doğrulama uygulaması kodları geçersiz olur, kişiler kurtarma koduyla girip yeniden kurar.
- Şirket giderleri "İş / Şirket" grup türüyle tutulur (`work`).
- Telefon bildirimi (Web Push, `src/server/push.ts`): ayar gerekmez, VAPID anahtarı APP_SECRET'tan türetilir. APP_SECRET
  değişirse herkesin bildirimi kapanır. `PUSH_TEST_ORIGIN` yalnızca e2e içindir, canlıda tanımlanmaz.
- Dekont: ödeme bağlantısından yüklenir; yalnızca ödeyen, alıcı ve yönetici görür. Dekont beyandır, ödemeyi kanıtlamaz.

## Komutlar
- `npm test` (PostgreSQL `paydatr_test` gerekir), `npm run test:e2e`, `npm run test:e2e:features`, `npm run test:e2e:company`, `npm run test:e2e:recurring`, `npm run test:e2e:language`, `npm run test:e2e:email`, `npm run test:e2e:assistant`, `npm run test:e2e:admin`, `npm run test:e2e:social`, `npm run test:e2e:2fa`,
  `npm run test:e2e:push` (sunucu `PUSH_TEST_ORIGIN=http://127.0.0.1:9787` ile açık olmalı). `test:e2e:email` için sunucu `EMAIL_PROVIDER=resend RESEND_API_KEY=re_test EMAIL_FROM="Payda <bildirim@paydatr.test>" EMAIL_TEST_BASE_URL=http://127.0.0.1:9788` ile açık olmalı.
  `test:e2e:assistant` için sunucu `ASSISTANT_PROVIDER=anthropic ANTHROPIC_API_KEY=sk-ant-test ANTHROPIC_BASE_URL=http://127.0.0.1:9789` ile açık olmalı.
  `test:e2e:admin` için sunucu `ADMIN_EMAILS=admin-e2e@paydatr.test` ve betiğin başındaki test `ADMIN_PASSWORD_HASH` ile açık olmalı.
  `test:e2e:social` kendi sahte sağlayıcısını 127.0.0.1:9790'da açar; sunucu betiğin başındaki `OAUTH_TEST_BASE_URL` ve sahte anahtarlarla açık olmalı.
  `test:e2e:2fa` aynı sunucu ayarlarıyla çalışır (Google ile girişte ikinci adımı da dener).
  Kayıt sınırı saatte 10: e2e paketleri arasında sunucuyu yeniden başlat.
