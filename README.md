# Parlaroom

Chet tilida **og'zaki** gapirishni mashq qilish platformasi (parlaroom.com).
Foydalanuvchi uch xil usulda ovoz bilan gaplashadi: AI suhbatdosh bilan, bitta tasodifiy odam bilan yoki 5 kishigacha bo'lgan ovozli xonada. Yozma chat yordamchi sifatida qoladi.

## Ovoz (asosiy urg'u)
- AI bilan: mikrofonni bosib gapiriladi, nutq matnga aylanadi (brauzerning SpeechRecognition'i), AI javobi personajning jinsiga mos ovozda o'qiladi (speechSynthesis), aytilayotgan so'zlar ekranda yonib boradi. "Qo'lsiz" rejimda AI gapirib bo'lgach, sayt o'zi yana tinglaydi.
- "To'g'ri ayt" mashqi: har bir tuzatishda iborani eshitish va qayta aytish tugmasi bor, sayt moslik foizini hisoblaydi.
- Odamlar bilan: WebRTC orqali jonli ovozli suhbat (1 ga 1 va 5 kishilik xonalar), kim gapirayotgani halqa bilan ko'rinadi, ovozni o'chirish tugmasi bor. Har kimning gapi jonli subtitr bo'lib boshqalarga ko'rinadi va chatga yoziladi, so'zni bosib tarjima qilish mumkin.
- Statistika: gapirilgan daqiqalar, daqiqasiga so'z (gapirish tezligi), kunlik gapirish grafigi, reyting gapirish vaqti bo'yicha.
- Nutqni matnga aylantirish Chrome, Edge va Safari'da ishlaydi. Firefox'da ovozli suhbat ishlaydi, lekin subtitrlar chiqmaydi va AI bilan yozib gaplashiladi.
- Ovozli xonalar uchun HTTPS shart (brauzer mikrofonga faqat HTTPS'da ruxsat beradi). Mobil internet va korporativ tarmoqlarda ishonchli ulanish uchun TURN server qo'shing (`.env` dagi `TURN_*`).

## Namunaviy versiya (server kerak emas)
`node demo/build.mjs` buyrug'i `dist/parlaroom-preview.html` faylini yaratadi: butun interfeys va brauzer ichidagi soxta server bitta faylda. Uni ochib, barcha sahifalarni ko'rib chiqish mumkin. Odamlar va ma'lumotlar namunaviy, mikrofon esa bu versiyada ishlamaydi.

## Imkoniyatlar

**AI suhbatdosh**
- Foydalanuvchi personajni o'zi yaratadi: jinsi, ismi, yoshi, shahri, qiziqishlari.
- Suhbat uslubi: tanishuv, tanlangan mavzu yoki rolli sahna (aeroport, restoran, intervyu va boshqalar).
- Fe'li: yumshoq, oddiy, qattiqqo'l yoki jahldor. Jahldor rejimda so'kish va shaxsiy haqorat taqiqlangan.
- Xatoni qachon aytishini ham foydalanuvchi tanlaydi: darhol, suhbat oxirida yoki faqat jiddiy xatolarni.
- Xatolar "qizil ruchka" uslubida ko'rsatiladi: noto'g'ri qism chizib tashlangan, yonida to'g'risi va ona tilida qisqa izoh.
- Daraja A1 dan C2 gacha. Foydalanuvchi yaxshi javob bersa, AI darajani o'zi asta ko'taradi, qiynalsa pasaytiradi.
- Suhbat oxirida hisobot chiqadi: ball, kuchli tomonlar, nimaga e'tibor berish kerak, yangi so'zlar va barcha tuzatishlar.

**Odamlar bilan suhbat**
- Yakkama-yakka: bir xil tilni o'rganayotgan, darajasi yaqin odam bilan juftlash. Uzoq kutilsa, daraja farqi biroz kengaytiriladi.
- Guruhlar: har bir xonada 5 kishigacha. Foydalanuvchi xonani o'zi tanlab qo'shiladi yoki yangisini ochadi. Xonada til, daraja va mavzu bo'ladi.
- Kirganda har kimning tanishtiruv kartochkasi chiqadi: ism, davlat, ona tili, daraja, qiziqishlar.
- Guruhda gap 90 soniya to'xtab qolsa, AI suhbatni davom ettirish uchun savol tashlaydi.
- "Yozyapti" belgisi, onlayn holati, do'st qilish, bloklash va shikoyat qilish bor.
- Xavfsizlik: so'kinishlar yulduzcha bilan yashiriladi, telefon va karta raqamlari avtomatik berkitiladi.

**Boshqa imkoniyatlar**
- Istalgan xabardagi so'zni bosib tarjimasini ko'rish va so'z daftariga saqlash mumkin.
- Statistika: kunlik seriya, gaplashilgan daqiqalar, yozilgan so'zlar soni, 30 kunlik grafik, xato turlari, AI suhbat ballari va haftalik reyting.
- Admin panel: umumiy ko'rsatkichlar, foydalanuvchilarni qidirish, bloklash va shikoyatlarni ko'rib chiqish.
- Interfeys 3 tilda: ingliz, o'zbek, rus. O'rganish uchun 11 ta til bor: ingliz, rus, xitoy, koreys, nemis, turk, yapon, arab, fransuz, ispan, o'zbek.
- Mobilga mos dizayn.

**Telefon qo'ng'irog'idek suhbat**
- Mikrofon bir marta bosiladi va qo'ng'iroq tugaguncha ochiq turadi. Sayt gapingiz tugaganini o'zi sezadi (pauza), gapni serverda matnga aylantiradi, suhbatdosh javob beradi va yana eshitadi. Hech narsa bosish shart emas.
- Suhbatdosh tabiiy, his-tuyg'uli ovozda gapiradi (kulgi, hayrat, xafalik ovozda seziladi).
- Buning uchun `OPENAI_API_KEY` kerak (yoki faqat eshitish uchun bepul Groq: `STT_API_URL`, `STT_API_KEY`). Kalit bo'lmasa, brauzerning o'z ovozi va mikrofoni ishlatiladi.
- Suhbatdosh oldingi suhbatlarda aytganlaringizni eslab qoladi va keyingi safar so'raydi ("Imtihoning qanday o'tdi?").

**Bo'sh vaqtda suhbat va musiqa**
- AI suhbatdosh telefon qo'ng'irog'idek gaplashadi: bir marta bosiladi, keyin navbatma-navbat davom etadi. Ekranda faqat hozir aytilayotgan gap subtitr bo'lib chiqadi.
- "Michael Jackson qo'yib ber" desangiz, qo'shiqni qo'yadi (kalitsiz 30 soniyalik iTunes preview, `YOUTUBE_API_KEY` bilan YouTube'dan to'liq qo'shiq). Qo'shiq tugagach, u haqida savol beradi yoki boshqasini taklif qiladi. Qo'shiq matnini AI yozmaydi va aytmaydi (mualliflik huquqi).

**O'qish rejasi, darslar va eslatmalar**
- Reja: maqsad (IELTS bali yoki CEFR daraja) va muddat tanlanadi. Sayt yo'l xaritasini (asos, ko'nikmalar, imtihon mashqi) va kunlik vazifalarni tuzadi. Muddat real emas bo'lsa, buni ochiq aytadi.
- Kunlik vazifalar: dars, AI bilan gapirish, daftarga yozish (matn yoki daftar rasmi), qoidani yoddan yozish, sinov test bo'limlari. Yozma vazifalarni AI tekshirib, ball va tuzatishlar beradi. Dars, gapirish va test vazifalari o'zi belgilanadi.
- Darslar: 19 ta mavzu (A0-A2), AI o'qituvchi o'quvchining ona tilida tushuntiradi.
- Bildirishnomalar: saytdagi qo'ng'iroqcha va brauzer push xabarlari (har kuni belgilangan soatda).
- Ovoz klonlash (NeuronAI): suhbatdosh tanish odamning ovozida gapiradi. Ovoz egasi rozilik gapini o'zi o'qib yozdiradi, shu yozuvdan ovoz yaratiladi.

## Joylashtirish: GitHub + Render (bepul boshlash)

Kod GitHub'da turadi, Render har push'dan keyin saytni o'zi yangilaydi.

1. **Baza (Turso, bepul).** Render'ning bepul serverida disk har qayta ishga tushishda tozalanadi, shuning uchun login va natijalar Turso'da saqlanadi. turso.tech'da ro'yxatdan o'ting, keyin:
   ```bash
   turso db create parlaroom
   turso db show --url parlaroom        # TURSO_DATABASE_URL
   turso db tokens create parlaroom     # TURSO_AUTH_TOKEN
   ```
2. **Push kalitlari:** `npx web-push generate-vapid-keys` (VAPID_PUBLIC_KEY va VAPID_PRIVATE_KEY).
3. **Render:** render.com'ga GitHub bilan kiring, New -> Blueprint -> `parlaroom` repo. `render.yaml` o'qiladi; so'ralgan qiymatlarni kiriting: `ANTHROPIC_API_KEY`, `TURSO_*`, `VAPID_*`, `ADMIN_EMAIL`, xohlasangiz `NEURONAI_API_KEY`. Deploy tugagach `https://parlaroom-xxxx.onrender.com` havolasi chiqadi.
4. **Eslatmalar cron'i:** GitHub repo -> Settings -> Secrets and variables -> Actions: `APP_URL` (Render havolasi) va `CRON_KEY` (Render'dagi Environment bo'limidan nusxa). `.github/workflows/reminders.yml` har 15 daqiqada eslatmalarni yuboradi va uxlab qolgan serverni uyg'otadi.
5. **O'z domeni (parlaroom.com):** Render -> Settings -> Custom Domains.

Bepul tarifning cheklovlari: server 15 daqiqa ishlatilmasa uxlaydi, birinchi ochilish ~50 soniya kutadi. Pullik tarifga ($7/oy) o'tilsa, bu yo'qoladi; unda Turso o'rniga Render diskini ham ulash mumkin.

## Ishga tushirish

Kerak bo'ladi: Node.js 22.13 yoki yangiroq versiyasi (baza Node'ning o'z SQLite'ida, alohida o'rnatish shart emas).

```bash
npm install
cp .env.example .env     # ANTHROPIC_API_KEY ni yozing
npm start                # http://localhost:3000
```

`ANTHROPIC_API_KEY` bo'sh bo'lsa, sayt **demo rejimda** ishlaydi: barcha bo'limlar ishlaydi, lekin AI javoblari tayyor namunalardan olinadi. Haqiqiy suhbat uchun kalitni [console.anthropic.com](https://console.anthropic.com) dan olasiz.

Birinchi ro'yxatdan o'tgan foydalanuvchi avtomatik admin bo'ladi. `.env` dagi `ADMIN_EMAIL` ham admin qilinadi.

## Serverga joylash (VPS)

Socket.io va doimiy ishlaydigan Node jarayoni kerak, shuning uchun oddiy PHP hosting to'g'ri kelmaydi. Node.js qo'llab-quvvatlaydigan VPS yoki hosting kerak.

```bash
# serverda
git clone <repo> parlaroom && cd parlaroom
npm install --omit=dev
cp .env.example .env && nano .env      # NODE_ENV=production, kalitlar
npm i -g pm2 && pm2 start "npm start" --name parlaroom && pm2 save
```

Nginx (WebSocket bilan):

```nginx
server {
  server_name parlaroom.com www.parlaroom.com;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

HTTPS uchun `certbot --nginx -d parlaroom.com` buyrug'ini ishlating. Ma'lumotlar bazasi `data/parlaroom.db` faylida saqlanadi, undan muntazam zaxira nusxa oling.

## Tuzilma

```
server/
  index.js       Express, xavfsizlik sarlavhalari, statik fayllar
  api.js         REST API: auth, profil, personajlar, AI sessiyalar, xonalar, statistika, admin
  realtime.js    Socket.io: juftlash, guruhlar, ovoz signalizatsiyasi (WebRTC), jonli subtitrlar, AI savollar
  ai.js          AI promptlari, tuzatishlar, tarjima, hisobot, demo rejim
  catalog.js     Tillar, darajalar, mavzular, fe'llar, tayyor personajlar
  db.js          SQLite sxemasi
  moderation.js  So'kinish filtri, telefon va karta raqamlarini yashirish
public/
  index.html, css/, fonts/, js/app.js (router), js/views/*.js (sahifalar)
  js/voice.js    nutqni tanish, ovozda o'qish, mikrofon darajasi, talaffuz moslik bahosi
  js/rtc.js      xonalar uchun WebRTC ovoz (mesh, 5 kishigacha)
demo/            namunaviy versiya: brauzer ichidagi soxta server va build skripti
  personas/      AI personajlar rasmlari (<id>.jpg)
```

## Keyingi qadamlar

- Personajlar uchun realistik yuz rasmlari (`public/personas/README.md` ga qarang).
- Yanada tabiiy ovoz uchun server tomonda TTS/STT (masalan, neyron ovozlar) va har bir so'z bo'yicha talaffuz bahosi.
- Google va Telegram orqali kirish.
- Pullik obuna (Click, Payme, karta) va mobil ilovalar.
