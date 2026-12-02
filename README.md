# Taomix — Restoran buyurtma tizimi

Taomix — mijoz, ofitsiant, oshpaz va menejer rollari uchun responsive veb-ilova.

## Rollar

- **Mijoz:** menyu, savatcha va buyurtmani boshqaradi.
- **Ofitsiant:** stol buyurtmalarini kuzatadi.
- **Oshpaz:** buyurtma tayyorlash holatini boshqaradi.
- **Menejer:** savdo va buyurtmalarni kuzatadi.

## A1–A3: Avtorizatsiya va parol xavfsizligi

- Login/parol orqali ro'yxatdan o'tish va kirish.
- Parollar **bcrypt** bilan 12 raundli cost (`bcryptjs`) yordamida hashlanadi.
- Oddiy matnli parol ma'lumotlar bazasida saqlanmaydi.
- HTTP-only, `SameSite=Strict` cookie orqali sessiya boshqariladi.
- Parol uchun kamida 8 belgi, harf va raqam talab qilinadi.
- Login va parol noto'g'ri bo'lsa umumiy xato xabari beriladi.

> Xodim rollari (`ofitsiant`, `oshpaz`, `menejer`) o‘quv/demo uchun server kodini boshqaruvchi administrator tomonidan berilishi kerak. Jamoat ro'yxatdan o'tishi faqat mijoz rolini yaratadi.

## A4: Google orqali kirish

Google OAuth 2.0 **Authorization Code + PKCE** oqimi ishlatiladi:

- Har bir urinish uchun tasodifiy `state` va `nonce` yaratiladi.
- PKCE `S256` usulida code challenge/code verifier bilan tekshiriladi.
- Callbackda `state` cookie/session sessiyasida tekshiriladi va bir martalik ishlatiladi.
- Google `id_token` **jose** kutubxonasi bilan Google JWKS imzolari, audience va issuer bo‘yicha serverda tekshiriladi.
- Token ichidagi `nonce`, tasdiqlangan email va Google `sub` identifikatori tekshiriladi.
- Foydalanuvchi Google orqali birinchi marta kirganda mijoz rolida yaratiladi.

Google Cloud Console sozlamalari:

1. OAuth consent screen yarating.
2. Authorized redirect URI sifatida `http://localhost:5500/api/auth/google/callback` qo‘shing.
3. `.env.example`dan `.env` yarating va Google Client ID/Secret qiymatlarini kiriting.
4. Serverni qayta ishga tushiring.

```powershell
npm install
npm start
```

> Xavfsizlik uchun Client Secret faqat serverda saqlansin. Brauzerga yuborilmashi, Gitga qo‘shilmasligi va productionda HTTPS redirect ishlatilishi kerak.

## Ishga tushirish

Node.js o'rnatilgandan keyin:

```powershell
npm install
npm start
```

Brauzerda `http://localhost:5500` manzilini oching.

Demo ma'lumotlari `localStorage`da saqlanadi. Foydalanuvchilar `data/users.json` faylida saqlanadi; bu fayl Gitga qo'shilmasligi uchun `.gitignore`ga kiritilgan.
