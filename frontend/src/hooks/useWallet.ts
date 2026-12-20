import { useCallback, useEffect, useState } from 'react';
import { BrowserProvider, toQuantity, type Eip1193Provider } from 'ethers';
import type { Config } from '../lib/chain';

type InjectedProvider = Eip1193Provider & {
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
};
declare global { interface Window { ethereum?: InjectedProvider } }

export function useWallet() {
  const [account, setAccount] = useState('');
  const [chainId, setChainId] = useState<number>();

  const sync = useCallback(async () => {
    const injected = window.ethereum;
    if (!injected) return;
    const accounts = await injected.request({ method: 'eth_accounts' }) as string[];
    const chain = await injected.request({ method: 'eth_chainId' }) as string;
    setAccount(accounts[0] || '');
    setChainId(Number(BigInt(chain)));
  }, []);

  useEffect(() => {
    void sync().catch(() => { setAccount(''); setChainId(undefined); });
    const listener = () => { void sync().catch(() => { setAccount(''); setChainId(undefined); }); };
    window.ethereum?.on?.('accountsChanged', listener);
    window.ethereum?.on?.('chainChanged', listener);
    return () => {
      window.ethereum?.removeListener?.('accountsChanged', listener);
      window.ethereum?.removeListener?.('chainChanged', listener);
    };
  }, [sync]);

  async function connect() {
    if (!window.ethereum) throw new Error('Zainstaluj portfel EVM, np. MetaMask, i otwórz stronę w tej samej przeglądarce.');
    await window.ethereum.request({ method: 'eth_requestAccounts' });
    await sync();
  }

  async function switchNetwork(config: Config) {
    if (!window.ethereum) throw new Error('Najpierw zainstaluj portfel EVM.');
    const id = toQuantity(config.chainId);
    try {
      await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] });
    } catch (error) {
      const e = error as { code?: number; data?: { originalError?: { code?: number } } };
      if (e.code !== 4902 && e.data?.originalError?.code !== 4902) throw error;
      await window.ethereum.request({ method: 'wallet_addEthereumChain', params: [{
        chainId: id, chainName: config.chainName, rpcUrls: [config.rpcUrl],
        nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }
      }] });
      await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] });
    }
    await sync();
  }

  async function signer(config: Config) {
    if (!window.ethereum || !account) throw new Error('Najpierw połącz portfel.');
    const provider = new BrowserProvider(window.ethereum);
    if ((await provider.getNetwork()).chainId !== BigInt(config.chainId)) throw new Error('Zmień sieć w portfelu.');
    const selected = await provider.getSigner();
    if ((await selected.getAddress()).toLowerCase() !== account.toLowerCase()) throw new Error('Konto w portfelu się zmieniło. Spróbuj ponownie.');
    return selected;
  }

  return { account, chainId, connect, switchNetwork, signer };
}
