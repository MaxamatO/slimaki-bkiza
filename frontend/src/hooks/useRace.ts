import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { JsonRpcProvider, isAddress } from 'ethers';
import { friendlyError, readContract, type Config, type Round } from '../lib/chain';

export function useRace(config: Config, account: string) {
  const provider = useMemo(() => new JsonRpcProvider(config.rpcUrl, undefined, { cacheTimeout: -1 }), [config.rpcUrl]);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [organizer, setOrganizer] = useState('');
  const [balance, setBalance] = useState<bigint>();
  const [chainTime, setChainTime] = useState(0);
  const [error, setError] = useState('');
  const [online, setOnline] = useState(false);
  const [loading, setLoading] = useState(false);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++generation.current;
    const isCurrent = () => current === generation.current;
    let networkReady = false;
    setLoading(true);
    try {
      const network = await provider.getNetwork();
      if (network.chainId !== BigInt(config.chainId)) throw new Error('RPC wskazuje inną sieć. Sprawdź Chain ID w ustawieniach połączenia.');
      const block = await provider.getBlock('latest');
      const walletBalance = account ? await provider.getBalance(account) : undefined;
      if (!isCurrent()) return;
      networkReady = true;
      setOnline(true);
      setChainTime(block?.timestamp || 0);
      setBalance(walletBalance);
      if (!isAddress(config.address)) {
        setRounds([]); setOrganizer(''); setError(''); return;
      }
      if (await provider.getCode(config.address) === '0x') throw new Error('Pod tym adresem nie ma kontraktu w wybranej sieci. Sprawdź wdrożenie i ustawienia.');
      const contract = readContract(config, provider);
      const [count, owner] = await Promise.all([contract.roundCount(), contract.organizer()]);
      if (!isCurrent()) return;
      setOrganizer(String(owner));
      const loaded = await Promise.all(Array.from({ length: Number(count) }, async (_, index) => {
        const id = index + 1;
        const [r, bet, claimable] = await Promise.all([
          contract.getRound(id),
          account ? contract.bets(id, account) : Promise.resolve({ snailId: 0n, amount: 0n, claimed: false }),
          account ? contract.getClaimable(id, account) : Promise.resolve(0n)
        ]);
        return {
          id, state: Number(r.state), commitment: String(r.commitment), totalPool: BigInt(r.totalPool),
          prizePool: BigInt(r.prizePool), commission: BigInt(r.commission), winner: Number(r.winner),
          refundAt: Number(r.refundAt), commissionClaimed: Boolean(r.commissionClaimed),
          snails: Array.from(r.snails, String), snailPools: Array.from(r.snailPools, value => BigInt(String(value))),
          bet: { snailId: Number(bet.snailId), amount: BigInt(bet.amount), claimed: Boolean(bet.claimed) },
          claimable: BigInt(claimable)
        } satisfies Round;
      }));
      if (!isCurrent()) return;
      setRounds(loaded.reverse()); setError('');
    } catch (error) {
      if (!isCurrent()) return;
      setRounds([]);
      if (!networkReady) {
        setOrganizer(''); setOnline(false); setBalance(undefined);
      }
      const message = friendlyError(error);
      setError(/invalid opcode/i.test(message)
        ? 'Błąd odczytu kontraktu (invalid opcode). Sprawdź zgodność EVM Version w Remix z siecią. Lokalny Ganache w tym projekcie wymaga Shanghai. Po zmianie skompiluj i wdróż kontrakt ponownie.'
        : !networkReady && /fetch|connect|ECONNREFUSED/i.test(message)
          ? 'Nie można połączyć się z siecią. Uruchom lokalny blockchain lub sprawdź adres RPC.'
          : message);
    } finally { if (isCurrent()) setLoading(false); }
  }, [provider, config, account]);

  useEffect(() => {
    setRounds([]); setOrganizer(''); setBalance(undefined); setOnline(false); setError('');
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 5000);
    return () => { clearInterval(timer); generation.current++; };
  }, [refresh]);

  useEffect(() => () => { provider.destroy(); }, [provider]);
  return { rounds, organizer, balance, chainTime, error, online, loading, refresh };
}
