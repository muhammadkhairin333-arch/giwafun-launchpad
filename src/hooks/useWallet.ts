import { useCallback, useEffect, useState } from 'react';
import { type Address, type EIP1193Provider, getAddress } from 'viem';
import {
  GIWA_SEPOLIA_CHAIN_ID,
  GIWA_SEPOLIA_EXPLORER_URL,
  GIWA_SEPOLIA_RPC_URL,
} from '../config/ammora';
import { readWalletTokenBalances } from '../lib/launchpad';

export interface DiscoveredWalletProvider {
  readonly id: string;
  readonly name: string;
  readonly icon?: string;
  readonly provider: EIP1193Provider;
}

interface Eip6963AnnounceEvent extends Event {
  readonly detail: {
    readonly info: {
      readonly uuid: string;
      readonly name: string;
      readonly icon?: string;
      readonly rdns?: string;
    };
    readonly provider: EIP1193Provider;
  };
}

declare global {
  interface Window {
    ethereum?: EIP1193Provider & {
      isMetaMask?: boolean;
      isRabby?: boolean;
      isCoinbaseWallet?: boolean;
      providers?: EIP1193Provider[];
    };
  }
}

export interface WalletState {
  readonly account: Address | null;
  readonly chainId: number | null;
  readonly isCorrectChain: boolean;
  readonly provider: EIP1193Provider | null;
  readonly providerName: string | null;
  readonly providers: DiscoveredWalletProvider[];
  readonly ethBalanceRaw: bigint;
  readonly wethBalanceRaw: bigint;
  readonly isConnecting: boolean;
  readonly isSwitchingChain: boolean;
  readonly error: string | null;
  readonly connect: (selected?: DiscoveredWalletProvider) => Promise<void>;
  readonly disconnect: () => void;
  readonly switchToGiwaSepolia: () => Promise<void>;
  readonly refreshBalances: () => Promise<void>;
  readonly clearError: () => void;
}

const GIWA_CHAIN_HEX = `0x${GIWA_SEPOLIA_CHAIN_ID.toString(16)}`; // 0x164ce

export function useWallet(): WalletState {
  const [providers, setProviders] = useState<DiscoveredWalletProvider[]>([]);
  const [provider, setProvider] = useState<EIP1193Provider | null>(null);
  const [providerName, setProviderName] = useState<string | null>(null);
  const [account, setAccount] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [ethBalanceRaw, setEthBalanceRaw] = useState<bigint>(0n);
  const [wethBalanceRaw, setWethBalanceRaw] = useState<bigint>(0n);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSwitchingChain, setIsSwitchingChain] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Discover EIP-6963 wallets + window.ethereum fallback
  useEffect(() => {
    const discovered = new Map<string, DiscoveredWalletProvider>();

    const onAnnounce = (event: Event) => {
      const e = event as Eip6963AnnounceEvent;
      if (!e.detail?.provider || !e.detail?.info) return;
      discovered.set(e.detail.info.uuid, {
        id: e.detail.info.uuid,
        name: e.detail.info.name,
        icon: e.detail.info.icon,
        provider: e.detail.provider,
      });
      setProviders(Array.from(discovered.values()));
    };

    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));

    // Fallback to window.ethereum if no EIP-6963 providers announced immediately
    const timer = window.setTimeout(() => {
      if (discovered.size === 0 && window.ethereum) {
        const name = window.ethereum.isRabby
          ? 'Rabby Wallet'
          : window.ethereum.isMetaMask
            ? 'MetaMask'
            : window.ethereum.isCoinbaseWallet
              ? 'Coinbase Wallet'
              : 'Browser Wallet';
        discovered.set('injected-default', {
          id: 'injected-default',
          name,
          provider: window.ethereum,
        });
        setProviders(Array.from(discovered.values()));
      }
    }, 150);

    return () => {
      window.removeEventListener('eip6963:announceProvider', onAnnounce);
      window.clearTimeout(timer);
    };
  }, []);

  const refreshBalances = useCallback(async () => {
    if (!account) {
      setEthBalanceRaw(0n);
      setWethBalanceRaw(0n);
      return;
    }
    try {
      const res = await readWalletTokenBalances(account);
      setEthBalanceRaw(res.ethRaw);
      setWethBalanceRaw(res.wethRaw);
    } catch {
      // Keep last known balances on transient RPC errors
    }
  }, [account]);

  useEffect(() => {
    void refreshBalances();
  }, [refreshBalances, chainId]);

  // Listen for account/chain changes on active provider
  useEffect(() => {
    if (!provider || typeof (provider as any).on !== 'function') return;

    const handleAccountsChanged = (accounts: string[]) => {
      if (!accounts || accounts.length === 0) {
        setAccount(null);
        setEthBalanceRaw(0n);
        setWethBalanceRaw(0n);
      } else {
        setAccount(getAddress(accounts[0]));
      }
    };

    const handleChainChanged = (hexChainId: string) => {
      const parsed = Number.parseInt(hexChainId, 16);
      if (Number.isFinite(parsed)) {
        setChainId(parsed);
      }
    };

    const emitter = provider as EIP1193Provider & {
      on: (event: string, listener: (...args: any[]) => void) => void;
      removeListener: (event: string, listener: (...args: any[]) => void) => void;
    };

    emitter.on('accountsChanged', handleAccountsChanged);
    emitter.on('chainChanged', handleChainChanged);

    return () => {
      emitter.removeListener('accountsChanged', handleAccountsChanged);
      emitter.removeListener('chainChanged', handleChainChanged);
    };
  }, [provider]);

  const connect = useCallback(
    async (selected?: DiscoveredWalletProvider) => {
      setError(null);
      const target = selected ?? providers[0];
      const targetProvider = target?.provider ?? window.ethereum;

      if (!targetProvider) {
        setError(
          'No browser wallet detected. Install MetaMask, Rabby, or Coinbase Wallet and refresh this page.'
        );
        return;
      }

      setIsConnecting(true);
      try {
        const accounts = (await targetProvider.request({
          method: 'eth_requestAccounts',
        })) as string[];

        if (!accounts || accounts.length === 0) {
          throw new Error('Wallet returned no authorized accounts.');
        }

        const hexChain = (await targetProvider.request({
          method: 'eth_chainId',
        })) as string;

        setProvider(targetProvider);
        setProviderName(target?.name ?? 'Browser Wallet');
        setAccount(getAddress(accounts[0]));
        setChainId(Number.parseInt(hexChain, 16));
      } catch (err: any) {
        if (err?.code === 4001) {
          setError('Wallet connection request was rejected. Click Connect Wallet to try again.');
        } else if (err?.code === -32002) {
          setError('A wallet connection request is already pending. Check your wallet extension.');
        } else {
          setError(err instanceof Error ? err.message : 'Failed to connect wallet.');
        }
      } finally {
        setIsConnecting(false);
      }
    },
    [providers]
  );

  const disconnect = useCallback(() => {
    setAccount(null);
    setChainId(null);
    setProvider(null);
    setProviderName(null);
    setEthBalanceRaw(0n);
    setWethBalanceRaw(0n);
    setError(null);
  }, []);

  const switchToGiwaSepolia = useCallback(async () => {
    const activeProvider = provider ?? window.ethereum;
    if (!activeProvider) {
      setError('Connect a wallet first to switch networks.');
      return;
    }

    setError(null);
    setIsSwitchingChain(true);
    try {
      await activeProvider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: GIWA_CHAIN_HEX }],
      });
      setChainId(GIWA_SEPOLIA_CHAIN_ID);
    } catch (err: any) {
      // Error 4902: chain not added in wallet yet
      if (err?.code === 4902 || err?.data?.originalError?.code === 4902) {
        try {
          await activeProvider.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: GIWA_CHAIN_HEX,
                chainName: 'GIWA Sepolia',
                nativeCurrency: {
                  name: 'Ether',
                  symbol: 'ETH',
                  decimals: 18,
                },
                rpcUrls: [GIWA_SEPOLIA_RPC_URL],
                blockExplorerUrls: [GIWA_SEPOLIA_EXPLORER_URL],
              },
            ],
          });
          setChainId(GIWA_SEPOLIA_CHAIN_ID);
        } catch (addErr: any) {
          setError(
            addErr?.code === 4001
              ? 'Adding GIWA Sepolia was rejected in your wallet.'
              : addErr instanceof Error
                ? addErr.message
                : 'Failed to add GIWA Sepolia network.'
          );
        }
      } else if (err?.code === 4001) {
        setError('Network switch request was rejected in your wallet.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to switch to GIWA Sepolia.');
      }
    } finally {
      setIsSwitchingChain(false);
    }
  }, [provider]);

  return {
    account,
    chainId,
    isCorrectChain: chainId === GIWA_SEPOLIA_CHAIN_ID,
    provider,
    providerName,
    providers,
    ethBalanceRaw,
    wethBalanceRaw,
    isConnecting,
    isSwitchingChain,
    error,
    connect,
    disconnect,
    switchToGiwaSepolia,
    refreshBalances,
    clearError: () => setError(null),
  };
}
