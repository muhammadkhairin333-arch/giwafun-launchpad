import { formatUnits, parseUnits, type Address } from 'viem';
import { GIWA_SEPOLIA_EXPLORER_URL } from '../config/ammora';

export function shortenAddress(address: string, chars = 4): string {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, chars + 2)}…${address.slice(-chars)}`;
}

export function formatTokenAmount(
  raw: bigint,
  decimals: number,
  maxFractionDigits = 6
): string {
  const formatted = formatUnits(raw, decimals);
  const [whole, frac = ''] = formatted.split('.');
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (!frac || maxFractionDigits === 0) return withCommas;
  const trimmed = frac.slice(0, maxFractionDigits).replace(/0+$/, '');
  return trimmed ? `${withCommas}.${trimmed}` : withCommas;
}

export function safeParseUnits(value: string, decimals: number): bigint | null {
  const trimmed = value.trim();
  if (!trimmed || !/^\d+(\.\d+)?$/.test(trimmed)) return null;
  try {
    const parsed = parseUnits(trimmed, decimals);
    return parsed > 0n ? parsed : null;
  } catch {
    return null;
  }
}

export function formatBpsAsPercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

export function explorerTxUrl(hash: string): string {
  return `${GIWA_SEPOLIA_EXPLORER_URL}/tx/${hash}`;
}

export function explorerAddressUrl(address: Address | string): string {
  return `${GIWA_SEPOLIA_EXPLORER_URL}/address/${address}`;
}

export function formatStatusLabel(status: number): {
  label: string;
  tone: 'active' | 'ready' | 'migrated' | 'inactive';
} {
  if (status === 3) return { label: 'Graduated (Migrated)', tone: 'migrated' };
  if (status === 2) return { label: 'Ready to Migrate', tone: 'ready' };
  if (status === 1 || status === 0) return { label: 'Active Bonding Curve', tone: 'active' };
  return { label: `Status ${status}`, tone: 'inactive' };
}
