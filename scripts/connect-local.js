// Remix: przelaczenie Browser Wallet na lokalny Ganache.
(async () => {
  try {
    const request = (method, params = []) => web3Provider.request({ method, params });
    const switchNetwork = () => request('wallet_switchEthereumChain', [{ chainId: '0x539' }]);
    if (BigInt(await request('eth_chainId')) !== 1337n) {
      try { await switchNetwork(); }
      catch (error) {
        if (error.code !== 4902 && error.data?.originalError?.code !== 4902) throw error;
        await request('wallet_addEthereumChain', [{
          chainId: '0x539', chainName: 'Local EVM',
          rpcUrls: ['http://127.0.0.1:8545'],
          nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }
        }]);
        await switchNetwork();
      }
    }
    const chainId = Number(BigInt(await request('eth_chainId')));
    if (chainId !== 1337) throw new Error(`Portfel nadal zwraca Chain ID ${chainId}.`);
    const organizer = '0x25475755c3EA6A4d6bB4B208F7849faD09a9F521';
    const balance = await request('eth_getBalance', [organizer, 'latest']);
    const formatEther = ethers.formatEther || ethers.utils.formatEther;
    console.log(JSON.stringify({
      chainId, connectedAccounts: await request('eth_accounts'),
      organizer, balanceLatestETH: formatEther(balance)
    }, null, 2));
  } catch (error) {
    console.error('Nie udalo sie przelaczyc sieci:', error.message);
  }
})();
