import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Address,
  type EIP1193Provider,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { giwaSepoliaChain, GIWA_SEPOLIA_RPC_URL } from '../config/ammora';

/**
 * Lightweight request queue to stay comfortably within GIWA Sepolia's public RPC
 * rate limits and prevent 429 storms when hydrating multiple contracts/curves.
 */
const MAX_CONCURRENT_RPC = 3;
const MIN_REQUEST_INTERVAL_MS = 65;

let activeRequests = 0;
let lastStartTime = 0;
const queue: Array<() => void> = [];

function dequeueNext() {
  if (activeRequests >= MAX_CONCURRENT_RPC || queue.length === 0) return;
  const now = Date.now();
  const wait = Math.max(0, MIN_REQUEST_INTERVAL_MS - (now - lastStartTime));
  if (wait > 0) {
    window.setTimeout(dequeueNext, wait);
    return;
  }
  const next = queue.shift();
  if (!next) return;
  activeRequests++;
  lastStartTime = Date.now();
  next();
}

async function throttledFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  await new Promise<void>((resolve) => {
    queue.push(resolve);
    dequeueNext();
  });

  try {
    const res = await fetch(input, init);
    if (res.status === 429) {
      // Gentle single backoff on 429 without flooding
      await new Promise((r) => window.setTimeout(r, 900));
      return await fetch(input, init);
    }
    return res;
  } finally {
    activeRequests = Math.max(0, activeRequests - 1);
    dequeueNext();
  }
}

export const giwaPublicClient: PublicClient = createPublicClient({
  chain: giwaSepoliaChain,
  transport: http(GIWA_SEPOLIA_RPC_URL, {
    fetchFn: typeof window !== 'undefined' ? throttledFetch : undefined,
    retryCount: 1,
    retryDelay: 800,
    timeout: 20_000,
  }),
});

export function createGiwaWalletClient(
  provider: EIP1193Provider,
  account: Address
): WalletClient {
  return createWalletClient({
    account,
    chain: giwaSepoliaChain,
    transport: custom(provider),
  });
}
