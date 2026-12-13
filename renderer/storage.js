'use strict';

// The storage card is a separate chunk. It loads after the first useful values,
// so the launch path does not parse it. The page calls it once.
window.EzurysethStorage = function createStorage({ api, els, invoke, formatBytes, showToast }) {
  const GB = 1024 * 1024 * 1024;
  const HISTORY_KEY = 'ezuryseth.storageHistory';
  const HISTORY_LIMIT = 14;
  const LOW_PERCENT = 10;
  const WATCH_PERCENT = 20;
  const LOW_BYTES = 15 * GB;
  const WATCH_BYTES = 25 * GB;

  function storageDayKey(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  // The two limits follow the Microsoft guidance in docs/RESEARCH-R53.md:
  // a Windows update wants about 20 GB free, and 18%/15 GB is unhealthy.
  function storageStatus(disk) {
    const free = Number(disk && disk.free);
    const total = Number(disk && disk.total);
    if (!Number.isFinite(free) || !Number.isFinite(total) || total <= 0 || free < 0) {
      return { state: 'unknown', percent: null, free: null, total: null, label: 'Free space is unknown.' };
    }
    const percent = Math.max(0, Math.min(100, (free / total) * 100));
    if (free < LOW_BYTES || percent < LOW_PERCENT) {
      return {
        state: 'low',
        percent,
        free,
        total,
        label: `Low space: ${formatBytes(free)} free (${Math.round(percent)}%). Windows updates can fail.`,
      };
    }
    if (free < WATCH_BYTES || percent < WATCH_PERCENT) {
      return {
        state: 'watch',
        percent,
        free,
        total,
        label: `Watch: ${formatBytes(free)} free (${Math.round(percent)}%). Keep more room for updates.`,
      };
    }
    return {
      state: 'ok',
      percent,
      free,
      total,
      label: `Healthy: ${formatBytes(free)} free (${Math.round(percent)}%).`,
    };
  }

  function readStorageHistory() {
    try {
      const stored = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      if (!Array.isArray(stored)) return [];
      return stored
        .filter((row) => row
          && /^\d{4}-\d{2}-\d{2}$/.test(String(row.date || ''))
          && Number.isFinite(Number(row.free))
          && Number(row.free) >= 0
          && Number.isFinite(Number(row.total))
          && Number(row.total) > 0)
        .map((row) => ({ date: String(row.date), free: Number(row.free), total: Number(row.total) }))
        .sort((left, right) => left.date.localeCompare(right.date))
        .slice(-HISTORY_LIMIT);
    } catch {
      return [];
    }
  }

  function recordStorageSample(disk, now = new Date()) {
    const status = storageStatus(disk);
    if (status.state === 'unknown') return readStorageHistory();
    const date = storageDayKey(now);
    if (!date) return readStorageHistory();
    const rows = readStorageHistory().filter((row) => row.date !== date);
    rows.push({ date, free: Math.round(status.free), total: Math.round(status.total) });
    rows.sort((left, right) => left.date.localeCompare(right.date));
    const trimmed = rows.slice(-HISTORY_LIMIT);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
    } catch {
      // A blocked store keeps the card usable for this launch.
    }
    return trimmed;
  }

  function storageHistoryModel(history) {
    const list = (Array.isArray(history) ? history : []).filter((row) => row
      && /^\d{4}-\d{2}-\d{2}$/.test(String(row.date || ''))
      && Number.isFinite(Number(row.free))
      && Number(row.free) >= 0
      && Number.isFinite(Number(row.total))
      && Number(row.total) > 0);
    const byDate = new Map();
    for (const row of list) {
      const status = storageStatus(row);
      byDate.set(String(row.date), {
        date: String(row.date),
        free: Number(row.free),
        total: Number(row.total),
        percent: status.percent,
        state: status.state,
        pct: Math.max(2, Math.round(status.percent)),
      });
    }
    const rows = [...byDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date))
      .slice(-HISTORY_LIMIT);
    if (!rows.length) {
      return { rows: [], count: 0, first: null, last: null, delta: null, min: null, max: null, label: 'No free-space readings yet.' };
    }
    const first = rows[0];
    const last = rows[rows.length - 1];
    const delta = last.free - first.free;
    const change = delta === 0
      ? 'No change'
      : `${formatBytes(Math.abs(delta))} ${delta > 0 ? 'more' : 'less'} free`;
    return {
      rows,
      count: rows.length,
      first,
      last,
      delta,
      min: Math.min(...rows.map((row) => row.percent)),
      max: Math.max(...rows.map((row) => row.percent)),
      label: `Free space on the system drive: ${Math.round(last.percent)}% in the latest reading. ${change} than ${first.date} over ${rows.length} saved reading${rows.length === 1 ? '' : 's'}.`,
    };
  }

  function renderStorage(disk, error, history) {
    if (!els.storageCard) return;
    if (error || !disk) {
      els.storageCard.dataset.state = 'error';
      if (els.storageRoot) els.storageRoot.textContent = '—';
      if (els.storageState) els.storageState.textContent = 'Free space is unknown';
      if (els.storageDetail) els.storageDetail.textContent = error || 'The system drive did not answer.';
      if (els.storageFree) els.storageFree.textContent = '—';
      if (els.storageTotal) els.storageTotal.textContent = '—';
      if (els.storagePercent) els.storagePercent.textContent = '—';
      if (els.storageChartMeta) els.storageChartMeta.textContent = 'No reading';
      if (els.storageBars) {
        els.storageBars.replaceChildren();
        els.storageBars.setAttribute('aria-label', 'Free space is not available.');
      }
      if (els.storageNote) els.storageNote.textContent = 'Reload the app to try again. The app reads only the system drive.';
      return;
    }

    const status = storageStatus(disk);
    const model = storageHistoryModel(history || readStorageHistory());
    els.storageCard.dataset.state = status.state;
    if (els.storageRoot) els.storageRoot.textContent = disk.root ? `· ${disk.root}` : '';
    if (els.storageState) els.storageState.textContent = status.label;
    if (els.storageDetail) {
      els.storageDetail.textContent = model.count > 1
        ? `Saved for ${model.count} days. The chart keeps one reading per local day.`
        : 'Saved today. The chart keeps one reading per local day.';
    }
    if (els.storageFree) els.storageFree.textContent = formatBytes(status.free);
    if (els.storageTotal) els.storageTotal.textContent = formatBytes(status.total);
    if (els.storagePercent) els.storagePercent.textContent = `${Math.round(status.percent)}%`;
    if (els.storageChartMeta) {
      els.storageChartMeta.textContent = model.count
        ? `${model.count} day${model.count === 1 ? '' : 's'} · ${model.first.date.slice(5)} to ${model.last.date.slice(5)}`
        : 'No saved readings';
    }
    if (els.storageBars) {
      els.storageBars.replaceChildren();
      els.storageBars.setAttribute('aria-label', model.label);
      model.rows.forEach((row, index) => {
        const bar = document.createElement('div');
        bar.className = 'storage-bar';
        bar.dataset.state = row.state;
        bar.title = `${row.date}: ${formatBytes(row.free)} free (${Math.round(row.percent)}%)`;
        const fill = document.createElement('i');
        fill.style.height = `${row.pct}%`;
        const label = document.createElement('b');
        if (model.count <= 7 || index === 0 || index === model.count - 1) {
          label.textContent = row.date.slice(5);
        }
        bar.append(fill, label);
        els.storageBars.append(bar);
      });
    }
    if (els.storageNote) {
      els.storageNote.textContent = status.state === 'low'
        ? 'Below 10% or 15 GB free, Windows updates and temporary files can fail. Free space in Advanced.'
        : status.state === 'watch'
          ? 'Below 20% or 25 GB free, Windows updates may need more room. The bar turns amber.'
          : 'The chart keeps one sample per local day on this PC. Below 10% free space, Windows updates can fail.';
    }
  }

  async function load() {
    if (!els.storageCard) return;
    if (!api?.getDiskInfo) {
      renderStorage(null, 'The secure bridge does not offer disk data.');
      return;
    }
    try {
      const disk = await invoke(api.getDiskInfo);
      if (!disk) throw new Error('The system drive did not answer.');
      renderStorage(disk, null, recordStorageSample(disk));
    } catch (error) {
      renderStorage(null, error.message);
      if (showToast) showToast('Could not read free space.', 'warn');
    }
  }

  return {
    load,
    renderStorage,
    storageDayKey,
    storageStatus,
    readStorageHistory,
    recordStorageSample,
    storageHistoryModel,
  };
};
