const ganache = require('ganache');

let provider;

module.exports = {
  contracts_build_directory: './backend/artifacts/truffle',
  networks: {
    test: {
      provider() {
        if (!provider) {
          provider = ganache.provider({
            chain: { chainId: 1337, hardfork: 'shanghai' },
            miner: { timestampIncrement: 0 },
            logging: { quiet: true },
            wallet: {
              totalAccounts: 3,
              defaultBalance: 1000,
              unlockedAccounts: ['0x25475755c3EA6A4d6bB4B208F7849faD09a9F521']
            }
          });
        }
        return provider;
      },
      network_id: '*'
    }
  },
  compilers: {
    solc: {
      version: require.resolve('solc/soljson.js'),
      settings: {
        optimizer: { enabled: true, runs: 200 },
        evmVersion: 'shanghai'
      }
    }
  }
};
