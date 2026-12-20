const fs = require('node:fs');
const path = require('node:path');
const solc = require('solc');

const root = path.resolve(__dirname, '../..');

function compile() {
  const source = fs.readFileSync(path.join(root, 'contracts/SnailRaceBetting.sol'), 'utf8');
  const input = {
    language: 'Solidity',
    sources: { 'SnailRaceBetting.sol': { content: source } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'shanghai',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
    }
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  for (const error of output.errors || []) console.log(error.formattedMessage);
  if ((output.errors || []).some(error => error.severity === 'error')) {
    throw new Error('Kompilacja Solidity nie powiodła się.');
  }
  const result = output.contracts['SnailRaceBetting.sol'].SnailRaceBetting;
  const artifact = { abi: result.abi, bytecode: `0x${result.evm.bytecode.object}` };
  fs.mkdirSync(path.join(root, 'backend/artifacts'), { recursive: true });
  fs.mkdirSync(path.join(root, 'frontend/src/generated'), { recursive: true });
  fs.writeFileSync(path.join(root, 'backend/artifacts/SnailRaceBetting.json'), JSON.stringify(artifact, null, 2));
  fs.writeFileSync(path.join(root, 'frontend/src/generated/abi.json'), JSON.stringify(artifact.abi, null, 2));
  console.log('Solidity 0.8.28: kontrakt skompilowany, ABI frontendu zaktualizowane.');
  return artifact;
}

module.exports = { compile, root };
if (require.main === module) compile();
