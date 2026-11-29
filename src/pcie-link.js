'use strict';

const { nvidiaCommandCandidates, runCommand } = require('./gpu-load');

const PCIE_ARGS = [
  '--query-gpu=pcie.link.gen.current,pcie.link.gen.max,pcie.link.width.current,pcie.link.width.max,driver_version',
  '--format=csv,noheader,nounits',
];
const PCIE_TIMEOUT_MS = 1500;

function toLinkNumber(value) {
  const text = String(value === null || value === undefined ? '' : value).trim();
  if (!text || /^\[.*not supported.*\]$/i.test(text) || /^n\/a$/i.test(text)) return null;
  const number = Number(text);
  return Number.isInteger(number) && number > 0 ? number : null;
}

/**
 * Parse one nvidia-smi row of PCIe generation/width pairs. The driver may
 * down-clock an idle link, so the "current" values are kept separate from the
 * slot maximum instead of being treated as a fault.
 */
function parsePcieLink(stdout) {
  const lines = String(stdout || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);

  for (const line of lines) {
    const parts = line.split(',').map((part) => part.trim());
    if (parts.length < 4) continue;
    const [gen, genMax, width, widthMax] = parts.slice(0, 4).map(toLinkNumber);
    if (!genMax || !widthMax) continue;
    const driver = String(parts[4] || '').trim();
    return {
      gen: gen || genMax,
      genMax,
      width: width || widthMax,
      widthMax,
      driver: /^n\/a$/i.test(driver) ? '' : driver,
    };
  }

  return null;
}

/**
 * Describe the link without promising a frame rate. A Gen4 slot is reported as
 * healthy; anything the platform caps below Gen4 is informational, because it
 * cannot be changed from Windows.
 */
function pcieLinkItem(link) {
  if (!link) {
    return {
      id: 'pcie-link',
      title: 'PCIe link',
      value: 'Unavailable',
      state: 'info',
      detail:
        'The graphics driver did not report a PCIe link. NVIDIA exposes it through nvidia-smi; AMD and Intel adapters may not. GPU-Z shows the negotiated generation and width if you want to check.',
    };
  }

  const value = `Gen${link.genMax} x${link.widthMax}`;
  const driverNote = link.driver ? ` Driver reported: ${link.driver}.` : '';
  const idleNote =
    link.gen < link.genMax || link.width < link.widthMax
      ? ' The current speed can drop at idle, so re-check under load before drawing conclusions.'
      : '';

  if (link.genMax < 2 || link.widthMax < 4) {
    return {
      id: 'pcie-link',
      title: 'PCIe link',
      value,
      state: 'warn',
      detail: `The link is at Gen${link.genMax} x${link.widthMax}, far below what a modern slot provides. Check that the card is in the CPU slot and that the BIOS PCIe setting is Auto or the highest generation; a riser, a chipset slot or a power-saving profile can cause this.${driverNote}${idleNote}`,
    };
  }

  if (link.genMax >= 4) {
    return {
      id: 'pcie-link',
      title: 'PCIe link',
      value,
      state: 'ok',
      detail: `The slot reports PCIe Gen${link.genMax} x${link.widthMax} as its maximum, so the link is not capped below what the card supports.${driverNote}${idleNote}`,
    };
  }

  const bandwidthNote =
    link.widthMax >= 16
      ? 'Gen3 x16 already matches the bandwidth of Gen4 x8, so the link is unlikely to be the limit.'
      : `An x8 card on Gen${link.genMax} moves roughly half the bandwidth of Gen4 x8: a few percent in most games, more when the VRAM buffer is full.`;

  return {
    id: 'pcie-link',
    title: 'PCIe link',
    value,
    state: 'info',
    detail: `Gen${link.genMax} x${link.widthMax} is the highest link this slot reports, so Windows cannot raise it. ${bandwidthNote} A Gen4 link needs a compatible motherboard and BIOS setting.${driverNote}${idleNote}`,
  };
}

async function readPcieLink({
  runner = runCommand,
  nvidiaCommands = nvidiaCommandCandidates(),
} = {}) {
  if (process.platform !== 'win32') return null;

  for (const command of nvidiaCommands) {
    try {
      const stdout = await runner(command, PCIE_ARGS, PCIE_TIMEOUT_MS);
      const parsed = parsePcieLink(stdout);
      if (parsed) return parsed;
    } catch {
      // Try the next known location; a missing nvidia-smi is expected on AMD/Intel.
    }
  }

  return null;
}

module.exports = {
  PCIE_ARGS,
  parsePcieLink,
  pcieLinkItem,
  readPcieLink,
  toLinkNumber,
};
