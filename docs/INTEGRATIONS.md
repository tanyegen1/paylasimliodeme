# Entegrasyon kurulumu

Her dış servis bir adaptörün arkasındadır. Anahtar yoksa ilgili özellik kapalı kalır ve arayüz bunu söyler; başarı taklidi yapılmaz.

## Ödeme sağlayıcısı

Durum: gerçek sağlayıcı **bağlı değil**. Uygulamanın FAST'e ya da açık bankacılığa doğrudan erişimi yoktur.

- `PAYMENT_PROVIDER=none` (varsayılan): IBAN göster → kullanıcı kendi bankasından gönderir → "Ödeme yaptım" → alıcı onaylar.
- `PAYMENT_PROVIDER=sandbox`: yalnızca otomatik testlerde (`NODE_ENV=test`) açılan sahte sağlayıcı; canlıda hiçbir ayarla açılmaz.

Gerçek sağlayıcı eklemek için `src/server/providers/payment.ts` içindeki `PaymentProvider` arayüzü, yetkili bir ödeme kuruluşunun ya da bankanın **belgelenmiş** API'siyle uygulanır:

| Yöntem | Görev |
|---|---|
| `methods` | Sağlayıcının gerçekten desteklediği yöntemler (arayüzde yalnızca bunlar yazılır) |
| `quoteFee` | Onaydan önce gösterilecek işlem ücreti |
| `createPayment` | Ödemeyi başlatır; `idempotencyKey` sağlayıcıya iletilmelidir. Sağlayıcının onay sayfasının adresini döndürür |
| `fetchStatus` | Sunucudan durum sorgusu |
| `verifyWebhook` | Sağlayıcının imza şemasını doğrular; doğrulanamazsa `null` |

Hazır olan altyapı: webhook ucu `/api/webhooks/payments`, tekrar eden olayların tek işlenmesi (`webhook_events`), sıra dışı olaylar için durum makinesi, girişim başına tek defter kaydı, talep başına tek açık girişim, kısmi ödeme ve ters işlem. Sağlayıcının sandbox'ında şu senaryolar yeniden sınanmalıdır: başarı, ret, zaman aşımı, çift webhook, geç gelen webhook, iade.

Banka şifresi, OTP, kart numarası ya da CVV uygulamada toplanmaz; onay sağlayıcının sayfasında yapılır. Sağlayıcı desteklemedikçe "tüm bankalar" ya da "tek tıkla ödeme" gibi ifadeler eklenmemelidir.

## Fiş okuma (OCR) ve metinden taslak

- `OCR_PROVIDER=none | anthropic`, `NLP_PROVIDER=rules | anthropic`
- `anthropic` için `ANTHROPIC_API_KEY` gerekir; model `ANTHROPIC_MODEL` ile değiştirilebilir (varsayılan `claude-opus-5-5`). Anahtar yalnızca sunucuda okunur.
- Adaptör: `src/server/providers/ai.ts`. Çıktı şemayla doğrulanır; görsel ve metin "güvenilmeyen veri" olarak işlenir; model yalnızca taslak üretir, kayıt ya da ödeme başlatamaz. Paylar her zaman sunucuda yeniden hesaplanır.
- Bu adaptör anahtar olmadığı için canlı çağrıyla **sınanmadı**. İlk kurulumda gerçek fişlerle doğruluk ölçülmeli ve görsellerin üçüncü tarafa aktarımı aydınlatma metnine eklenmelidir.
- Başka bir OCR servisi için aynı dosyadaki `extractReceipt` işlevine yeni bir dal eklenir.

## Destek asistanı (yapay zekâ)

Ekranın altındaki küçük düğmeyle açılan sohbet (`src/components/assistant.tsx`, sunucu: `src/server/assistant.ts`).

- Açmak için: `ASSISTANT_PROVIDER=anthropic` ve `ANTHROPIC_API_KEY`. İkisi yoksa düğme hiç görünmez. Model `ANTHROPIC_MODEL` (varsayılan `claude-opus-5-5`; daha ucuzu için ör. `claude-haiku-5-5`). Anahtar yalnızca sunucuda okunur.
- Ne yapar: uygulamanın kullanımıyla ilgili soruları yanıtlar; üç aracı var: kullanıcının grupları (`list_groups`), kendi bakiyesi (`get_balances`), harcama taslağı (`draft_expense`). Araçlar yalnızca soran kişinin üyesi olduğu grupları okur.
- Asistan **hiçbir şeyi kaydetmez**: taslak kart olarak gösterilir, kayıt kullanıcı "Harcamayı ekle"ye basınca normal harcama akışından geçer (üyelik, belge kuralı ve paylar sunucuda yeniden denetlenir). Ödeme başlatamaz, banka bilgisi istemez.
- Konuşma yalnızca tarayıcı sekmesinde tutulur; sunucuda saklanmaz, içerik günlüğe yazılmaz. Gönderilenler: kullanıcının mesajları, adı, gerekirse grup/üye adları ve tutarlar. IBAN gönderilmez.
- Sınırlar: kişi başına dakikada 10 mesaj; ayda ücretsiz 40, premium 400 mesaj (`src/config/plans.ts`). Mesaj en fazla 1.500 karakter, konuşma en fazla 20 tur.
- Kullanıcı düğmeyi sohbetten ya da Profil'den gizleyebilir (`users.assistant_hidden`).
- Maliyet: her mesaj Anthropic'e ücretli bir istek (araç kullanırsa 2-3 istek) demektir. Sabit sistem metni önbelleğe alınır. Açmadan önce aylık kota ve modele karar verin.
- Açmadan önce gizlilik / KVKK metnine yapay zekâ sağlayıcısına (Anthropic, yurt dışı) aktarım eklenmeli.
- Testler sahte bir API sunucusuyla çalışır (`tests/assistant.test.ts`, `npm run test:e2e:assistant`); gerçek API ile **sınanmadı**.

## Konuşma

Tarayıcının Web Speech API'si kullanılır (`tr-TR`); ses sunucuya gönderilmez ve saklanmaz. Tüm tarayıcılarda bulunmaz; yoksa kullanıcı yazarak devam eder. Sunucu tarafı konuşma çözümleme istenirse yeni bir adaptör yazılmalı, kayıt izni ve saklama süresi tanımlanmalıdır.

## Bildirimler

`src/server/notify.ts` uygulama içi bildirimi yazar. Kullanıcının bildirimi açık bir cihazı varsa aynı bildirim telefona da gider (`src/server/push.ts`). Bildirimler için e-posta ve WhatsApp kanalları yoktur; e-posta yalnızca hesap işleri (doğrulama, parola sıfırlama) için kullanılır.

- Telefon bildirimi tarayıcıların standart Web Push özelliğiyle gönderilir; ücretli servis yoktur. İçerik uçtan uca şifrelidir (Google, Apple ve Mozilla'nın aktarım sunucuları okuyamaz). Gönderim anahtarı (VAPID) APP_SECRET'tan türetilir ya da `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` ile verilir.
- Sunucu yalnızca bilinen bildirim servislerine istek atar (FCM, Apple, Mozilla, Windows). `PUSH_TEST_ORIGIN` yalnızca uçtan uca testte, aynı makinedeki sahte servis için tanımlanır; canlı ortamda tanımlanmaz.
- Kayıt cihaz ve oturum başınadır: çıkış yapılınca o cihaza bildirim gitmez. Hatırlatmalar kullanıcının saat diliminde 09:00–21:00 arasında gider. iPhone'da yalnızca ana ekrana eklenmiş uygulamada çalışır (iOS 16.4+).

- WhatsApp'ta otomatik mesaj için Meta'nın resmi WhatsApp Business Platform'u (ya da yetkili bir çözüm ortağı), kullanıcı izni ve onaylı mesaj şablonları gerekir. Kullanıcının kişisel WhatsApp hesabı otomatikleştirilmez. Mevcut "WhatsApp'ta paylaş" düğmesi yalnızca hazır metinle sohbeti açar; gönderimi kullanıcı yapar.

## E-posta (hesap doğrulama, parola sıfırlama)

Kod hazır (`src/server/email.ts`, `src/server/account-email.ts`); sağlayıcı olarak Resend'in HTTP API'si kullanılır (`POST https://api.resend.com/emails`, ek paket yok). Ayar yapılmadıkça e-posta özellikleri arayüzde görünmez.

1. resend.com'da hesap aç (ücretsiz katman günde sınırlı e-posta gönderir; ücret ve sınırları güncel fiyat sayfasından kontrol et).
2. Resend panelinde alan adı olarak `paydatr.com` ekle; verdiği DNS kayıtlarını (SPF/DKIM, isteğe bağlı DMARC) Cloudflare DNS'e gir ve doğrulanmasını bekle.
3. Yalnızca gönderim yetkili bir API anahtarı oluştur.
4. Render panelinde ortam değişkenlerini gir: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY=<anahtar>`, `EMAIL_FROM=Payda <bildirim@paydatr.com>`. Anahtar yalnızca sunucuda durur; depoya yazılmaz.
5. Yeniden yayından sonra girişte "Parolamı unuttum" bağlantısı ve profilde e-posta doğrulama görünür.

Notlar:
- E-postada yalnızca kişinin adı ve tek kullanımlık bağlantı bulunur; Resend bu bilgiyi işleyen yurt dışı bir hizmet sağlayıcıdır, gizlilik/KVKK metinlerinde belirtilmelidir.
- Gönderim hatası günlüğe içeriksiz yazılır (`email_send_failed`). Sıfırlama isteği her durumda aynı yanıtı verir; hangi adresin kayıtlı olduğu anlaşılmaz.
- `EMAIL_TEST_BASE_URL` yalnızca uçtan uca test içindir (yalnızca 127.0.0.1/localhost kabul edilir); canlıda tanımlanmaz.

## Google ve Apple ile giriş

Kod hazır (`src/server/oauth.ts`, rotalar `src/app/auth/[provider]/start` ve `/callback`). OpenID Connect yetkilendirme kodu akışı; ek paket yok.
Ayar girilmeyen sağlayıcının düğmesi görünmez. Parola, sağlayıcı erişim/yenileme jetonu saklanmaz; yalnızca değişmez kişi kimliği (`sub`) ve e-posta.

Güvenlik: tarayıcı dönüşüne güvenilmez; kod sunucuda gizli anahtarla takas edilir, kimlik jetonunun imzası sağlayıcının açık anahtarlarıyla
doğrulanır (iss, aud, exp, nonce). state tek kullanımlık (10 dk) ve tarayıcıya çerezle bağlı; Google'da PKCE. Aynı e-postalı hesaba yalnızca
o hesabın e-postası doğrulanmışsa otomatik bağlanır; değilse kişi önce parolayla girip Profil'den bağlar.

**Google (ücretsiz)**
1. console.cloud.google.com → yeni proje → "Google Auth Platform" (OAuth izin ekranı): uygulama adı Payda, destek e-postası, alan adı `paydatr.com`,
   gizlilik politikası `https://paydatr.com/legal/privacy`, koşullar `https://paydatr.com/legal/terms`. Kapsamlar: `openid`, `email`, `profile`.
2. Clients → Create client → Web application. Authorized redirect URI: `https://paydatr.com/auth/google/callback`.
3. Render ortam değişkenleri: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Yeniden başlayınca "Google ile devam et" düğmesi görünür.
4. Yayın durumu "Testing" iken yalnızca test kullanıcısı olarak eklenen hesaplar girebilir; herkes için "In production"a alın.

**Apple (Apple Developer Program üyeliği gerekir; ücretli, güncel ücreti Apple'dan kontrol edin)**
1. developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → App ID oluştur, "Sign in with Apple" yeteneğini aç.
2. Identifiers → Services ID oluştur (ör. `com.paydatr.web`) → Sign in with Apple → Configure: Domain `paydatr.com`,
   Return URL `https://paydatr.com/auth/apple/callback`.
3. Keys → yeni anahtar, "Sign in with Apple" işaretli → `.p8` dosyasını indir (bir kez indirilebilir) ve Key ID'yi not et.
4. Render ortam değişkenleri: `APPLE_CLIENT_ID` (Services ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (.p8 içeriğinin tamamı;
   tek satıra yazılacaksa satır sonları `\n` olabilir).

Notlar:
- Apple ad bilgisini yalnızca ilk girişte verir; kişi e-postasını gizlerse `@privaterelay.appleid.com` adresi gelir.
- Google ve Apple yurt dışı hizmet sağlayıcılardır; gizlilik/KVKK metinlerinde belirtilmelidir (gizlilik taslağına eklendi).
- `OAUTH_TEST_BASE_URL` yalnızca uçtan uca test içindir (sahte sağlayıcı, yalnızca 127.0.0.1/localhost kabul edilir); canlıda tanımlanmaz.

## Analitik

`ANALYTICS_PROVIDER=db | amplitude | none`. `amplitude` için `AMPLITUDE_API_KEY`; olaylar Amplitude HTTP V2 API'sine gönderilir. AB veri bölgesi kullanılacaksa uç adresi `src/server/analytics.ts` içinde değiştirilmelidir.

## Kur

`FX_PROVIDER=manual` (varsayılan) ya da `tcmb` (TCMB günlük kur XML'i, döviz satış). Öneri yalnızca alanı doldurur; kaydedilen kur her zaman kullanıcının onayladığı değerdir.

## Dosya depolama

Yerel disk (`STORAGE_DIR`), herkese açık olmayan klasör. Dosyalar yalnızca üyeye üretilen, 5 dakika geçerli imzalı bağlantıyla sunulur. Birden fazla sunucu ya da kalıcı olmayan disk kullanılacaksa `src/server/storage.ts` nesne depolamaya (S3 uyumlu, özel kova) taşınmalıdır.

## Abonelik

Entegrasyon yok. Planlar `src/config/plans.ts` içinde; fiyat tanımlı değil. Yetki `entitlements` tablosundan okunur; satın alma sağlayıcısı bağlandığında bu tabloya yazması yeterlidir.
