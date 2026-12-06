<p><img src="public/brand/payda-logo.svg" alt="Payda" height="56"></p>

# Payda

> **Hesabı paylaş. Kolayca ödeş.**

Türkiye için ortak harcama ve hesaplaşma uygulaması. Bir kişi ev, tatil ya da yemek grubu kurar, WhatsApp'tan bağlantı gönderir; arkadaşları uygulama indirmeden katılır, payını görür ve ödeşir.

Ad ve marka metinleri tek dosyadan değişir: `src/config/brand.ts`. Logo dosyaları `public/brand/` içinde; uygulamadaki logo, "Payda / Logo kullanım rehberi v2.0" PDF'indeki vektörlerden birebir çıkarıldı (`src/components/logo-paths.ts`). Marka tescili ve alan adı doğrulanmamıştır.

Görünen ad **Payda**, alan adı **paydatr.com**, teknik ad **paydatr**. Yalnızca Render'daki hizmet/veritabanı adları (`payimiz`, `payimiz-db`) eski adla kalır: değiştirmek Render'da yeni kaynak açar. Kullanıcıya görünmezler.


## Kendi internet adresiyle yayınla (Render)

[![Render'a yükle](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/tanyegen1/paylasimliodeme)

1. Düğmeye bas, Render'a **GitHub hesabınla** giriş yap.
2. Açılan sayfada **Apply** (Uygula) de. Render, `render.yaml` dosyasına göre web sunucusunu ve PostgreSQL veritabanını kendisi kurar.
3. İlk kurulum birkaç dakika sürer. Bitince Render panelinde `payimiz` hizmetine tıkla; üstte `https://payimiz-….onrender.com` biçiminde adres görünür. Bu adres herhangi bir telefondan açılır.

Bu kurulum **DEMO** içindir (örnek kişiler, sandbox ödeme, gerçek para yok). Ücretsiz planın sınırları Render'ın fiyat sayfasında yazar; ücretsiz sunucu bir süre kullanılmayınca uyur ve ilk açılış yavaş olabilir, ücretsiz veritabanının da süresi sınırlı olabilir. Yüklenen fiş fotoğrafları kalıcı değildir (sunucu yeniden başlayınca silinir).

## Alan adı: paydatr.com

1. Render panelinde `payimiz` web hizmetini aç → **Settings → Custom Domains → Add Custom Domain**.
   `paydatr.com` ve `www.paydatr.com` adreslerini ekle.
2. Render her biri için girilmesi gereken DNS kaydını (tür ve değer) gösterir. Bu değerleri alan adını aldığın
   firmanın DNS panelinde **aynen** oluştur. Aynı ad için eski A/AAAA/CNAME kayıtları varsa sil.
3. Render'da **Verify** de. DNS yayılması birkaç dakika ile birkaç saat sürebilir; HTTPS sertifikasını Render kendisi alır.
4. `render.yaml` içinde `APP_URL=https://paydatr.com` tanımlı: davet ve ödeme bağlantıları bu adresle üretilir.

## GitHub'da çalıştır (Codespaces)

[![GitHub Codespaces'ta aç](https://github.com/codespaces/badge.svg)](https://codespaces.new/tanyegen1/paylasimliodeme)

1. Yukarıdaki düğmeye bas, açılan sayfada **Create codespace**'e tıkla.
2. İlk açılış birkaç dakika sürer: veritabanı kurulur, demo verisi yüklenir, uygulama derlenir.
3. Uygulama yeni sekmede açılır. Açılmazsa alttaki **Ports** sekmesinde 3000 numaralı satırdaki küre simgesine tıkla.
4. Giriş ekranında **Demo hesabıyla gez** bölümünden bir isim seç.

Bu kurulum yalnızca **demo** içindir: örnek kişiler, sandbox ödeme (gerçek para yok), örnek fiş okuma.
Codespace bir süre kullanılmayınca kendiliğinden durur; tekrar açınca uygulama yeniden başlar.
Bağlantıyı başkalarıyla paylaşmak için **Ports** sekmesinde 3000'e sağ tıklayıp görünürlüğü **Public** yap; bağlantı codespace açıkken çalışır.
Codespaces kişisel hesaplarda aylık ücretsiz kullanım kotasıyla gelir; kota ve fiyatlar için GitHub'ın Codespaces faturalandırma sayfasına bak.

Uygulama durursa terminalde: `bash .devcontainer/start.sh`

## Teknoloji

| Katman | Seçim | Neden |
|---|---|---|
| Uygulama | Next.js 15 (App Router) + TypeScript | Sunucu bileşenleri ve sunucu eylemleriyle hesap ve yetki sunucuda kalır |
| Arayüz | Tailwind CSS, mobil öncelikli PWA | Ana ekrana eklenebilir; uygulama indirmek gerekmez |
| Veri | PostgreSQL 16, düz SQL migration | Para için BIGINT, tekillik ve kilitlerle idempotency |
| Kimlik | Kendi oturum katmanı (httpOnly çerez, scrypt) | Ortamda Supabase/Docker yoktu; dış servis gerektirmez |
| Dış servisler | Adaptörler: ödeme, OCR, metin taslağı, bildirim, analitik, kur, depolama | Anahtar yokken de çalışır; eksik olan açıkça etiketlenir |

Supabase kullanılmadığı için RLS politikası yoktur. Erişim kontrolü sunucu servis katmanında, her işlemde grup üyeliği doğrulanarak yapılır ve testlerle sınanır (bkz. `docs/LAUNCH_CHECKLIST.md`, "veritabanı düzeyinde ikinci katman").

## Yerelde çalıştırma

Gerekenler: Node 22+, PostgreSQL 14+.

```bash
createuser -P paydatr            # parola: paydatr
createdb -O paydatr paydatr_dev
createdb -O paydatr paydatr_test
cp .env.example .env.local       # APP_SECRET ve CRON_SECRET değerlerini değiştirin
npm install
npm run db:migrate
npm run dev                      # http://localhost:3000
```

### Demo ortamı (ayrı veritabanı)

Demo verisi gerçek hesaplarla aynı veritabanına yazılamaz; betik, `DEMO_MODE=true` ve adında "demo" geçen bir veritabanı ister.

```bash
createdb -O paydatr paydatr_demo
export DEMO_MODE=true DATABASE_URL=postgres://paydatr:paydatr@localhost:5432/paydatr_demo
export PAYMENT_PROVIDER=sandbox PAYMENT_WEBHOOK_SECRET=yerel-demo-anahtari OCR_PROVIDER=demo APP_URL=http://localhost:3001
npm run db:seed:demo
npm run build && npx next start -p 3001
```

Giriş ekranındaki demo hesap düğmeleriyle (Tan, Zeynep, Can, Defne, Mert) "Kadıköy Ev", "Bodrum Hafta Sonu" ve "Cuma Yemeği" gruplarını gezebilirsiniz. Her sayfada DEMO şeridi görünür.

### Zamanlanmış işler

Tekrarlayan giderler, hatırlatmalar ve süresi dolan talepler için günde en az bir kez:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/cron
```

ya da `npm run jobs:run`. İşler tekrar çalıştırılmaya dayanıklıdır. Zamanlayıcı kurulmamışsa tekrarlayan giderler grup sayfası açıldığında da üretilir; hatırlatmalar için zamanlayıcı şarttır.

## Testler

```bash
npm test                 # 62 test: hesap motoru + PostgreSQL üzerinde servis testleri (paydatr_test)
npm run test:e2e         # mobil tarayıcı: davet → katılım → harcama → ödeş (uygulama :3000'de açıkken)
npm run test:e2e:demo    # demo ortamı: sandbox ödeme, fiş, OCR, metinden taslak (:3001'de açıkken)
```

Sonuçlar ve özellik durumu: [`docs/STATUS.md`](docs/STATUS.md). Entegrasyon kurulumu: [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md). Yayın öncesi işler: [`docs/LAUNCH_CHECKLIST.md`](docs/LAUNCH_CHECKLIST.md).

## Kod haritası

```
db/migrations/        Şema (SQL)
src/lib/              Saf hesap kodu: money, split, balances, expense-calc, nlp-rules, iban
src/server/           Servisler (yetki + iş kuralları): auth, groups, invites, expenses, ledger,
                      payments, receipts, recurring, reminders, nl, storage, analytics …
src/server/providers/ Ödeme ve yapay zekâ adaptörleri
src/app/              Ekranlar, sunucu eylemleri (actions.ts), API uçları
src/locales/tr.ts     Tüm arayüz metinleri
src/config/           Marka ve plan (ücretsiz/premium) yapılandırması
src/content/legal/    Düzenlenebilir hukuki metin TASLAKLARI
tests/, e2e/          Testler
```

## Temel tasarım kararları

- **Para tam sayıdır.** Tutarlar kuruş olarak BIGINT saklanır; kur çevirisi BigInt ile yapılır. Kayan nokta kullanılmaz.
- **Yuvarlama görünür ve deterministiktir.** Artan kuruşlar en büyük küsurata, eşitlikte üye sırasına göre dağıtılır; her payda `rounding_minor` saklanır ve arayüzde `*` ile gösterilir.
- **Bakiye saklanmaz, hesaplanır.** Tek kaynak: etkin harcamalar + geri alınmamış kesin ödemeler.
- **Plan, beyan ve kesin ödeme ayrıdır.** `payment_requests` (talep), `manual_payment_reports` (beyan), `payment_attempts` (sağlayıcı girişimi), `payments` (defter). Bakiyeyi yalnızca `payments` değiştirir.
- **Borç sadeleştirme** açgözlü bir yöntemdir: en fazla (kişi − 1) transfer üretir, net bakiyeyi değiştirmez; "en az transfer" iddia edilmez. Gruplar arası mahsup yoktur.
- **Misafir güvenliği.** Genel davetle gelen biri geçici bir ismi ancak yönetici onayıyla sahiplenir; yöneticinin ürettiği kişiye özel davet tek kullanımlıktır. Ödeme bağlantısı üyelik vermez.
- **Ortak cüzdan yok.** Uygulama para tutmaz, kullanıcı adına transfer yapmaz.
