const { JsonRpcProvider, isAddress, parseEther, formatEther, toQuantity } = require('ethers');

async function fund(provider, address, amount = '10') {

  if (!isAddress(address)) throw new Error('Podaj poprawny adres portfela.');

  const value = parseEther(amount);
  if (value <= 0n) throw new Error('Kwota musi byc dodatnia.');

  const network = await provider.getNetwork();
  const client = await provider.send('web3_clientVersion', []);
  if (network.chainId !== 1337n || !client.includes('Ganache')) {
    throw new Error('Zasilanie jest dostepne tylko w lokalnym Ganache, Chain ID 1337.');
  }

  if (await provider.getCode(address) !== '0x') throw new Error('Podaj adres portfela, a nie kontraktu.');

  const balance = await provider.getBalance(address);

  await provider.send('evm_setAccountBalance', [address, toQuantity(balance + value)]);

  return provider.getBalance(address);
}

async function main() {
  const [address, amount] = process.argv.slice(2);
  if (!address) throw new Error('Uzycie: npm run fund -- <adres> [kwota ETH domyslnie 10]');

  const provider = new JsonRpcProvider('http://127.0.0.1:8545', undefined, { cacheTimeout: -1 });

  try {
    const balance = await fund(provider, address, amount);
    console.log(`Saldo ${address}: ${formatEther(balance)} testowych ETH`);
  } finally { provider.destroy(); }
}

module.exports = { fund };
if (require.main === module) main().catch(error => {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
