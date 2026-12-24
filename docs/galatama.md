# Gala Santai - Pemancingan Santai

Node 24, npm run sim untuk tes, npm start untuk live. Pilih Galatama di /admin.html lalu pasang /overlay.html sebagai browser source vertikal di OBS. MC mengikuti TTS_ENABLED. Gunakan satu server live per database.

Masuk live atau komen biasa melempar kail selama 5–11 detik. Satu kail per orang. !spot 1 hingga !spot 6 memilih kelompok ikan berbeda saat kail kosong, lalu melempar. !kolam tetap diterima. !rekor untuk rekor pribadi, !riwayat atau !history untuk tiga hasil terakhir. Moderator TikTok dapat memakai !mc gas, !mc waktu dan !mc juara.

Satu arena menampilkan sampai 100 orang selama sekitar semenit setelah menangkap. Sistem memilih sorotan tiap 4,5 detik dengan prioritas R ke atas. Hasil ditampilkan berurutan, empat baris sekaligus. Antrean tampilan menyimpan sampai 400 hasil terbaru. Ronde ikan terberat berlangsung 5 menit. Nama ikan fantasi dan berat adalah bagian dari game.

| Umpan | C | B | A | R | SR | SR+ | SR++ |
|---|---:|---:|---:|---:|---:|---:|---:|
| Cacing | 70% | 16% | 9% | 4,5% | 0,4% | 0,08% | 0,02% |
| Rose | 25% | 28% | 22% | 21% | 2,7% | 1% | 0,3% |

Satu Rose menambah satu umpan dan melempar jika belum mancing. Satu stok terpakai saat ada hasil. Ikan virtual tanpa nilai tukar.

Database lokal data/galatama.sqlite untuk live dan data/galatama-sim.sqlite untuk simulasi. Hasil lama tanpa grade dipertahankan. Hentikan server sebelum menyalin database dan berkas -wal dan -shm jika ada. Event masuk diproses per 500 ms, sehingga penghentian mendadak bisa menghilangkan event yang belum dibukukan.

Kartu muncul setelah strike pemain sorotan. Nomor kartu memakai ID tangkapan SQLite. Bobot kartu memakai presisi gram. Bingkai mengikuti grade. Daftar hasil tetap berjalan.

Setiap hasil diundi sendiri di server dari 10.000 slot. Jumlah penonton dan riwayat tidak mengubah peluang. Spot menentukan jenis ikan per tier. Bobot diundi terpisah dalam rentang tier. Rose yang diterima sebelum undian, termasuk pada siklus yang sama, berlaku untuk tarikan itu. Tidak ada jaminan hasil langka.
