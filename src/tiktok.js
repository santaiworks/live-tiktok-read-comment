import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';

const OFFLINE_CHECK_MS = 15_000;

// Pesan error library bisa berbaris-baris; ambil baris pertama saja buat status.
function shortError(err) {
  return String(err?.message || err).split('\n')[0].slice(0, 160);
}

// Adapter: ubah event TikTok ke format sederhana untuk engine. Auto reconnect.
export function connectTikTok({ username, apiKey, engine, onStatus, onLive = () => {} }) {
  let conn = null;
  let retry = 0;
  let stopped = false;
  // Setelah stop(), event telat dari koneksi lama jangan menimpa status.
  const report = (s) => !stopped && onStatus(s);

  // Isi komen: nama kolomnya beda-beda antar versi library/protokol TikTok.
  let loggedShape = false;
  function chatText(e = {}) {
    for (const k of ['comment', 'content', 'text', 'message']) if (typeof e[k] === 'string' && e[k]) return e[k];
    const nested = e.common?.displayText?.defaultPattern || e.data?.comment;
    if (typeof nested === 'string' && nested) return nested;
    if (!loggedShape) {
      loggedShape = true;
      console.warn(`[tiktok] isi komen tidak ketemu, kolom yang ada: ${Object.keys(e).join(', ')}`);
    }
    return null;
  }

  function user(u = {}) {
    return {
      id: String(u.userId || u.uniqueId || u.displayId || 'unknown'),
      name: speakableName(u.nickname) || speakableName(u.uniqueId) || speakableName(u.displayId) || 'Kakak',
      avatar: avatarUrl(u),
    };
  }

  // Foto profil: library v2 kirim avatarThumb/avatarMedium/avatarLarge { urlList: [...] }.
  // Versi lama pakai profilePicture { url / urls }. Ambil https pertama, utamakan ukuran kecil (100x100).
  function avatarUrl(u) {
    const urls = [];
    for (const k of ['avatarThumb', 'avatarMedium', 'avatarLarge', 'profilePicture', 'avatarJpg']) {
      const p = u[k];
      if (!p) continue;
      const list = Array.isArray(p) ? p : p.urlList || p.url || p.urls || p.mUrls || (typeof p === 'string' ? [p] : []);
      for (const x of [].concat(list)) if (typeof x === 'string' && x.startsWith('https://')) urls.push(x);
    }
    if (typeof u.profilePictureUrl === 'string' && u.profilePictureUrl.startsWith('https://')) urls.push(u.profilePictureUrl);
    return urls.find((x) => x.includes('100x100') && !x.includes('.heic')) || urls.find((x) => !x.includes('.heic')) || urls[0] || null;
  }

  // TikTok mengirim ulang komen terakhir tiap kali konek. Di mode "semua komen"
  // itu bikin komen lama masuk antrian lagi, jadi yang dibuat sebelum konek dibuang.
  let connectStartedAt = 0;
  function isReplay(e) {
    let t = Number(e.common?.createTime || e.createTime || 0);
    if (!t) return Date.now() - connectStartedAt < 3000; // tanpa jam: buang 3 detik pertama
    if (t < 1e12) t *= 1000; // detik -> ms
    return t < connectStartedAt - 2000;
  }

  function start() {
    connectStartedAt = Date.now();
    conn = new TikTokLiveConnection(username, {
      apiKey: apiKey || undefined,
      processInitialData: false,
      enableExtendedGiftInfo: true,
    });
    const attempt = conn;

    conn.on(WebcastEvent.CHAT, (e) => {
      if (isReplay(e)) return; // komen lama yang dikirim ulang waktu (re)konek
      const text = chatText(e);
      if (text == null) return;
      engine.onChat({ user: { ...user(e.user), moderator: e.userIdentity?.isModeratorOfAnchor === true || e.user?.userAttr?.isAdmin === true }, text });
    });

    conn.on(WebcastEvent.GIFT, (e) => {
      const gift = e.gift || {};
      const ext = e.extendedGiftInfo || {};
      // Gift combo (type 1) dikirim berulang selama streak; hitung saat streak selesai saja.
      if (gift.type === 1 && e.repeatEnd !== 1 && e.repeatEnd !== true) return;
      engine.onGift({
        user: user(e.user),
        name: gift.name || ext.name || `Gift#${e.giftId}`,
        diamonds: Number(gift.diamondCount ?? ext.diamond_count ?? 1),
        count: Number(e.repeatCount) || 1,
      });
    });

    conn.on(WebcastEvent.LIKE, (e) => engine.onLike({ user: user(e.user), count: Number(e.likeCount) || 1 }));
    conn.on(WebcastEvent.MEMBER, (e) => engine.onJoin({ user: user(e.user) }));
    conn.on(WebcastEvent.FOLLOW, (e) => engine.onSocial('follow', { user: user(e.user) }));
    conn.on(WebcastEvent.SHARE, (e) => engine.onSocial('share', { user: user(e.user) }));

    conn.on(ControlEvent.DISCONNECTED, () => {
      report('terputus');
      schedule();
    });
    conn.on(WebcastEvent.STREAM_END, () => {
      report('live selesai');
      schedule();
    });

    // Cek dulu beneran lagi live atau nggak. Tanpa ini, TikTok tetap ngasih room ID
    // live terakhir dan koneksinya "berhasil" ke room kosong yang udah selesai.
    report('cek status live...');
    conn
      .fetchIsLive()
      .then((live) => {
        if (stopped || conn !== attempt) return;
        if (!live) {
          retry = 0;
          report(`@${username} belum live, nunggu kamu mulai live (cek tiap ${OFFLINE_CHECK_MS / 1000} detik)`);
          setTimeout(() => !stopped && start(), OFFLINE_CHECK_MS);
          return;
        }
        report('menghubungkan...');
        connectStartedAt = Date.now();
        return attempt.connect().then((state) => {
          if (stopped || conn !== attempt) return attempt.disconnect?.();
          retry = 0;
          onLive(true);
          report(`terhubung (room ${state.roomId})`);
          engine.onLiveRoom?.(state.roomId);
        });
      })
      .catch((err) => {
        if (conn !== attempt) return;
        report(`gagal: ${shortError(err)}`);
        schedule();
      });
  }

  function schedule() {
    if (stopped) return;
    onLive(false);
    try {
      conn?.removeAllListeners?.();
      conn?.disconnect?.();
    } catch {
      /* abaikan */
    }
    conn = null;
    retry++;
    const delay = Math.min(60_000, 5_000 * retry);
    report(`coba lagi dalam ${delay / 1000} detik`);
    setTimeout(() => !stopped && start(), delay);
  }

  start();
  return {
    stop() {
      stopped = true;
      onLive(false);
      conn?.removeAllListeners?.();
      conn?.disconnect?.();
    },
  };
}

// Nama buat ditampilkan & dibacakan: tanpa emoji/simbol/hiasan. "itss_nadaa🌷" -> "itss nadaa",
// huruf hias "𝓐𝓷𝓲" -> "Ani". Kalau isinya cuma emoji/simbol -> '' (pakai uniqueId / "Kakak").
export function speakableName(raw) {
  if (!raw) return '';
  const name = String(raw)
    .normalize('NFKC')
    .replace(/[\p{Extended_Pictographic}\p{S}\p{Cf}\p{Co}\p{Cn}\u{FE00}-\u{FE0F}\u{1D00}-\u{1DBF}\u{1F3FB}-\u{1F3FF}]/gu, ' ')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
    .trim();
  return /\p{L}/u.test(name) ? name : '';
}
