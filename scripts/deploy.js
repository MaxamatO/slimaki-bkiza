Running scripts/check-connection.js with 'default' configuration
{
  "chainId": 1,
  "networkId": "1",
  "client": "MetaMask/v13.61.0",
  "connectedAccounts": [
    "0x25475755c3ea6a4d6bb4b208f7849fad09a9f521"
  ],
  "organizer": "0x25475755c3EA6A4d6bB4B208F7849faD09a9F521",
  "blockNumber": "0x1970633",
  "blockHash": "0x69c884c40e8827ba5d819c0ea8b645fc0ddf02e953394560c4ef860fe89dcbf7",
  "balanceLatestETH": "0.0",
  "balancePendingETH": "0.0",
  "balanceAtBlockETH": "0.0"
}// Remix: skompiluj kontrakt, nastepnie uruchom skrypt z wybranym kontem i siecia.
(async () => {
  try {
    let artifact;
    for (const path of ['artifacts/SnailRaceBetting.json', 'contracts/artifacts/SnailRaceBetting.json']) {
      try { artifact = JSON.parse(await remix.call('fileManager', 'getFile', path)); break; }
      catch {}
    }
    if (!artifact) throw new Error('Najpierw skompiluj kontrakt z wlaczonym generowaniem metadanych.');
    const provider = ethers.BrowserProvider
      ? new ethers.BrowserProvider(web3Provider)
      : new ethers.providers.Web3Provider(web3Provider);
    const signer = await provider.getSigner();
    const factory = new ethers.ContractFactory(
      artifact.abi, artifact.data.bytecode.object, signer
    );
    const contract = await factory.deploy();
    if (contract.waitForDeployment) await contract.waitForDeployment();
    else await contract.deployed();
    console.log('Adres kontraktu:', contract.getAddress
      ? await contract.getAddress() : contract.address);
    console.log('Organizator:', await contract.organizer());
  } catch (error) {
    console.error('Nie udalo sie wdrozyc kontraktu:', error.message);
  }
})();
