# Metsa Müşteri Defteri — Kurulum Rehberi

Bu rehber, uygulamayı Claude'dan bağımsız olarak kendi hesaplarınızda
çalıştırmak içindir. Toplam süre yaklaşık 20 dakika. Teknik bilgi gerekmez.

Uygulama iki ücretsiz servis kullanır:

- **Firebase (Google):** Giriş sistemi ve veritabanı. Kayıtlar burada, sizin Google hesabınızda durur.
- **GitHub Pages:** Uygulamanın internet adresi. Danışmanlar bu adresi açar.

---

## Bölüm A — Firebase (yaklaşık 10 dakika)

### 1. Proje oluşturun
1. https://console.firebase.google.com adresine Google hesabınızla girin.
2. **Proje oluştur** (Create a project) düğmesine tıklayın.
3. Proje adı olarak `metsa-defter` yazın.
4. Google Analytics sorusunda **kapalı** seçin, **Proje oluştur**'a tıklayın.

### 2. Giriş sistemini açın
1. Sol menüden **Oluştur (Build) → Authentication**'a girin, **Başlayın**'a tıklayın.
2. **E-posta/Şifre** satırına tıklayın.
3. Yalnızca ilk anahtarı (**E-posta/Şifre**) açın, **Kaydet**'e basın.

### 3. Veritabanını oluşturun
1. Sol menüden **Oluştur (Build) → Firestore Database**'e girin, **Veritabanı oluştur**'a tıklayın.
2. Konum olarak **europe-west3 (Frankfurt)** seçin. Bu seçim sonradan değiştirilemez.
3. **Üretim modunda başlat** (production mode) seçin ve oluşturun.

### 4. Güvenlik kurallarını yapıştırın
1. Firestore ekranında üstteki **Kurallar** (Rules) sekmesine girin.
2. Oradaki yazının tamamını silin.
3. Bu klasördeki `firestore.rules` dosyasının içeriğini olduğu gibi yapıştırın.
4. **Yayınla** (Publish) düğmesine basın.

Bu kurallar, her danışmanın yalnızca kendi kayıtlarını görmesini, sizin ise
hepsini görmenizi sağlar.

### 5. Kendinizi broker olarak tanımlayın
1. Firestore ekranında **Veri** (Data) sekmesine girin, **Koleksiyon başlat**'a tıklayın.
2. Koleksiyon kimliği olarak tam olarak `yoneticiler` yazın: hepsi küçük harf, Türkçe karakter yok.
   `Yöneticiler` yazılırsa uygulama broker'ı bulamaz ve "Onay bekleniyor" ekranı çıkar.
3. Belge kimliği olarak giriş yapacağınız e-posta adresini **küçük harflerle** yazın.
4. Bir alan ekleyin: alan adı `ad`, türü `string`, değeri `Metin Saraç`.
5. **Kaydet**'e basın.

### 6. Bağlantı bilgilerini alın
1. Sol üstteki dişli simgesinden **Proje ayarları**'na girin.
2. Aşağıdaki **Uygulamalarınız** bölümünde web simgesine (`</>`) tıklayın.
3. Takma ad olarak `metsa-defter` yazın. Hosting kutusunu **işaretlemeyin**. **Uygulamayı kaydet**'e basın.
4. Ekranda `const firebaseConfig = { apiKey: ..., ... }` gibi bir blok çıkar.
   Bu bloğu kopyalayıp Claude'a gönderin.

Bu bilgiler şifre değildir, internette görünmelerinde sakınca yoktur.
Verilerin güvenliğini 4. adımdaki kurallar sağlar.

---

## Bölüm B — Yayın: GitHub Pages (yaklaşık 5 dakika)

1. GitHub'da **New repository** ile yeni bir depo açın.
   - Adı: `metsa-defter`
   - Görünürlük: **Public**. Depoda sadece uygulama kodu olur, müşteri verisi olmaz.
   - **Add a README file** kutusunu işaretleyin.
2. Claude'a "depo hazır" deyin. Claude uygulama dosyalarını bu depoya gönderir.
3. Depoda **Settings → Pages**'e girin.
   - **Branch** olarak `main` ve `/ (root)` seçin, **Save**'e basın.
   - Birkaç dakika sonra adres hazır olur: `https://<github-kullanıcı-adınız>.github.io/metsa-defter/`
4. Firebase'e dönün: **Authentication → Ayarlar (Settings) → Yetkili alan adları**
   bölümüne `<github-kullanıcı-adınız>.github.io` adresini ekleyin.

---

## Bölüm C — İlk giriş ve danışmanların eklenmesi

1. Uygulama adresini açın ve **Hesap oluştur**'a tıklayın.
   A-5. adımda yazdığınız e-postayı kullanın.
2. E-postanıza gelen doğrulama bağlantısına tıklayın.
   Uygulamada **Doğruladım, devam et**'e basın.
3. Üst menüde **Ofis geneli** ve **Danışmanlar** sekmeleri görünür.
4. **Danışmanlar** sekmesinde her danışmanın adını ve e-postasını ekleyin.
5. **Mesajı kopyala** ile davet metnini alıp danışmana WhatsApp'tan gönderin.
6. Danışman aynı e-postayla hesap açıp doğruladığında deftere girer.

**Danışmanı çıkarmak:** **Danışmanlar** sekmesinde **Erişimi kapat**'a basın.
Danışman artık giremez, girdiği kayıtlar ise silinmez.

**Telefona kurulum:**
- Android/Chrome: Uygulamada çıkan **Ana ekrana ekle** düğmesine basın.
- iPhone: Safari'de **Paylaş** düğmesine, sonra **Ana Ekrana Ekle**'ye dokunun.

---

## Bilinmesi gerekenler

**Ücretsiz kullanım sınırı.** Firebase'in ücretsiz planı günde 50.000 okuma ve
20.000 yazma işlemi içerir. 15–20 danışmanlı bir ofis için genellikle yeterlidir.
Sınır aşılırsa uygulama o gün için yavaşlar veya durur. Kredi kartı girilmediği
sürece hiçbir ücret çıkmaz.

**Kişisel veriler (KVKK).** Defterde müşterilerin isim ve telefonları tutulur,
veriler Google'ın Frankfurt'taki sunucularında saklanır. Yurt dışına veri
aktarımı ve müşteri onayı konusunda bir hukuk danışmanının görüşünü almanız önerilir.

**Şifresini unutan danışman.** Giriş ekranındaki **Şifremi unuttum** bağlantısını kullanır.

**Güncelleme.** Uygulamada değişiklik gerektiğinde dosyalar GitHub deposunda
güncellenir. Telefonlar yeni sürümü kendiliğinden alır.

---

## Teknik notlar (geliştirici için)

- Uygulama tek sayfalık, derleme gerektirmeyen statik bir web uygulamasıdır:
  `index.html`, `stil.css`, `app.js`, `firebase-config.js`, `sw.js`, `manifest.webmanifest`.
- Firebase JS SDK 10.12.2, gstatic CDN'den ES modülü olarak yüklenir.
- Veri yapısı ve erişim kuralları `firestore.rules` dosyasının başında açıklanmıştır.
- Kural testleri `test/kurallar.test.mjs` dosyasındadır. Firestore emülatörüyle çalıştırılır:
  `npx firebase emulators:exec --only firestore "node test/kurallar.test.mjs firestore.rules"`
  (emülatör portu 8085, proje kimliği `demo-metsa`).
- Yerel test: `?emu=1` parametresiyle localhost'ta açılan uygulama, Auth (9099) ve
  Firestore (8085) emülatörlerine bağlanır.
- Service worker sürümü `sw.js` içindeki `SURUM` değeriyle yönetilir. Her yayında artırın.
