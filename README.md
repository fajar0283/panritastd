# Panrita Studio — Cloudflare Worker + D1

## Isi project
- `public/index.html`: antarmuka Board Tracking.
- `worker.js`: API, login password, dan akses D1.
- `wrangler.jsonc`: konfigurasi Worker, static assets, dan binding D1.
- `migrations/0001_init.sql`: tabel penyimpanan state aplikasi.

## Langkah deployment
1. Buat database D1 bernama `panritastd` di Cloudflare.
2. Buka database D1 dan salin Database ID.
3. Ganti nilai `database_id` di `wrangler.jsonc` dengan Database ID tersebut.
4. Jalankan migrasi:
   `npx wrangler d1 execute panritastd --remote --file=migrations/0001_init.sql`
5. Atur Cloudflare Worker Build/Deploy command menjadi:
   `npm install && npx wrangler deploy`
6. Tambahkan Worker secrets:
   - `APP_PASSWORD`: password pribadi untuk masuk ke Panrita Studio.
   - `SESSION_SECRET`: string acak panjang (minimal 32 karakter).
   Bisa melalui Cloudflare Dashboard > Worker > Settings > Variables and Secrets > Add secret.
   Atau CLI:
   `npx wrangler secret put APP_PASSWORD`
   `npx wrangler secret put SESSION_SECRET`
7. Deploy ulang Worker.
8. Buka URL Worker dan login menggunakan APP_PASSWORD.

## Catatan keamanan
- Jangan masukkan password atau SESSION_SECRET ke GitHub.
- Gunakan URL HTTPS Cloudflare.
- Session login berlaku 7 hari dan cookie HttpOnly, Secure, SameSite=Strict.
- Fitur ini adalah perlindungan password aplikasi pribadi. Gunakan password yang unik dan kuat.
- Data lama di localStorage pada browser akan ditawarkan untuk dipindahkan saat database masih kosong. Pastikan browser yang berisi data lama digunakan pertama kali untuk migrasi.
