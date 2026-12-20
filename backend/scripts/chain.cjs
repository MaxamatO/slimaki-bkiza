const path = require('node:path');
const ganache = require('ganache');

const options = {
  chain: { chainId: 1337, hardfork: 'shanghai' },
  wallet: { totalAccounts: 0 },
  logging: { quiet: true }
};

module.exports = { options };
if (require.main === module) {
  const server = ganache.server({ ...options, database: { dbPath: path.resolve(__dirname, '../.chain') } });
  server.listen(8545, '127.0.0.1').then(() => {
    console.log('Lokalna sieć: http://127.0.0.1:8545 | Chain ID: 1337 | ETH');
    console.log('Portfele: polacz wlasne konta przez MetaMask.');
    console.log('Organizator: 0x25475755c3EA6A4d6bB4B208F7849faD09a9F521');
    console.log('Stan sieci jest zachowywany w backend/.chain. Zakończ przez Ctrl+C.');
  }).catch(error => { console.error(error.message); process.exitCode = 1; });

  process.on('SIGINT', async () => { await server.close(); process.exit(0); });
  process.on('SIGTERM', async () => { await server.close(); process.exit(0); });
}
