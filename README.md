# Taomix — Restoran buyurtma tizimi

Taomix — mijoz, ofitsiant, oshpaz va menejer rollari uchun responsive veb-ilova.

## Rollar

- **Mijoz:** menyu, savatcha va buyurtmani boshqaradi.
- **Ofitsiant:** stol buyurtmalarini kuzatadi.
- **Oshpaz:** buyurtma tayyorlash holatini boshqaradi.
- **Menejer:** savdo va buyurtmalarni kuzatadi.

## Ruxsatlar matritsasi

| Rol | Menyu: ko‘rish | Savatcha/buyurtma: yaratish | Buyurtmalar: ko‘rish | Holatni o‘zgartirish | Hisobot: ko‘rish | Demo ma’lumotini tiklash | O‘z hisobini himoyalash |
|---|---|---|---|---|---|---|---|
| **Mijoz** (`mijoz`) | Ha | Ha | Yo‘q | Yo‘q | Yo‘q | Yo‘q | Ha |
| **Ofitsiant** (`ofitsiant`) | Yo‘q | Ha | Ha | `ready → served → paid` | Yo‘q | Yo‘q | Ha |
| **Oshpaz** (`oshpaz`) | Yo‘q | Ha | Ha | `new → cooking → ready` | Yo‘q | Yo‘q | Ha |
| **Menejer** (`menejer`) | Yo‘q | Ha | Ha | Ruxsat etilgan navbatdagi holat | Ha | Ha | Ha |

## Foydalanuvchi rollarini boshqarish

- Menejer Boshqaruv panelidagi foydalanuvchilar ro‘yxatidan boshqa hisobning rolini tanlashi va saqlashi mumkin.
- Berilishi mumkin bo‘lgan rollar: `mijoz`, `ofitsiant`, `oshpaz`, `menejer`.
- Rolni `mijoz` qilish foydalanuvchidan xodim huquqlarini olishni anglatadi.
- Menejer o‘z roli yoki boshqa o‘zgaruvchan atributlarini o‘zini boshqarish so‘roviga orqali o‘zgartira olmaydi; server ham `PATCH /api/users/:userId/role` so‘rovida foydalanuvchi IDini joriy sessiyadagi ID bilan solishtiradi.
- Rollarni berish va olish faqat menejerga ochiq; mijoz, ofitsiant yoki oshpaz bu API va UI paneliga kira olmaydi.

## Xavfsizlik jurnali

- Kirish, chiqish, barcha qurilmalardan chiqish, muvaffaqiyatsiz kirish urinishlari, rol o‘zgarishlari va ruxsat rad etilishlari serverda yoziladi.
- Har bir yozuvda UTC vaqt belgisi, foydalanuvchi ID va login, mijo‘z IP manzili, amal turi, natija va qisqa tafsilot saqlanadi.
- Xavfsizlik jurnalida `X-Forwarded-For` yoki mijoz yuborgan boshqa manzilga ishonilmaydi; IP `req.ip`/socket manzilidan olinadi.
- Yozuvlar `data/audit.json` faylida saqlanadi, eng so‘nggi 2000 yozuv saqlanadi va menejer `/api/audit` orqali oxirgi 500 yozuvni ko‘radi.
- Jurnal yozuvlari qo‘shimcha sanitizatsiyadan o‘tadi; parol, token, OAuth code, TOTP va maxfiy kalit qiymatlariga o‘xshash ma’lumotlar `[maxfiy]` bilan almashtiriladi, tafsilot uzunligi 500 belgida cheklanadi.
- Google `GOOGLE_CLIENT_SECRET` faqat `.env` faylida saqlanishi kerak; `.env` Gitignore qilingan, `.env.example`da esa o‘zgartirilishi kerak bo‘lgan namuna qiymat mavjud.

`O‘z hisobini himoyalash` barcha autentifikatsiyadan o‘tgan rollar uchun TOTP sozlash/o‘chirish, joriy qurilmadan chiqish va barcha qurilmalardan chiqishni anglatadi.

## Obyekt darajasidagi ruxsat (IDOR himoyasi)

- Har bir buyurtma serverda yaratuvchi foydalanuvchining `ownerId` qiymati bilan saqlanadi.
- Mijoz `/api/orders` javobidan faqat o‘zining `ownerId` qiymati mos keladigan buyurtmalarni oladi; boshqa mijozlarning yoki demo buyurtmalarining yozuvlari javobga kiritilmaydi.
- Mijozning `/api/orders/:orderId/status` so‘rovi rol tekshiruvidan tashqari tegishli obyekt egaligi bo‘yicha ham rad etiladi.
- Ofitsiant, oshpaz va menejerning buyurtma ko‘rish huquqi rol ruxsatiga mos; holatni o‘zgartirishda navbat va rol serverda alohida tekshiriladi.
- `ownerId`, buyurtma `status`i va narxi mijoz so‘rovlaridan qabul qilinmaydi; ular serverda yangilanishi mumkin bo‘lgan ruxsatlar bilan hisoblanadi.

Har bir `/api` so‘rovi aniq ruxsatlar ro‘yxatiga mos kelishi kerak. Himoyalangan endpointlarda server avval sessiyani, keyin rolni tekshiradi; buyurtma holatining o‘tishi server handlerida ham tekshiriladi. Ro‘yxatga kiritilmagan API yo‘li yoki HTTP usuli default bo‘yicha rad etiladi. Menyu frontenddagi ommaviy demo ma’lumot bo‘lib, undagi UI ko‘rinishi server xavfsizlik chegarasi hisoblanmaydi. Savatcha brauzerda, buyurtmalar esa lokal `data/orders.json` faylida saqlanadi.

## A1–A3: Avtorizatsiya va parol xavfsizligi

- Login/parol orqali ro'yxatdan o'tish va kirish.
- Parollar **bcrypt** bilan 12 raundli cost (`bcryptjs`) yordamida hashlanadi.
- Oddiy matnli parol ma'lumotlar bazasida saqlanmaydi.
- Ro'yxatdan o'tish va parolni tiklash bcrypt cost `12` dan foydalanadi; SHA-256 faqat parolni tiklash tokeni uchun ishlatiladi, parol uchun emas.
- Sessiya cookie `HttpOnly`, `Secure` va `SameSite=Strict` atributlariga ega.
- Ilova sessiyalari JWT emas: ular serverda saqlanadigan tasodifiy sessiya ID cookie’laridir; shu sababli ilova access/refresh JWT ishlatmaydi.
- Muvaffaqiyatli autentifikatsiyada yangi sessiya ID beriladi va avvalgi ID bekor qilinadi.
- Sessiya 30 daqiqa harakatsizlikdan keyin yoki kirishdan 8 soat o‘tib (faollikdan qat'i nazar) tugaydi.
- Hisob sozlamalaridan joriy qurilmadan yoki barcha qurilmalardan chiqish mumkin; barcha qurilmalardan chiqish serverdagi foydalanuvchining barcha sessiyalarini bekor qiladi.
- Yangi parol uchun kamida 10 belgi, harf va raqam talab qilinadi; keng tarqalgan parollar ro'yxatdagilari rad etiladi. Avvaldan mavjud hisoblar eski paroli bilan tizimga kira oladi.
- Login va parol noto'g'ri bo'lsa umumiy xato xabari beriladi.

> Xodim rollari (`ofitsiant`, `oshpaz`, `menejer`) o‘quv/demo uchun server kodini boshqaruvchi administrator tomonidan berilishi kerak. Jamoat ro'yxatdan o'tishi faqat mijoz rolini yaratadi.

## A4: Google orqali kirish

Google OAuth 2.0 **Authorization Code + PKCE** oqimi ishlatiladi:

- Google authorization so'rovi `openid email profile` scope'larini so'raydi.
- Har bir urinish uchun tasodifiy `state` va `nonce` yaratiladi.
- PKCE `S256` usulida code challenge/code verifier bilan tekshiriladi.
- `state`, `nonce` va code verifier server xotirasidagi vaqtinchalik tranzaksiyada saqlanadi; `HttpOnly`, `Secure`, `SameSite=Lax` cookie bilan callbackdagi `state` solishtirilib, bir martalik tekshiriladi.
- Google `id_token` serverda **jose** va Google JWKS yordamida faqat `RS256` algoritmiga ruxsat bergan holda imzo, `iss`, `aud` va amal qilish muddati (`exp`) bo‘yicha tekshiriladi; `exp` claim mavjud bo‘lishi ham talab qilinadi.
- Token ichidagi `nonce`, `email_verified` va Google `sub` identifikatori ham tekshiriladi.
- Bir xil emaildagi parol hisobiga Google hisobini bog'lash uchun Google emaili tasdiqlangan bo'lishi va mavjud hisob paroli qayta kiritilishi shart.
- Foydalanuvchi Google orqali birinchi marta kirganda mijoz rolida yaratiladi.

Google Cloud Console sozlamalari:

1. OAuth consent screen yarating.
2. Authorized redirect URI sifatida `http://localhost:5500/api/auth/google/callback` qo‘shing.
3. `.env.example`dan `.env` yarating va Google Client ID/Secret qiymatlarini kiriting.
4. Serverni qayta ishga tushiring.

Tekshirishdan oldin loyiha ildizida `.env` mavjud bo‘lishi va hech bo‘lmaganda quyidagi qiymatlar to‘ldirilgan bo‘lishi shart:

```dotenv
GOOGLE_CLIENT_ID=Google-Console-dagi-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=Google-Console-dagi-client-secret
GOOGLE_REDIRECT_URI=http://localhost:5500/api/auth/google/callback
```

PowerShell’da `.env.example` faylidan nusxa:

```powershell
Copy-Item .env.example .env
```

```powershell
npm install
npm start
```

> Xavfsizlik uchun Client Secret faqat serverda saqlansin. Brauzerga yuborilmashi, Gitga qo‘shilmasligi va productionda HTTPS redirect ishlatilishi kerak.

## A5: Brute-force, TOTP 2FA va parol tiklash

- Login va TOTP kod urinishlari server aniqlagan IP + login bo‘yicha sanaladi; mijoz yuborgan `X-Forwarded-For` manziliga ishonilmaydi.
- 5 ta xato urinishdan keyin hisob/login 15 daqiqaga vaqtinchalik bloklanadi.
- TOTP 2FA Google Authenticator yoki mos ilova orqali QR kod bilan yoqiladi; yoqilganda 10 ta bir martalik zaxira kod ko‘rsatiladi.
- Loginning ikkinchi bosqichida TOTP yoki zaxira kodi ishlatiladi; zaxira kodlar faqat xesh holida saqlanadi va bir marta ishlatiladi.
- TOTP tekshiruvi 5 daqiqalik pending sessiyada bajariladi.
- Parol tiklash havolasi tasodifiy 32 baytli token bo‘lib, faqat SHA-256 xesh holida saqlanadi.
- Tiklash havolasi 15 daqiqa amal qiladi va muvaffaqiyatli ishlatilgach qayta ishlamaydi.
- Parolni tiklash so'rovi email mavjudligidan qat'i nazar bir xil javob qaytaradi; email jo'natish javob vaqtini kutdirmaydi.
- Parol yangilangach barcha sessiyalar bekor qilinadi va 2FA qayta sozlash talab qilinadi.
- Hisobni topish/yo‘qligi sizdirilmasligi uchun tiklash javobi umumiydir.

SMTP sozlamalari `.env`da belgilanadi:

```dotenv
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=account@example.com
SMTP_PASS=app-password
SMTP_FROM=Taomix <noreply@example.com>
```

## Ishga tushirish

Node.js o'rnatilgandan keyin:

```powershell
npm install
node server.js
```

Brauzerda `http://localhost:5500` manzilini oching. Ilova va autentifikatsiya API bir serverda ishlaydi; `index.html`ni bevosita ochmang va Live Server ishlatmang. PowerShell’da `npm start` buyrug‘i execution policy sabab bloklansa, `node server.js` backendni to‘g‘ridan-to‘g‘ri ishga tushiradi.

Demo ma'lumotlari `localStorage`da saqlanadi. Foydalanuvchilar `data/users.json` faylida saqlanadi; bu fayl Gitga qo'shilmasligi uchun `.gitignore`ga kiritilgan.
