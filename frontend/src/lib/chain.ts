import { AbiCoder, Contract, JsonRpcProvider, formatEther, hexlify, keccak256, randomBytes } from 'ethers';
import abi from '../generated/abi.json';

export type Config = { address: string; chainId: number; chainName: string; rpcUrl: string };
export const DEFAULT_CONFIG: Config = { address: '', chainId: 1337, chainName: 'Local EVM', rpcUrl: 'http://127.0.0.1:8545' };
export type Bet = { snailId: number; amount: bigint; claimed: boolean };
export type Round = {
  id: number; state: number; commitment: string; totalPool: bigint; prizePool: bigint;
  commission: bigint; winner: number; refundAt: number; commissionClaimed: boolean;
  snails: string[]; snailPools: bigint[]; bet: Bet; claimable: bigint;
};
export const STATES = ['Brak', 'Zakłady otwarte', 'Zakłady zamknięte', 'Rozstrzygnięta', 'Anulowana'];
export { abi };

export function readContract(config: Config, provider: JsonRpcProvider) {
  return new Contract(config.address, abi, provider);
}

export function eth(value: bigint, decimals = 4) {
  const [whole, fraction = ''] = formatEther(value).split('.');
  const short = fraction.slice(0, decimals).replace(/0+$/, '');
  if (value > 0n && whole === '0' && !short) return `<0.${'0'.repeat(decimals - 1)}1`;
  return `${whole}${short ? `,${short}` : ''}`;
}
export function shortAddress(value: string) { return `${value.slice(0, 6)}…${value.slice(-4)}`; }
export function odds(round: Round, index: number) {
  if (!round.snailPools[index] || round.state === 4) return '—';
  const net = round.totalPool - round.totalPool * 5n / 100n;
  const scaled = net * 1000n / round.snailPools[index];
  return `×${scaled / 1000n},${(scaled % 1000n).toString().padStart(3, '0')}`;
}
export function isEligible(round: Round) {
  return round.bet.amount > 0n && !round.bet.claimed && (round.state === 4 || (
    round.state === 3 && (round.snailPools[round.winner] === 0n || round.bet.snailId === round.winner)
  ));
}

export function commitment(config: Config, roundId: number, secret: string) {
  return keccak256(AbiCoder.defaultAbiCoder().encode(
    ['address', 'uint256', 'uint256', 'bytes32'], [config.address, config.chainId, roundId, secret]
  ));
}
export type SavedSecret = { roundId: number; secret: string; commitment: string };
const secretKey = (config: Config) => `snailrace.secrets.${config.chainId}.${config.address.toLowerCase()}`;
export function loadSecrets(config: Config): SavedSecret[] {
  const records = JSON.parse(localStorage.getItem(secretKey(config)) || '[]');
  if (!Array.isArray(records)) throw new Error('Nieprawidłowy lokalny zapis sekretów. Wczytaj kopię zapasową.');
  return records;
}
export function saveSecret(config: Config, record: SavedSecret) {
  const records = loadSecrets(config).filter(item => item.commitment !== record.commitment);
  localStorage.setItem(secretKey(config), JSON.stringify([...records, record]));
}
export function prepareSecret(config: Config, roundId: number) {
  const secret = hexlify(randomBytes(32));
  const record = { roundId, secret, commitment: commitment(config, roundId, secret) };
  saveSecret(config, record); // Sekret musi zostac zapisany przed wyslaniem transakcji.
  return record;
}
export function backupSecrets(config: Config) {
  const data = { contractAddress: config.address, chainId: config.chainId, secrets: loadSecrets(config) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `slimaki-sekrety-${config.address}.local.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function friendlyError(error: unknown): string {
  const e = error as { code?: string | number; reason?: string; shortMessage?: string; message?: string; info?: { error?: { message?: string } } };
  if (e.code === 4001 || e.code === 'ACTION_REJECTED') return 'Transakcja została odrzucona w portfelu.';
  const text = e.reason || e.info?.error?.message || e.shortMessage || e.message || 'Nie udało się wykonać operacji.';
  const errors: Record<string, string> = {
    'Only organizer': 'Tę operację może wykonać tylko organizator.',
    'Finish current round': 'Najpierw rozstrzygnij lub anuluj bieżącą rundę.',
    'Cannot change snail': 'W tej rundzie możesz dopłacać tylko na wcześniej wybranego ślimaka.',
    'Wrong secret': 'Sekret nie odpowiada zobowiązaniu zapisanym w tej rundzie.',
    'Reveal deadline passed': 'Minął termin ujawnienia sekretu. Można anulować rundę.',
    'Deadline not reached': 'Termin na ujawnienie sekretu jeszcze nie minął.',
    'Nothing to claim': 'Nie masz środków do odebrania w tej rundzie.',
    'insufficient funds': 'Brakuje ETH na stawkę i opłatę transakcyjną.'
  };
  for (const [needle, message] of Object.entries(errors)) if (text.includes(needle)) return message;
  return text;
}
