/**
 * Antrean Offline-First (localStorage + anti-duplikasi + auto-sync)
 * Menyimpan transaksi saat jaringan putus atau server gagal merespons
 */
window.OfflineQueue = (() => {
  const QUEUE_KEY = "blud_offline_queue_v1";
  let isSyncing = false;

  function getQueue() {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function saveQueue(list) {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(list || []));
    } catch (_) {}
  }

  function getPendingCount() {
    return getQueue().filter((item) => item.sync_status !== "synced").length;
  }

  function enqueueRecord(record, reason = "Menunggu Sinkron") {
    const list = getQueue();
    const existingIdx = list.findIndex((item) => item.id_transaksi === record.id_transaksi);

    const entry = {
      ...record,
      recorded_at: record.recorded_at || new Date().toISOString(),
      sync_status: "pending",
      sync_reason: reason,
      last_attempt_at: null
    };

    if (existingIdx >= 0) {
      list[existingIdx] = entry;
    } else {
      list.push(entry);
    }

    saveQueue(list);
    window.dispatchEvent(new CustomEvent("blud-queue-updated", { detail: { count: getPendingCount() } }));
    return entry;
  }

  async function processSingleRecord(record) {
    let firebaseOk = false;
    let gsOk = false;

    // 1. Kirim ke Firebase jika dikonfigurasi
    if (window.FirebaseDB?.isConfigured()) {
      const fbRes = await window.FirebaseDB.upsertAbsenRecord(record);
      firebaseOk = Boolean(fbRes && fbRes.ok);
    } else {
      firebaseOk = true; // Jika belum pakai Firebase, anggap langkah ini dilewati
    }

    // 2. Kirim ke Google Sheets via GAS
    if (window.GSSync?.isConfigured()) {
      const gsRes = await window.GSSync.kirimLogAbsensi(record);
      gsOk = Boolean(gsRes && gsRes.ok);
    } else {
      gsOk = true;
    }

    const success = firebaseOk && gsOk;

    // 3. Notifikasi Fonnte berjalan terpisah & non-blocking setelah data utama masuk
    if (success && window.FonnteNotifier) {
      window.FonnteNotifier.kirimNotifikasi(record).catch(() => {});
    }

    return { success, firebaseOk, gsOk };
  }

  async function syncAll() {
    if (isSyncing) return { synced: 0, remaining: getPendingCount() };
    if (!navigator.onLine) {
      return { synced: 0, remaining: getPendingCount(), offline: true };
    }

    isSyncing = true;
    let syncedCount = 0;

    try {
      const list = getQueue();
      const updatedList = [];

      for (const item of list) {
        if (item.sync_status === "synced") {
          continue;
        }

        item.last_attempt_at = new Date().toISOString();
        try {
          const res = await processSingleRecord(item);
          if (res.success) {
            syncedCount++;
            // Tidak perlu disimpan lagi di antrean pending
          } else {
            item.sync_reason = !res.firebaseOk ? "Gagal kirim ke Firebase" : "Gagal kirim ke Google Sheets";
            updatedList.push(item);
          }
        } catch (err) {
          item.sync_reason = err.message || "Gagal sinkron";
          updatedList.push(item);
        }
      }

      saveQueue(updatedList);
      window.dispatchEvent(new CustomEvent("blud-queue-updated", { detail: { count: getPendingCount() } }));
      return { synced: syncedCount, remaining: getPendingCount() };
    } finally {
      isSyncing = false;
    }
  }

  // Auto-sync saat kembali online
  window.addEventListener("online", () => {
    setTimeout(() => {
      syncAll().catch(() => {});
    }, 1200);
  });

  return {
    getQueue,
    getPendingCount,
    enqueueRecord,
    processSingleRecord,
    syncAll
  };
})();
