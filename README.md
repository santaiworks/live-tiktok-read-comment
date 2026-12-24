# Santai Live Engine

Simulasi antrian interaktif untuk TikTok Live (loket cuti, IT support, dll).
Penonton komen untuk ambil nomor, gift/like menaikkan prioritas, NPC menjawab pakai AI (SumoPod) + TTS.

## Jalankan
Butuh Node.js 24.

1. `npm install`
2. Salin `.env.example` jadi `.env`, lalu isi TIKTOK_USERNAME, AI_API_KEY, dan AI_MODEL. Jangan pernah commit `.env`.
3. Tes tanpa live: `npm run sim`  |  Saat live: `npm start`
4. Buka admin: http://localhost:3000/admin.html
5. Tambahkan overlay ke TikTok LIVE Studio / OBS sebagai Browser Source:
   `http://localhost:3000/overlay.html` (1080x1920). Tambah `?transparent` untuk latar transparan.

## Kustomisasi
- `config/rules.json`: aturan gift (nama / rentang diamond), like, follow, share. Reload otomatis, bisa diedit dari admin.
- `scenarios/*.json`: skenario baru = salin file, ganti command, NPC, persona AI, template, warna.
- `config/badwords.txt`: daftar kata yang disaring.

Urutan antrian: VIP > prioritas tertinggi > nomor antrian terkecil.

## Audio
File audio tidak disertakan. Tanpa file itu engine tetap jalan, cuma tanpa efek suara dan musik. Daftar nama file ada di README.md dalam `public/sfx/`, `public/battle/sfx/`, dan `public/runner/audio/`.

## Data penonton
Saat live, engine menyimpan nama dan komentar penonton di `data/` dan `config/learned.json`. Keduanya ada di `.gitignore`; jangan dibagikan.

## Tes
`node --test tests/*.test.mjs`
