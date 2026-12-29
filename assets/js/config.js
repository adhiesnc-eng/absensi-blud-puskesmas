/**
 * Konfigurasi Utama Sistem Absensi BLUD
 * UPTD Puskesmas Sampanahan
 */
window.APP_CONFIG = {
  appName: "Absensi BLUD UPTD Puskesmas Sampanahan",
  instansi: "UPTD Puskesmas Sampanahan",
  alamat: "Jl. Alam Unda No. 01, Desa Sampanahan Hilir, Kec. Sampanahan, Kab. Kotabaru",

  // PIN Admin Default (ganti di produksi; disimpan sebagai hash SHA-256)
  // Default: "123456" -> hash SHA-256
  defaultAdminPinHash: "8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92",

  // Konfigurasi Firebase Realtime Database (isi dengan project Firebase Anda)
  firebase: {
    apiKey: "ISI_API_KEY_FIREBASE",
    authDomain: "ISI_PROJECT_ID.firebaseapp.com",
    databaseURL: "https://ISI_PROJECT_ID-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "ISI_PROJECT_ID",
    storageBucket: "ISI_PROJECT_ID.appspot.com",
    messagingSenderId: "ISI_SENDER_ID",
    appId: "ISI_APP_ID"
  },

  // URL Google Apps Script Web App (hasil Deploy -> Web App)
  gasWebAppUrl: "https://script.google.com/macros/s/ISI_DEPLOYMENT_ID/exec",

  // Konfigurasi Fonnte WhatsApp API (opsional, non-blocking)
  fonnte: {
    enabled: false,
    apiUrl: "https://api.fonnte.com/send",
    token: "ISI_TOKEN_FONNTE",
    targetAdmin: "62812XXXXXXXX" // Nomor tujuan alert/rekap khusus jika diaktifkan
  },

  // Default Jam Kerja Reguler & Geofencing (bisa diubah dari admin.html)
  defaults: {
    jamMasuk: "07:30",
    toleransiTerlambatMenit: 15,
    jamPulang: "14:00",
    jamPulangJumat: "11:30",
    jedaMinimalPulangMenit: 15,
    gps: {
      lat: -2.999999, // Ganti dengan titik koordinat Puskesmas via tombol di admin.html
      lng: 116.000000,
      radiusMeter: 100
    }
  },

  // Konfigurasi Kompresi Foto Selfie
  selfie: {
    maxWidth: 480,
    quality: 0.65
  },

  // Helper: SHA-256 hash untuk PIN
  async hashPin(pin) {
    const encoder = new TextEncoder();
    const data = encoder.encode(String(pin || "").trim());
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  },

  // Helper: ID Perangkat unik (persisten di browser ini)
  getDeviceId() {
    let id = localStorage.getItem("blud_device_id");
    if (!id) {
      id = "DEV-" + Math.random().toString(36).substring(2, 10).toUpperCase() + "-" + Date.now().toString(36).toUpperCase();
      localStorage.setItem("blud_device_id", id);
    }
    return id;
  },

  // Helper: Tanggal hari ini YYYY-MM-DD (waktu lokal perangkat)
  getTodayKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  },

  // Helper: Jam HH:mm
  getTimeString(dateObj = new Date()) {
    const h = String(dateObj.getHours()).padStart(2, "0");
    const m = String(dateObj.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  }
};
