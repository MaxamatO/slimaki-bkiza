// Remix: ustaw CONTRACT_ADDRESS i wybierz konto organizatora.
const CONTRACT_ADDRESS = '0xd9145CCE52D386f254917e481eB44e9943F39138';
const SNAILS = ['Blyskawica', 'Turbo', 'Leniuszek', 'Zwinny Gieniek'];

(async () => {
  try {
    if (!ethers.isAddress && !ethers.utils) throw new Error('Brak biblioteki ethers');
    const isAddress = ethers.isAddress || ethers.utils.isAddress;
    if (!isAddress(CONTRACT_ADDRESS)) throw new Error('Uzupelnij CONTRACT_ADDRESS');

    const provider = ethers.BrowserProvider
      ? new ethers.BrowserProvider(web3Provider)
      : new ethers.providers.Web3Provider(web3Provider);
    const contract = new ethers.Contract(CONTRACT_ADDRESS, [
      'function roundCount() view returns (uint256)',
      'function organizer() view returns (address)'
    ], provider);
    const signer = await provider.getSigner();
    if ((await signer.getAddress()).toLowerCase() !== (await contract.organizer()).toLowerCase()) {
      throw new Error('Wybierz konto organizatora w Deploy & Run');
    }
    const roundId = BigInt((await contract.roundCount()).toString()) + 1n;
    const network = await provider.getNetwork();
    const utils = ethers.utils || ethers;
    const secret = utils.hexlify(utils.randomBytes(32));
    const coder = ethers.AbiCoder
      ? ethers.AbiCoder.defaultAbiCoder() : ethers.utils.defaultAbiCoder;
    const commitment = utils.keccak256(coder.encode(
      ['address', 'uint256', 'uint256', 'bytes32'],
      [CONTRACT_ADDRESS, network.chainId.toString(), roundId.toString(), secret]
    ));
    // Unikalna nazwa chroni poprzednie sekrety przed nadpisaniem.
    const path = `storage/round-${roundId}-${secret.slice(2)}.local.json`;
    await remix.call('fileManager', 'setFile', path, JSON.stringify({
      contractAddress: CONTRACT_ADDRESS,
      chainId: network.chainId.toString(),
      roundId: roundId.toString(),
      snails: SNAILS,
      secret,
      commitment
    }, null, 2));
    console.log('Sekret zapisany lokalnie w:', path);
    console.log('Parametry createRound:', JSON.stringify(SNAILS), commitment);
    console.log('Najpierw utworz runde. Zachowaj plik do pozniejszego revealAndSettle.');
  } catch (error) {
    console.error('Nie udalo sie przygotowac rundy:', error.message);
  }
})();
