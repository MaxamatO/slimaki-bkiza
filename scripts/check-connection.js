// Remix: odczyt polaczenia Browser Wallet, bez wysylania transakcji.
(async () => {
  let provider;
  try {
    provider = ethers.BrowserProvider
      ? new ethers.BrowserProvider(web3Provider)
      : new ethers.providers.Web3Provider(web3Provider);
    const organizer = '0x25475755c3EA6A4d6bB4B208F7849faD09a9F521';
    const formatEther = ethers.formatEther || ethers.utils.formatEther;
    const rpcValue = value => typeof value === 'bigint' ? `0x${value.toString(16)}` : value;
    async function read(method, params = []) {
      try { return await provider.send(method, params.map(rpcValue)); }
      catch (error) { return { error: error.shortMessage || error.message }; }
    }
    const chainId = await read('eth_chainId');
    const block = await read('eth_getBlockByNumber', ['latest', false]);
    const [accounts, networkId, client, latest, pending, atBlock] = await Promise.all([
      read('eth_accounts'), read('net_version'), read('web3_clientVersion'),
      read('eth_getBalance', [organizer, 'latest']),
      read('eth_getBalance', [organizer, 'pending']),
      block.number != null ? read('eth_getBalance', [organizer, block.number]) : Promise.resolve(null)
    ]);
    const balance = value => typeof value === 'string' || typeof value === 'bigint' ? formatEther(value) : value;
    console.log(JSON.stringify({
      chainId: typeof chainId === 'string' || typeof chainId === 'bigint' ? Number(BigInt(chainId)) : chainId,
      networkId, client, connectedAccounts: accounts, organizer,
      blockNumber: rpcValue(block.number), blockHash: block.hash, blockError: block.error,
      balanceLatestETH: balance(latest),
      balancePendingETH: balance(pending),
      balanceAtBlockETH: balance(atBlock)
    }, (_, value) => typeof value === 'bigint' ? value.toString() : value, 2));
  } catch (error) {
    console.error('Nie udalo sie odczytac polaczenia:', error.message);
  } finally { if (provider?.destroy) provider.destroy(); }
})();
