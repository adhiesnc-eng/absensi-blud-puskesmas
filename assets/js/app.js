/**
 * Logika Utama Halaman Absensi Pegawai BLUD (index.html)
 * Mencakup: PWA install prompt, sesi login/ganti akun, GPS Haversine + deteksi Fake GPS,
 * kompresi foto selfie <canvas>, aturan harian masuk/pulang & izin/sakit/DL, serta offline-first.
 */
(() => {
  const SESSION_KEY = "blud_active_pegawai_session";
  const DISMISS_PWA_KEY = "blud_dismiss_pwa_banner";

  let deferredInstallPrompt = null;
  let masterPegawai = [];
  let settings = window.APP_CONFIG.defaults;
  let todayRecords = [];
  let activeSession = null;
  let currentMode = "REGULER"; // REGULER | IZIN | SAKIT | DL

  // State GPS & Fake GPS Heuristik
  let gpsWatchId = null;
  let lastGpsReading = null;
  let prevGpsReading = null;
  let gpsHistory = [];
  let gpsFlag = { flag: "Normal", alasan: "" };

  // State Foto Selfie Terkompresi
  let compressedSelfieBase64 = "";

  // DOM Elements
  const el = {
    pwaBanner: document.getElementById("pwa-install-banner"),
    pwaDesc: document.getElementById("pwa-install-desc"),
    btnInstallPwa: document.getElementById("btn-install-pwa"),
    btnDismissPwa: document.getElementById("btn-dismiss-pwa"),
    connDot: document.getElementById("conn-dot"),
    connLabel: document.getElementById("conn-label"),
    liveClock: document.getElementById("live-clock"),
    queueBadge: document.getElementById("queue-badge"),
    btnSyncNow: document.getElementById("btn-sync-now"),

    loginPanel: document.getElementById("login-panel"),
    searchPegawai: document.getElementById("search-pegawai"),
    selectPegawai: document.getElementById("select-pegawai"),
    loginPin: document.getElementById("login-pin"),
    btnToggleLoginPin: document.getElementById("btn-toggle-login-pin"),
    loginError: document.getElementById("login-error"),
    btnLoginPegawai: document.getElementById("btn-login-pegawai"),

    absenPanel: document.getElementById("absen-panel"),
    activeNama: document.getElementById("active-nama"),
    activeJabatan: document.getElementById("active-jabatan"),
    activeDeviceNote: document.getElementById("active-device-note"),
    btnGantiAkun: document.getElementById("btn-ganti-akun"),

    statusMasukJam: document.getElementById("status-masuk-jam"),
    statusMasukKet: document.getElementById("status-masuk-ket"),
    statusPulangJam: document.getElementById("status-pulang-jam"),
    statusPulangKet: document.getElementById("status-pulang-ket"),
    statusKhususInfo: document.getElementById("status-khusus-info"),

    modeBtns: document.querySelectorAll(".mode-btn"),
    keteranganWrap: document.getElementById("keterangan-wrap"),
    keteranganReqStar: document.getElementById("keterangan-req-star"),
    inputKeterangan: document.getElementById("input-keterangan"),

    btnRefreshGps: document.getElementById("btn-refresh-gps"),
    gpsStatusText: document.getElementById("gps-status-text"),
    gpsDetailText: document.getElementById("gps-detail-text"),
    gpsFlagAlert: document.getElementById("gps-flag-alert"),

    inputSelfie: document.getElementById("input-selfie"),
    selfieSizeInfo: document.getElementById("selfie-size-info"),
    selfiePreviewWrap: document.getElementById("selfie-preview-wrap"),
    selfiePreview: document.getElementById("selfie-preview"),

    absenFeedback: document.getElementById("absen-feedback"),
    btnSubmitAbsen: document.getElementById("btn-submit-absen")
  };

  // --- SERVICE WORKER & PWA INSTALL PROMPT ---
  function initPwa() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch((err) => {
        console.warn("SW gagal didaftarkan:", err.message);
      });
    }

    const dismissed = localStorage.getItem(DISMISS_PWA_KEY) === "1";
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isInAppBrowser = /fban|fbav|instagram|whatsapp|line|wv/i.test(navigator.userAgent);

    if (!isStandalone && !dismissed) {
      if (isInAppBrowser) {
        el.pwaDesc.textContent = "1. Ketuk menu titik tiga / buka di browser utama (Chrome/Safari). 2. Pilih \"Tambahkan ke Layar Utama\".";
        el.pwaBanner.classList.remove("hidden");
      } else if (isIos) {
        el.pwaDesc.textContent = "1. Ketuk tombol Share (kotak panah ke atas) di Safari. 2. Pilih \"Add to Home Screen\".";
        el.pwaBanner.classList.remove("hidden");
      }
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (!isStandalone && !dismissed) {
        el.pwaDesc.textContent = "Pasang aplikasi ke layar utama agar mudah dibuka saat jam masuk & pulang.";
        el.btnInstallPwa.classList.remove("hidden");
        el.pwaBanner.classList.remove("hidden");
      }
    });

    el.btnInstallPwa.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      el.pwaBanner.classList.add("hidden");
    });

    el.btnDismissPwa.addEventListener("click", () => {
      localStorage.setItem(DISMISS_PWA_KEY, "1");
      el.pwaBanner.classList.add("hidden");
    });
  }

  // --- KONEKSI & JAM ---
  function updateConnectionUI() {
    const online = navigator.onLine;
    el.connDot.className = `inline-block w-2.5 h-2.5 rounded-full ${online ? "bg-emerald-500" : "bg-rose-500"}`;
    el.connLabel.textContent = online ? "Online" : "Offline (Mode Lokal)";
    el.btnSyncNow.disabled = !online;
  }

  function updateQueueBadge() {
    const count = window.OfflineQueue ? window.OfflineQueue.getPendingCount() : 0;
    el.queueBadge.textContent = `Antrean: ${count}`;
    if (count > 0) {
      el.queueBadge.className = "px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold";
    } else {
      el.queueBadge.className = "px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold";
    }
  }

  function startClock() {
    const tick = () => {
      const now = new Date();
      el.liveClock.textContent = now.toLocaleTimeString("id-ID", { hour12: false }) + " WITA";
    };
    tick();
    setInterval(tick, 1000);
  }

  // --- GPS HAVERSINE & DETEKSI INDIKASI FAKE GPS ---
  function calcDistanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  function evaluateFakeGpsHeuristics(reading, prevReading, historyList) {
    const reasons = [];
    const acc = reading.accuracy;

    // 1. Akurasi tidak wajar (0 atau persis konstan berulang kali)
    if (acc === 0 || acc === null || acc === undefined) {
      reasons.push("Akurasi GPS bernilai 0/tidak wajar");
    }
    const recentAcc = historyList.slice(-3).map((h) => h.accuracy);
    if (recentAcc.length >= 3 && recentAcc.every((v) => v === recentAcc[0])) {
      reasons.push("Akurasi GPS statis identik berulang");
    }

    // 2. Teleport check (loncatan jarak besar dalam waktu singkat)
    if (prevReading) {
      const dist = calcDistanceMeters(prevReading.lat, prevReading.lng, reading.lat, reading.lng);
      const dtSec = Math.max(0.5, (reading.timestamp - prevReading.timestamp) / 1000);
      const speedMps = dist / dtSec;
      if (dist > 300 && speedMps > 25) {
        reasons.push(`Loncatan lokasi ${dist}m dalam ${dtSec.toFixed(1)}s`);
      }
    }

    // 3. Koordinat persis identik hingga 7 desimal pada beberapa pembacaan berturut-turut
    const recentCoords = historyList.slice(-3).map((h) => `${h.lat.toFixed(7)},${h.lng.toFixed(7)}`);
    if (recentCoords.length >= 3 && recentCoords.every((c) => c === recentCoords[0])) {
      reasons.push("Koordinat terlalu statis tanpa variasi mikro");
    }

    if (reasons.length > 0) {
      return { flag: "Mencurigakan", alasan: reasons.join("; ") };
    }
    return { flag: "Normal", alasan: "" };
  }

  function renderGpsStatus() {
    const targetLat = Number(settings.gps?.lat ?? 0);
    const targetLng = Number(settings.gps?.lng ?? 0);
    const radius = Number(settings.gps?.radiusMeter ?? 100);

    if (!lastGpsReading) {
      el.gpsStatusText.textContent = "Sedang mengambil posisi GPS di latar belakang...";
      el.gpsDetailText.textContent = `Target radius: ${radius} m`;
      el.gpsFlagAlert.classList.add("hidden");
      return;
    }

    const jarak = calcDistanceMeters(lastGpsReading.lat, lastGpsReading.lng, targetLat, targetLng);
    const inRadius = jarak <= radius;

    if (currentMode !== "REGULER") {
      el.gpsStatusText.textContent = `Jarak terukur: ${jarak} m (Mode ${currentMode}: bebas radius)`;
    } else if (inRadius) {
      el.gpsStatusText.innerHTML = `<span class="text-emerald-700 font-bold">Dalam Radius Puskesmas (${jarak} m / maks ${radius} m)</span>`;
    } else {
      el.gpsStatusText.innerHTML = `<span class="text-rose-700 font-bold">Di Luar Radius Puskesmas (${jarak} m / maks ${radius} m)</span>`;
    }

    el.gpsDetailText.textContent = `Lat: ${lastGpsReading.lat.toFixed(6)}, Lng: ${lastGpsReading.lng.toFixed(6)} | Akurasi ±${Math.round(lastGpsReading.accuracy || 0)}m`;

    if (gpsFlag.flag !== "Normal") {
      el.gpsFlagAlert.textContent = `Indikasi GPS Mencurigakan: ${gpsFlag.alasan} (akan diverifikasi via foto selfie)`;
      el.gpsFlagAlert.classList.remove("hidden");
    } else {
      el.gpsFlagAlert.classList.add("hidden");
    }

    updateSubmitButtonState();
  }

  function handleNewPosition(pos) {
    const reading = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      timestamp: pos.timestamp || Date.now()
    };

    prevGpsReading = lastGpsReading;
    lastGpsReading = reading;
    gpsHistory.push(reading);
    if (gpsHistory.length > 10) gpsHistory.shift();

    gpsFlag = evaluateFakeGpsHeuristics(reading, prevGpsReading, gpsHistory);
    renderGpsStatus();
  }

  function startGpsTracking() {
    if (!navigator.geolocation) {
      el.gpsStatusText.textContent = "Browser tidak mendukung fitur GPS/Geolocation.";
      return;
    }

    if (gpsWatchId !== null) {
      navigator.geolocation.clearWatch(gpsWatchId);
    }

    // Ambil posisi awal secara paralel
    navigator.geolocation.getCurrentPosition(
      handleNewPosition,
      (err) => {
        if (!lastGpsReading) {
          el.gpsStatusText.textContent = `GPS belum terbaca (${err.message}). Pastikan izin lokasi aktif.`;
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
    );

    // Pantau pembaruan posisi untuk deteksi anomali & presisi
    gpsWatchId = navigator.geolocation.watchPosition(
      handleNewPosition,
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  }

  // --- KOMPRESI FOTO SELFIE DI <canvas> ---
  function handleSelfieFile(file) {
    if (!file) {
      compressedSelfieBase64 = "";
      el.selfiePreviewWrap.classList.add("hidden");
      el.selfieSizeInfo.textContent = "";
      updateSubmitButtonState();
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxW = window.APP_CONFIG.selfie?.maxWidth || 480;
        const quality = window.APP_CONFIG.selfie?.quality || 0.65;

        let width = img.width;
        let height = img.height;
        if (width > maxW) {
          height = Math.round((height * maxW) / width);
          width = maxW;
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        compressedSelfieBase64 = dataUrl;

        const approxKb = Math.round((dataUrl.length * 3) / 4 / 1024);
        el.selfieSizeInfo.textContent = `Terkompres ~${approxKb} KB (${width}x${height}px)`;
        el.selfiePreview.src = dataUrl;
        el.selfiePreviewWrap.classList.remove("hidden");
        updateSubmitButtonState();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  // --- SESI LOGIN & GANTI AKUN PEGAWAI ---
  function getSavedSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function setSavedSession(sessionObj) {
    try {
      if (sessionObj) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (_) {}
  }

  function populatePegawaiSelect(filterText = "") {
    const q = filterText.trim().toLowerCase();
    const activeList = masterPegawai.filter((p) => p.status_aktif !== false);
    const filtered = q
      ? activeList.filter((p) => (p.nama || "").toLowerCase().includes(q) || (p.jabatan || "").toLowerCase().includes(q))
      : activeList;

    el.selectPegawai.innerHTML = `<option value="">-- Pilih Nama Pegawai (${filtered.length}) --</option>`;
    for (const p of filtered) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.nama}${p.jabatan ? " — " + p.jabatan : ""}`;
      el.selectPegawai.appendChild(opt);
    }
  }

  async function handleLoginPegawai() {
    el.loginError.classList.add("hidden");
    const pegId = el.selectPegawai.value;
    const rawPin = el.loginPin.value.trim();

    if (!pegId) {
      el.loginError.textContent = "Silakan pilih nama pegawai terlebih dahulu.";
      el.loginError.classList.remove("hidden");
      return;
    }

    const pegawai = masterPegawai.find((p) => p.id === pegId && p.status_aktif !== false);
    if (!pegawai) {
      el.loginError.textContent = "Data pegawai tidak ditemukan atau sedang nonaktif.";
      el.loginError.classList.remove("hidden");
      return;
    }

    if (pegawai.pin_hash) {
      if (!rawPin) {
        el.loginError.textContent = "Pegawai ini memiliki PIN. Masukkan PIN terlebih dahulu.";
        el.loginError.classList.remove("hidden");
        return;
      }
      const inputHash = await window.APP_CONFIG.hashPin(rawPin);
      if (inputHash !== pegawai.pin_hash) {
        el.loginError.textContent = "PIN pegawai salah.";
        el.loginError.classList.remove("hidden");
        return;
      }
    }

    const deviceId = window.APP_CONFIG.getDeviceId();
    activeSession = {
      id: pegawai.id,
      nama: pegawai.nama,
      jabatan: pegawai.jabatan || "",
      loggedInAt: new Date().toISOString(),
      loginDeviceId: deviceId
    };
    setSavedSession(activeSession);
    el.loginPin.value = "";
    renderActivePanel();
  }

  function handleGantiAkun() {
    activeSession = null;
    setSavedSession(null);
    compressedSelfieBase64 = "";
    el.inputSelfie.value = "";
    el.selfiePreviewWrap.classList.add("hidden");
    el.selfieSizeInfo.textContent = "";
    el.absenFeedback.classList.add("hidden");
    el.absenPanel.classList.add("hidden");
    el.loginPanel.classList.remove("hidden");
  }

  // --- LOGIKA HARIAN MASUK / PULANG & IZIN/SAKIT/DL ---
  function parseHmToMinutes(hm) {
    const [h, m] = String(hm || "00:00").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function computeAttendanceStatus(jenis, nowDate) {
    const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
    const isFriday = nowDate.getDay() === 5;

    if (jenis === "MASUK") {
      const targetMin = parseHmToMinutes(settings.jamMasuk || "07:30");
      const tol = Number(settings.toleransiTerlambatMenit ?? 15);
      const diff = nowMin - targetMin;
      if (diff > tol) {
        return { status: "Terlambat", selisihMenit: diff };
      }
      return { status: "Tepat Waktu", selisihMenit: Math.max(0, diff) };
    }

    if (jenis === "PULANG") {
      const jamPulangStr = isFriday
        ? (settings.jamPulangJumat || settings.jamPulang || "11:30")
        : (settings.jamPulang || "14:00");
      const targetPulangMin = parseHmToMinutes(jamPulangStr);
      if (nowMin < targetPulangMin) {
        return { status: "Pulang Cepat", selisihMenit: targetPulangMin - nowMin };
      }
      return { status: "Tepat Waktu", selisihMenit: 0 };
    }

    return { status: jenis, selisihMenit: 0 };
  }

  function getPegawaiTodayState(pegawaiId) {
    // Gabungkan data hari ini dari Firebase/cache dan antrean offline yang belum tersinkron
    const queuedToday = (window.OfflineQueue?.getQueue() || []).filter(
      (q) => q.id_pegawai === pegawaiId && q.tanggal === window.APP_CONFIG.getTodayKey()
    );

    const combined = [...todayRecords];
    for (const q of queuedToday) {
      const idx = combined.findIndex((r) => r.id_transaksi === q.id_transaksi);
      if (idx >= 0) combined[idx] = q;
      else combined.push(q);
    }

    const mine = combined.filter((r) => r.id_pegawai === pegawaiId);
    const masuk = mine.find((r) => r.jenis === "MASUK") || null;
    const pulang = mine.find((r) => r.jenis === "PULANG") || null;
    const khusus = mine.find((r) => ["IZIN", "SAKIT", "DL"].includes(r.jenis)) || null;

    return { masuk, pulang, khusus };
  }

  function renderTodaySummary() {
    if (!activeSession) return;
    const { masuk, pulang, khusus } = getPegawaiTodayState(activeSession.id);

    if (masuk) {
      el.statusMasukJam.textContent = masuk.jam || "-";
      el.statusMasukKet.textContent = `${masuk.status}${masuk.selisih_menit ? ` (${masuk.selisih_menit}m)` : ""}`;
    } else {
      el.statusMasukJam.textContent = "Belum";
      el.statusMasukKet.textContent = `Target: ${settings.jamMasuk || "07:30"}`;
    }

    if (pulang) {
      el.statusPulangJam.textContent = pulang.jam || "-";
      el.statusPulangKet.textContent = `${pulang.status}${pulang.selisih_menit ? ` (${pulang.selisih_menit}m)` : ""}`;
    } else {
      el.statusPulangJam.textContent = "Belum";
      const isFri = new Date().getDay() === 5;
      const targetP = isFri ? (settings.jamPulangJumat || settings.jamPulang) : settings.jamPulang;
      el.statusPulangKet.textContent = `Target: ${targetP || "14:00"}`;
    }

    if (khusus) {
      el.statusKhususInfo.textContent = `Tercatat ${khusus.jenis} hari ini: ${khusus.keterangan || "-"}`;
      el.statusKhususInfo.classList.remove("hidden");
    } else {
      el.statusKhususInfo.classList.add("hidden");
    }

    updateSubmitButtonState();
  }

  function getNextActionInfo() {
    if (!activeSession) return { allowed: false, jenis: null, label: "Belum login" };
    const { masuk, pulang, khusus } = getPegawaiTodayState(activeSession.id);

    if (khusus) {
      return { allowed: false, jenis: null, label: `Sudah Tercatat ${khusus.jenis} Hari Ini` };
    }

    if (currentMode === "REGULER") {
      if (!masuk) {
        return { allowed: true, jenis: "MASUK", label: "Simpan Absen Masuk" };
      }
      if (!pulang) {
        // Cek jeda minimal 15 menit setelah absen masuk
        const jedaMenit = Number(settings.jedaMinimalPulangMenit ?? 15);
        const masukTime = masuk.recorded_at ? new Date(masuk.recorded_at).getTime() : 0;
        const elapsedMin = masukTime ? (Date.now() - masukTime) / 60000 : jedaMenit + 1;
        if (elapsedMin < jedaMenit) {
          const sisa = Math.ceil(jedaMenit - elapsedMin);
          return {
            allowed: false,
            jenis: "PULANG",
            label: `Absen Pulang Aktif dlm ${sisa} Menit`
          };
        }
        return { allowed: true, jenis: "PULANG", label: "Simpan Absen Pulang" };
      }
      return { allowed: false, jenis: null, label: "Absen Masuk & Pulang Hari Ini Selesai" };
    }

    // Mode IZIN / SAKIT / DL
    if (masuk || pulang) {
      return { allowed: false, jenis: null, label: "Sudah Ada Absen Masuk/Pulang Hari Ini" };
    }
    return { allowed: true, jenis: currentMode, label: `Simpan Status ${currentMode}` };
  }

  function updateSubmitButtonState() {
    if (!activeSession) return;
    const action = getNextActionInfo();
    el.btnSubmitAbsen.textContent = action.label;

    if (!action.allowed) {
      el.btnSubmitAbsen.disabled = true;
      return;
    }

    if (!compressedSelfieBase64) {
      el.btnSubmitAbsen.disabled = true;
      return;
    }

    if (currentMode === "REGULER") {
      const radius = Number(settings.gps?.radiusMeter ?? 100);
      const targetLat = Number(settings.gps?.lat ?? 0);
      const targetLng = Number(settings.gps?.lng ?? 0);
      if (!lastGpsReading) {
        el.btnSubmitAbsen.disabled = true;
        return;
      }
      const jarak = calcDistanceMeters(lastGpsReading.lat, lastGpsReading.lng, targetLat, targetLng);
      el.btnSubmitAbsen.disabled = jarak > radius;
    } else {
      const ket = el.inputKeterangan.value.trim();
      el.btnSubmitAbsen.disabled = ket.length === 0;
    }
  }

  function setMode(mode) {
    currentMode = mode;
    el.modeBtns.forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.className = active
        ? "mode-btn py-2 px-2.5 rounded-xl border border-teal-600 bg-teal-600 text-white text-xs font-semibold"
        : "mode-btn py-2 px-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold";
    });

    if (mode === "REGULER") {
      el.keteranganWrap.classList.add("hidden");
    } else {
      el.keteranganWrap.classList.remove("hidden");
    }

    renderGpsStatus();
    updateSubmitButtonState();
  }

  // --- SIMPAN ABSENSI ---
  async function handleSubmitAbsen() {
    if (!activeSession) return;
    const action = getNextActionInfo();
    if (!action.allowed || !action.jenis) return;

    const now = new Date();
    const tanggal = window.APP_CONFIG.getTodayKey(now);
    const jam = window.APP_CONFIG.getTimeString(now);
    const deviceId = window.APP_CONFIG.getDeviceId();
    const isDifferentDevice = activeSession.loginDeviceId && activeSession.loginDeviceId !== deviceId;

    const targetLat = Number(settings.gps?.lat ?? 0);
    const targetLng = Number(settings.gps?.lng ?? 0);
    const jarakMeter = lastGpsReading
      ? calcDistanceMeters(lastGpsReading.lat, lastGpsReading.lng, targetLat, targetLng)
      : null;

    const calc = computeAttendanceStatus(action.jenis, now);
    const idTransaksi = `${tanggal}_${activeSession.id}_${action.jenis}`;

    const record = {
      id_transaksi: idTransaksi,
      tanggal,
      jam,
      id_pegawai: activeSession.id,
      nama: activeSession.nama,
      jabatan: activeSession.jabatan || "",
      jenis: action.jenis,
      status: calc.status,
      selisih_menit: calc.selisihMenit,
      keterangan: currentMode === "REGULER" ? "" : el.inputKeterangan.value.trim(),
      lat: lastGpsReading ? lastGpsReading.lat : "",
      lng: lastGpsReading ? lastGpsReading.lng : "",
      jarak_meter: jarakMeter,
      gps_flag: gpsFlag.flag,
      gps_alasan: gpsFlag.alasan,
      device_id: deviceId,
      perangkat_berbeda: Boolean(isDifferentDevice),
      user_agent: navigator.userAgent,
      recorded_at: now.toISOString(),
      selfie_base64: compressedSelfieBase64
    };

    el.btnSubmitAbsen.disabled = true;
    el.absenFeedback.className = "p-3 rounded-xl text-xs font-medium bg-slate-100 text-slate-700";
    el.absenFeedback.textContent = "Menyimpan data absensi...";
    el.absenFeedback.classList.remove("hidden");

    // Selalu simpan ke cache lokal harian agar UI langsung update
    const cachedDay = window.FirebaseDB.getCachedAbsenByDate(tanggal);
    const existingIdx = cachedDay.findIndex((r) => r.id_transaksi === idTransaksi);
    if (existingIdx >= 0) cachedDay[existingIdx] = record;
    else cachedDay.push(record);
    try {
      localStorage.setItem("blud_cache_absen_" + tanggal, JSON.stringify(cachedDay));
    } catch (_) {}
    todayRecords = cachedDay;

    // Jika offline, langsung masukkan ke antrean offline
    if (!navigator.onLine) {
      window.OfflineQueue.enqueueRecord(record, "Perangkat offline saat absen");
      renderTodaySummary();
      el.absenFeedback.className = "p-3 rounded-xl text-xs font-semibold bg-amber-100 text-amber-900";
      el.absenFeedback.textContent = `Absen ${action.jenis} (${jam}) tersimpan di antrean offline dan akan otomatis disinkronkan saat online.`;
      resetSelfieInput();
      return;
    }

    try {
      const res = await window.OfflineQueue.processSingleRecord(record);
      if (res.success) {
        renderTodaySummary();
        el.absenFeedback.className = "p-3 rounded-xl text-xs font-semibold bg-emerald-100 text-emerald-900";
        el.absenFeedback.textContent = `Berhasil menyimpan ${action.jenis} (${calc.status}) pukul ${jam}.`;
        resetSelfieInput();
      } else {
        window.OfflineQueue.enqueueRecord(record, "Gagal kirim langsung, masuk antrean");
        renderTodaySummary();
        el.absenFeedback.className = "p-3 rounded-xl text-xs font-semibold bg-amber-100 text-amber-900";
        el.absenFeedback.textContent = "Koneksi server kurang stabil; data masuk antrean lokal dan siap disinkronkan.";
        resetSelfieInput();
      }
    } catch (err) {
      window.OfflineQueue.enqueueRecord(record, err.message || "Error saat kirim");
      renderTodaySummary();
      el.absenFeedback.className = "p-3 rounded-xl text-xs font-semibold bg-amber-100 text-amber-900";
      el.absenFeedback.textContent = "Data tersimpan di antrean offline karena gangguan jaringan.";
      resetSelfieInput();
    } finally {
      updateQueueBadge();
    }
  }

  function resetSelfieInput() {
    compressedSelfieBase64 = "";
    el.inputSelfie.value = "";
    el.selfiePreviewWrap.classList.add("hidden");
    el.selfieSizeInfo.textContent = "";
    el.inputKeterangan.value = "";
  }

  function renderActivePanel() {
    if (!activeSession) {
      el.loginPanel.classList.remove("hidden");
      el.absenPanel.classList.add("hidden");
      return;
    }

    el.loginPanel.classList.add("hidden");
    el.absenPanel.classList.remove("hidden");

    el.activeNama.textContent = activeSession.nama;
    el.activeJabatan.textContent = activeSession.jabatan || "Pegawai BLUD UPTD Puskesmas Sampanahan";

    const currentDev = window.APP_CONFIG.getDeviceId();
    const diffDev = activeSession.loginDeviceId && activeSession.loginDeviceId !== currentDev;
    el.activeDeviceNote.textContent = diffDev
      ? `Perangkat aktif: ${currentDev} (Berbeda dari perangkat login awal)`
      : `Perangkat: ${currentDev}`;

    renderTodaySummary();
    renderGpsStatus();
  }

  // --- INISIALISASI ---
  async function init() {
    initPwa();
    startClock();
    updateConnectionUI();
    updateQueueBadge();

    const today = window.APP_CONFIG.getTodayKey();
    masterPegawai = window.FirebaseDB.getCachedPegawai();
    settings = window.FirebaseDB.getCachedSettings();
    todayRecords = window.FirebaseDB.getCachedAbsenByDate(today);
    populatePegawaiSelect();

    activeSession = getSavedSession();
    if (activeSession) {
      renderActivePanel();
    }

    startGpsTracking();

    // Sinkronisasi data master, pengaturan & absen hari ini dari Firebase jika online
    if (navigator.onLine) {
      const [freshPegawai, freshSettings, freshAbsen] = await Promise.all([
        window.FirebaseDB.fetchMasterPegawai(),
        window.FirebaseDB.fetchSettings(),
        window.FirebaseDB.fetchAbsenByDate(today)
      ]);
      masterPegawai = freshPegawai;
      settings = freshSettings;
      todayRecords = freshAbsen;
      populatePegawaiSelect(el.searchPegawai.value);

      if (activeSession) {
        const latestPeg = masterPegawai.find((p) => p.id === activeSession.id);
        if (latestPeg && latestPeg.status_aktif === false) {
          handleGantiAkun();
        } else {
          renderActivePanel();
        }
      }

      if (window.OfflineQueue.getPendingCount() > 0) {
        await window.OfflineQueue.syncAll();
        updateQueueBadge();
        todayRecords = window.FirebaseDB.getCachedAbsenByDate(today);
        renderTodaySummary();
      }
    }

    // Event Listeners
    window.addEventListener("online", async () => {
      updateConnectionUI();
      if (window.OfflineQueue.getPendingCount() > 0) {
        await window.OfflineQueue.syncAll();
        updateQueueBadge();
        todayRecords = window.FirebaseDB.getCachedAbsenByDate(window.APP_CONFIG.getTodayKey());
        renderTodaySummary();
      }
    });
    window.addEventListener("offline", updateConnectionUI);
    window.addEventListener("blud-queue-updated", updateQueueBadge);

    el.btnSyncNow.addEventListener("click", async () => {
      el.btnSyncNow.disabled = true;
      el.btnSyncNow.textContent = "Menyinkronkan...";
      await window.OfflineQueue.syncAll();
      updateQueueBadge();
      todayRecords = window.FirebaseDB.getCachedAbsenByDate(window.APP_CONFIG.getTodayKey());
      renderTodaySummary();
      el.btnSyncNow.textContent = "Sinkronkan Sekarang";
      el.btnSyncNow.disabled = !navigator.onLine;
    });

    el.searchPegawai.addEventListener("input", (e) => populatePegawaiSelect(e.target.value));
    el.btnToggleLoginPin.addEventListener("click", () => {
      const isPwd = el.loginPin.type === "password";
      el.loginPin.type = isPwd ? "text" : "password";
      el.btnToggleLoginPin.textContent = isPwd ? "Sembunyi" : "Lihat";
    });
    el.btnLoginPegawai.addEventListener("click", handleLoginPegawai);
    el.btnGantiAkun.addEventListener("click", handleGantiAkun);

    el.modeBtns.forEach((btn) => {
      btn.addEventListener("click", () => setMode(btn.dataset.mode));
    });
    el.inputKeterangan.addEventListener("input", updateSubmitButtonState);

    el.btnRefreshGps.addEventListener("click", startGpsTracking);
    el.inputSelfie.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      handleSelfieFile(file);
    });

    el.btnSubmitAbsen.addEventListener("click", handleSubmitAbsen);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
