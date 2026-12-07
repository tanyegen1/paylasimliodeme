// Fiş okuma deneme seti: gerçek veri kullanmadan, bilinen doğru cevaplı fiş fotoğrafları üretir.
// İşletme adları uydurmadır. Tutarlar kuruş cinsindendir.
export const RECEIPTS = [
  {
    id: "market",
    note: "Market fişi: adet satırları, KDV satırları, kart ödemesi",
    merchant: "Yıldız Mahalle Marketi", date: "2026-12-04", currency: "TRY",
    items: [
      ["SÜT 1L", 2, 3950], ["EKMEK", 3, 1500], ["DOMATES KG", 1.254, 5016], ["YOĞURT 1KG", 1, 8990],
      ["ZEYTİNYAĞI 1L", 1, 42900], ["DETERJAN 3KG", 1, 31950], ["MAKARNA 500G", 4, 6600], ["ÇAY 1KG", 1, 21500],
    ],
    discount: 0, service: 0, layout: "market",
  },
  {
    id: "meyhane",
    note: "Restoran adisyonu: servis %10 ve indirim",
    merchant: "Kuytu Meyhane", date: "2026-12-05", currency: "TRY",
    items: [
      ["Rakı 70cl", 1, 180000], ["Beyaz peynir", 2, 36000], ["Kavun", 1, 22000], ["Levrek ızgara", 2, 96000],
      ["Patlıcan salatası", 1, 16000], ["Su", 4, 6000], ["Künefe", 1, 24000],
    ],
    discount: 20000, service: 36000, layout: "restaurant",
  },
  {
    id: "uzun",
    note: "Çok uzun fiş, tek fotoğrafta (küçük yazı)",
    merchant: "Ekin Toptan Gıda", date: "2026-11-28", currency: "TRY",
    items: Array.from({ length: 34 }, (_, i) => {
      const names = ["UN 5KG", "ŞEKER 1KG", "PİRİNÇ 2KG", "MERCİMEK 1KG", "NOHUT 1KG", "SALÇA 830G", "TUZ", "YAĞ 5L", "SABUN", "ŞAMPUAN",
        "PEÇETE", "KAĞIT HAVLU", "BULAŞIK TB", "SU 5L", "MADEN SUYU", "KAHVE", "BİSKÜVİ", "ÇİKOLATA", "LİMON", "SOĞAN KG",
        "PATATES KG", "ELMA KG", "MUZ KG", "PEYNİR KG", "ZEYTİN KG", "YUMURTA 30", "TAVUK KG", "KIYMA KG", "BULGUR 1KG", "SİRKE",
        "KETÇAP", "MAYONEZ", "TEREYAĞ", "BAL"];
      const qty = [1, 2, 1, 3, 1][i % 5];
      return [names[i], qty, qty * (1990 + ((i * 731) % 9000))];
    }),
    discount: 5000, service: 0, layout: "market",
  },
  {
    id: "yan",
    note: "Yan çekilmiş fotoğraf (90° dönük, EXIF yok)",
    merchant: "Çınar Kafe", date: "2026-12-06", currency: "TRY",
    items: [["Türk kahvesi", 2, 14000], ["Çay", 4, 8000], ["Su böreği", 1, 18500], ["Cheesecake", 1, 21000]],
    discount: 0, service: 0, layout: "restaurant", rotate: 90,
  },
  {
    id: "soluk",
    note: "Soluk termal kâğıt, bulanık ve gölgeli",
    merchant: "Deniz Eczanesi", date: "2026-12-01", currency: "TRY",
    items: [["AĞRI KESİCİ 20 TB", 1, 6890], ["VİTAMİN C 30 TB", 1, 18950], ["YARA BANDI", 2, 4500], ["KOLONYA 400ML", 1, 12900]],
    discount: 0, service: 0, layout: "market", faded: true,
  },
  {
    id: "euro",
    note: "Yurt dışı fişi, euro",
    merchant: "Bäckerei Sonnenhof", date: "2026-11-20", currency: "EUR",
    items: [["Brezel", 3, 285], ["Kaffee groß", 2, 680], ["Apfelstrudel", 1, 450], ["Wasser 0,5l", 2, 420]],
    discount: 0, service: 0, layout: "euro",
  },
];

export const totalOf = (r) => r.items.reduce((a, x) => a + x[2], 0) - r.discount + r.service;
