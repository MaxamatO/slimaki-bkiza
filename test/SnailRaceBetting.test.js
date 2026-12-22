const SnailRaceBetting = artifacts.require('SnailRaceBetting');

contract('SnailRaceBetting', function (accounts) {
  const organizer = '0x25475755c3EA6A4d6bB4B208F7849faD09a9F521';
  const [player1, player2, player3] = accounts;
  const names = ['Błyskawica', 'Turbo', 'Leniuszek'];
  const secret = `0x${'7b'.padStart(64, '0')}`;
  const wrongSecret = `0x${'7c'.padStart(64, '0')}`;
  const zeroHash = `0x${'0'.repeat(64)}`;
  let race;

  async function rpc(method, params = []) {
    return new Promise((resolve, reject) => {
      web3.currentProvider.send({ jsonrpc: '2.0', id: Date.now(), method, params }, (error, response) => {
        if (error || response.error) reject(error || new Error(response.error.message));
        else resolve(response.result);
      });
    });
  }

  async function expectRevert(action, reason) {
    try {
      await action();
    } catch (error) {
      assert.include(error.message, 'revert', 'Operacja powinna zostać wycofana');
      assert.include(error.message, reason, 'Niepoprawna przyczyna wycofania');
      return;
    }
    assert.fail(`Oczekiwano wycofania: ${reason}`);
  }

  async function openRound(snails = names) {
    const id = Number(await race.roundCount()) + 1;
    const commitment = await race.getCommitment(id, secret);
    const receipt = await race.createRound(snails, commitment, { from: organizer });
    return { id, commitment, receipt };
  }

  function expectedWinner(id = 1) {
    const encoded = web3.eth.abi.encodeParameters(['bytes32', 'uint256'], [secret, String(id)]);
    return Number(BigInt(web3.utils.keccak256(encoded)) % BigInt(names.length));
  }

  before(async function () {
    // Organizator ma stały adres w kontrakcie; odblokowuje go sieć testowa.
    await rpc('evm_setAccountBalance', [organizer, web3.utils.toHex(web3.utils.toWei('10', 'ether'))]);
  });

  beforeEach(async function () {
    race = await SnailRaceBetting.new({ from: player1 });
  });

  it('ustawia organizatora, stałe i początkowe dane', async function () {
    assert.equal(await race.organizer(), organizer);
    assert.equal((await race.FEE_PERCENT()).toString(), '5');
    assert.equal((await race.REVEAL_TIMEOUT()).toString(), '600');
    assert.equal((await race.roundCount()).toString(), '0');
    const bet = await race.bets(1, player1);
    assert.equal(bet.amount.toString(), '0');
    assert.isFalse(bet.claimed);
    await expectRevert(() => race.getRound(1), 'Unknown round');
  });

  it('tworzy rundę i emituje zdarzenie z poprawnym commitmentem', async function () {
    const { commitment, receipt } = await openRound();
    const encoded = web3.eth.abi.encodeParameters(
      ['address', 'uint256', 'uint256', 'bytes32'],
      [race.address, String(await web3.eth.getChainId()), '1', secret]
    );
    assert.equal(commitment, web3.utils.keccak256(encoded));
    const round = await race.getRound(1);
    assert.equal((await race.roundCount()).toString(), '1');
    assert.equal(round.state.toString(), '1');
    assert.equal(round.commitment, commitment);
    assert.deepEqual(round.snails, names);
    assert.deepEqual(round.snailPools.map(String), ['0', '0', '0']);
    assert.equal(round.totalPool.toString(), '0');
    const event = receipt.logs.find(log => log.event === 'RoundCreated');
    assert.exists(event, 'Powinno powstać zdarzenie RoundCreated');
    assert.equal(event.args.roundId.toString(), '1');
    assert.equal(event.args.commitment, commitment);
  });

  it('sprawdza liczbę ślimaków, nazwy i pusty commitment', async function () {
    await expectRevert(() => openRound([]), 'Use 2 to 10 snails');
    await expectRevert(() => openRound(['Turbo']), 'Use 2 to 10 snails');
    await expectRevert(() => openRound(Array(11).fill('Turbo')), 'Use 2 to 10 snails');
    await expectRevert(() => openRound(['Turbo', '']), 'Invalid name');
    await expectRevert(() => openRound(['Turbo', 'A'.repeat(33)]), 'Invalid name');
    await expectRevert(() => openRound(['Turbo', 'ą'.repeat(17)]), 'Invalid name');
    await expectRevert(() => race.createRound(names, zeroHash, { from: organizer }), 'Empty commitment');
    assert.equal((await race.roundCount()).toString(), '0');
    await openRound(['A'.repeat(32), 'ą'.repeat(16)]);
    assert.equal((await race.getRound(1)).snails.length, 2);
    await race.closeRound(1, { from: organizer });
    await race.revealAndSettle(1, secret, { from: organizer });
    await openRound(Array(10).fill('Turbo'));
    assert.equal((await race.getRound(2)).snails.length, 10);
  });

  it('ogranicza zarządzanie rundą do organizatora', async function () {
    await expectRevert(() => race.createRound(names, secret, { from: player1 }), 'Only organizer');
    await openRound();
    await expectRevert(() => race.closeRound(1, { from: player1 }), 'Only organizer');
    await race.closeRound(1, { from: organizer });
    await expectRevert(() => race.revealAndSettle(1, secret, { from: player1 }), 'Only organizer');
  });

  it('zapisuje zakłady graczy, sumuje dopłaty i aktualizuje pule', async function () {
    await openRound();
    await race.placeBet(1, 0, { from: player1, value: '100' });
    const receipt = await race.placeBet(1, 0, { from: player1, value: '50' });
    await race.placeBet(1, 2, { from: player2, value: '200' });
    const bet1 = await race.bets(1, player1);
    const bet2 = await race.bets(1, player2);
    assert.equal(bet1.snailId.toString(), '0');
    assert.equal(bet1.amount.toString(), '150');
    assert.equal(bet2.snailId.toString(), '2');
    assert.equal(bet2.amount.toString(), '200');
    const round = await race.getRound(1);
    assert.equal(round.totalPool.toString(), '350');
    assert.deepEqual(round.snailPools.map(String), ['150', '0', '200']);
    const event = receipt.logs.find(log => log.event === 'BetPlaced');
    assert.exists(event, 'Powinno powstać zdarzenie BetPlaced');
    assert.equal(event.args.player, player1);
    assert.equal(event.args.amount.toString(), '50');
  });

  it('odrzuca błędne zakłady i zmianę wcześniej wybranego ślimaka', async function () {
    await expectRevert(() => race.placeBet(99, 0, { from: player1, value: '1' }), 'Betting is not open');
    await openRound();
    await expectRevert(() => race.placeBet(1, 0, { from: player1 }), 'Send a positive stake');
    await expectRevert(() => race.placeBet(1, 3, { from: player1, value: '1' }), 'Unknown snail');
    await race.placeBet(1, 0, { from: player1, value: '100' });
    await expectRevert(() => race.placeBet(1, 1, { from: player1, value: '50' }), 'Cannot change snail');
    assert.equal((await race.bets(1, player1)).amount.toString(), '100');
    assert.equal((await race.getRound(1)).totalPool.toString(), '100');
  });

  it('oblicza kursy na podstawie aktualnych pul', async function () {
    await openRound();
    assert.equal((await race.getOdds(1, 0)).toString(), '0');
    await race.placeBet(1, 0, { from: player1, value: '100' });
    await race.placeBet(1, 0, { from: player2, value: '300' });
    await race.placeBet(1, 1, { from: player3, value: '600' });
    assert.equal((await race.getOdds(1, 0)).toString(), '2375');
    assert.equal((await race.getOdds(1, 1)).toString(), '1583');
    assert.equal((await race.getOdds(1, 2)).toString(), '0');
    await expectRevert(() => race.getOdds(1, 3), 'Unknown snail');
  });

  it('zamyka zakłady i ustawia termin ujawnienia sekretu', async function () {
    await openRound();
    const receipt = await race.closeRound(1, { from: organizer });
    const block = await web3.eth.getBlock(receipt.receipt.blockNumber);
    const round = await race.getRound(1);
    assert.equal(round.state.toString(), '2');
    assert.equal(round.refundAt.toString(), String(Number(block.timestamp) + 600));
    await expectRevert(() => race.placeBet(1, 0, { from: player1, value: '1' }), 'Betting is not open');
    await expectRevert(() => race.closeRound(1, { from: organizer }), 'Round is not open');
  });

  it('sprawdza sekret, ustala zwycięzcę i oblicza prowizję oraz pulę nagród', async function () {
    await openRound();
    await race.placeBet(1, 0, { from: player1, value: '1000' });
    await race.closeRound(1, { from: organizer });
    await expectRevert(() => race.revealAndSettle(1, wrongSecret, { from: organizer }), 'Wrong secret');
    assert.equal((await race.getRound(1)).state.toString(), '2');
    const receipt = await race.revealAndSettle(1, secret, { from: organizer });
    const round = await race.getRound(1);
    assert.equal(round.state.toString(), '3');
    assert.equal(round.winner.toString(), String(expectedWinner()));
    assert.equal(round.commission.toString(), '50');
    assert.equal(round.prizePool.toString(), '950');
    const event = receipt.logs.find(log => log.event === 'RoundSettled');
    assert.exists(event, 'Powinno powstać zdarzenie RoundSettled');
    assert.equal(event.args.winner.toString(), round.winner.toString());
  });

  it('wylicza należne kwoty proporcjonalnie do stawek zwycięzców', async function () {
    await openRound();
    const winner = expectedWinner();
    const loser = (winner + 1) % names.length;
    await race.placeBet(1, winner, { from: player1, value: '100' });
    await race.placeBet(1, winner, { from: player2, value: '300' });
    await race.placeBet(1, loser, { from: player3, value: '600' });
    assert.equal((await race.getClaimable(1, player1)).toString(), '0');
    await race.closeRound(1, { from: organizer });
    await race.revealAndSettle(1, secret, { from: organizer });
    assert.equal((await race.getClaimable(1, player1)).toString(), '237');
    assert.equal((await race.getClaimable(1, player2)).toString(), '712');
    assert.equal((await race.getClaimable(1, player3)).toString(), '0');
    assert.isFalse((await race.bets(1, player1)).claimed);
  });

  it('po upływie terminu pozwala graczowi anulować rundę', async function () {
    await openRound();
    await race.placeBet(1, 0, { from: player1, value: '100' });
    await race.closeRound(1, { from: organizer });
    await expectRevert(() => race.cancelExpiredRound(1, { from: player2 }), 'Deadline not reached');
    await rpc('evm_increaseTime', [600]);
    await rpc('evm_mine');
    await expectRevert(() => race.revealAndSettle(1, secret, { from: organizer }), 'Reveal deadline passed');
    const receipt = await race.cancelExpiredRound(1, { from: player2 });
    assert.equal((await race.getRound(1)).state.toString(), '4');
    assert.equal((await race.getOdds(1, 0)).toString(), '0');
    assert.equal((await race.getClaimable(1, player1)).toString(), '100');
    assert.exists(receipt.logs.find(log => log.event === 'RoundCancelled'));
  });

  it('pilnuje kolejności operacji i zachowuje historię poprzedniej rundy', async function () {
    await openRound();
    await race.placeBet(1, 0, { from: player1, value: '100' });
    await expectRevert(() => openRound(), 'Finish current round');
    await expectRevert(() => race.revealAndSettle(1, secret, { from: organizer }), 'Close round first');
    await expectRevert(() => race.cancelExpiredRound(1), 'Round is not closed');
    await race.closeRound(1, { from: organizer });
    await expectRevert(() => openRound(), 'Finish current round');
    await race.revealAndSettle(1, secret, { from: organizer });
    await openRound();
    assert.equal((await race.roundCount()).toString(), '2');
    assert.equal((await race.getRound(1)).state.toString(), '3');
    assert.equal((await race.getRound(1)).totalPool.toString(), '100');
    assert.equal((await race.getRound(2)).state.toString(), '1');
    assert.equal((await race.getRound(2)).totalPool.toString(), '0');
    assert.equal((await race.bets(2, player1)).amount.toString(), '0');
  });
});
