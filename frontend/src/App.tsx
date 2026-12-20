import { useEffect, useState, type FormEvent } from 'react';
import { Contract, isAddress, isHexString, parseEther, type TransactionResponse } from 'ethers';
import { Snail } from './components/Snail';
import { useWallet } from './hooks/useWallet';
import { useRace } from './hooks/useRace';
import {
  abi, backupSecrets, commitment, DEFAULT_CONFIG, eth, friendlyError, isEligible,
  loadSecrets, odds, prepareSecret, saveSecret, shortAddress, STATES, type Config, type Round
} from './lib/chain';

const COLORS = ['#7147eb', '#ef9961', '#6caa91', '#d071ad', '#719cd2'];
type View = 'arena' | 'bets' | 'organizer' | 'settings';
type Notice = { kind: 'success' | 'error' | 'info'; text: string; hash?: string };

function initialConfig(): Config {
  try { return { ...DEFAULT_CONFIG, ...JSON.parse(localStorage.getItem('snailrace.config') || '{}') }; }
  catch { return DEFAULT_CONFIG; }
}

export default function App() {
  const [config, setConfig] = useState<Config>(initialConfig);
  const [view, setView] = useState<View>('arena');
  const [selectedId, setSelectedId] = useState(0);
  const [selectedSnail, setSelectedSnail] = useState<number>();
  const [stake, setStake] = useState('0.01');
  const [names, setNames] = useState('Błyskawica\nTurbo\nLeniuszek');
  const [secretInput, setSecretInput] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(Math.floor(Date.now() / 1000));
  const wallet = useWallet();
  const race = useRace(config, wallet.account);
  const round = race.rounds.find(item => item.id === selectedId) || race.rounds[0];
  const latest = race.rounds[0];
  const isOrganizer = !!wallet.account && wallet.account.toLowerCase() === race.organizer.toLowerCase();
  const rightNetwork = wallet.chainId === config.chainId;
  const canWrite = !!wallet.account && rightNetwork && !busy && race.online && !race.error;
  const selected = round?.bet.amount ? round.bet.snailId : selectedSnail;
  const now = Math.max(clock, race.chainTime);
  const expired = !!round && round.state === 2 && now >= round.refundAt;
  const canCreate = !latest || (latest.state !== 1 && latest.state !== 2);

  useEffect(() => {
    const timer = setInterval(() => setClock(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { setSelectedSnail(undefined); setSecretInput(''); }, [round?.id, config.address, config.chainId, wallet.account]);

  function report(error: unknown) { setNotice({ kind: 'error', text: friendlyError(error) }); }
  async function walletAction(action: () => Promise<void>) {
    try { await action(); } catch (error) { report(error); }
  }
  async function send(method: string, args: unknown[], value?: bigint): Promise<TransactionResponse> {
    const contract = new Contract(config.address, abi, await wallet.signer(config));
    return contract[method](...args, value === undefined ? {} : { value });
  }
  async function run(label: string, action: () => Promise<TransactionResponse>) {
    setBusy(true);
    setNotice({ kind: 'info', text: 'Potwierdź transakcję w portfelu…' });
    try {
      const tx = await action();
      setNotice({ kind: 'info', text: 'Transakcja wysłana. Czekam na potwierdzenie…', hash: tx.hash });
      await tx.wait();
      await race.refresh();
      setNotice({ kind: 'success', text: label, hash: tx.hash });
      return true;
    } catch (error) { report(error); return false; }
    finally { setBusy(false); }
  }

  async function bet(event: FormEvent) {
    event.preventDefault();
    if (!round || selected === undefined) { report(new Error('Wybierz ślimaka.')); return; }
    try {
      const amount = parseEther(stake.replace(',', '.'));
      if (amount <= 0n) throw new Error('Podaj stawkę większą od zera.');
      await run('Zakład przyjęty. Powodzenia!', () => send('placeBet', [round.id, selected], amount));
    } catch (error) { report(error); }
  }

  async function createRound(event: FormEvent) {
    event.preventDefault();
    try {
      const snails = names.split('\n').map(s => s.trim()).filter(Boolean);
      if (snails.length < 2 || snails.length > 10) throw new Error('Wpisz od 2 do 10 ślimaków, każdy w osobnym wierszu.');
      if (snails.some(s => new TextEncoder().encode(s).length > 32)) throw new Error('Nazwa ślimaka może mieć maksymalnie 32 bajty. Skróć długie nazwy.');
      const nextId = (latest?.id || 0) + 1;
      const saved = prepareSecret(config, nextId);
      const ok = await run('Runda otwarta. Gracze mogą obstawiać.', () => send('createRound', [snails, saved.commitment]));
      if (ok) { setSelectedId(0); setView('arena'); }
    } catch (error) { report(error); }
  }

  async function reveal() {
    if (!round) return;
    try {
      const saved = loadSecrets(config).find(item => item.commitment === round.commitment);
      const secret = secretInput.trim() || saved?.secret;
      if (!secret || !isHexString(secret, 32)) throw new Error('Brak sekretu. Wczytaj kopię zapasową lub wklej sekret rundy.');
      if (commitment(config, round.id, secret) !== round.commitment) throw new Error('Ten sekret nie pasuje do wybranej rundy.');
      await run('Wyścig rozstrzygnięty. Nagrody są gotowe do odbioru.', () => send('revealAndSettle', [round.id, secret]));
    } catch (error) { report(error); }
  }

  async function importBackup(file?: File) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.contractAddress?.toLowerCase() !== config.address.toLowerCase() || data.chainId !== config.chainId || !Array.isArray(data.secrets)) {
        throw new Error('Kopia dotyczy innego kontraktu lub innej sieci.');
      }
      for (const record of data.secrets) {
        if (!Number.isSafeInteger(record.roundId) || record.roundId < 1 || !isHexString(record.secret, 32)
          || commitment(config, record.roundId, record.secret) !== record.commitment) throw new Error('Kopia zawiera niepoprawne dane.');
      }
      for (const record of data.secrets) saveSecret(config, record);
      setNotice({ kind: 'success', text: 'Sekrety wczytane. Możesz rozstrzygnąć rundę.' });
    } catch (error) { report(error); }
  }

  const connectButton = (label = 'Połącz portfel') => <button className="button primary" disabled={busy}
    onClick={() => void walletAction(wallet.connect)}>{label} <span aria-hidden="true">↗</span></button>;
  const claimButton = (item: Round) => <button className="button primary" disabled={!canWrite || !isEligible(item)}
    onClick={() => void run('Środki odebrane.', () => send('claim', [item.id]))}>
    {item.state === 4 ? 'Odbierz zwrot' : 'Odbierz środki'} <span aria-hidden="true">↗</span>
  </button>;

  return <>
    <header className="site-header"><div className="header-inner">
      <a href="#" className="brand" onClick={e => { e.preventDefault(); setView('arena'); }}>
        <span className="brand-icon"><Snail /></span><span>ślimak<span className="brand-light">race</span><small>WIRTUALNE WYŚCIGI</small></span>
      </a>
      <nav aria-label="Nawigacja główna">{([
        ['arena', 'Arena'], ['bets', 'Moje zakłady'], ['organizer', 'Organizator']
      ] as const).map(([id, label]) => <button key={id} className={view === id ? 'nav-item active' : 'nav-item'}
        aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>{label}</button>)}</nav>
      <div className="wallet-area">
        <span className={`network-dot ${race.online ? 'online' : ''}`} title={race.online ? 'Sieć dostępna' : 'Brak połączenia'} />
        {wallet.account ? <button className="button wallet" title={wallet.account} onClick={() => setView('settings')}>
          <span className="account-dot" />{shortAddress(wallet.account)}</button> : connectButton()}
      </div>
    </div></header>

    <main className="page">
      <div className="page-top"><span className="eyebrow"><span className="tiny-dot" /> {config.chainName} · ETH testowe</span>
        <button className="text-button" onClick={() => setView('settings')}>Ustawienia połączenia <span aria-hidden="true">↗</span></button></div>

      {notice && <div role={notice.kind === 'error' ? 'alert' : 'status'} className={`notice ${notice.kind}`}>
        <div><strong>{notice.text}</strong>{notice.hash && <small className="transaction-hash">Transakcja: {notice.hash}</small>}</div>
        <button aria-label="Zamknij komunikat" onClick={() => setNotice(undefined)}>×</button>
      </div>}
      {wallet.account && !rightNetwork && <div role="alert" className="notice error"><span>Portfel jest w innej sieci. Wybierz {config.chainName} (Chain ID {config.chainId}).</span>
        <button className="button small" onClick={() => void walletAction(() => wallet.switchNetwork(config))}>Zmień sieć</button></div>}
      {race.error && <div role="alert" className="notice error"><span>{race.error}</span><button className="text-button" onClick={() => setView('settings')}>Sprawdź połączenie</button></div>}

      {view === 'arena' && <>
        <section className="hero"><div><span className="eyebrow muted">ZNAJDŹ SWOJEGO FAWORYTA</span>
          <h1>Małe ślimaki.<br /><span>Wielki wyścig.</span></h1>
          <p>Wybierz zawodnika, postaw testowe ETH<br className="desktop-break" /> i odbierz wygraną prosto do portfela.</p>
        </div><div className="hero-art"><div className="hero-orbit" /><Snail className="hero-snail" /><span className="hero-tag">W swoim tempie. Do mety.</span></div></section>

        {!config.address && <div className="notice info"><span>Połącz aplikację z wdrożonym kontraktem, aby zobaczyć rundy.</span>
          <button className="text-button" onClick={() => setView('settings')}>Skonfiguruj połączenie ↗</button></div>}

        <div className="section-title"><div className="title-row"><h2>{round ? `Runda #${round.id}` : 'Arena wyścigów'}</h2>
          {round && <span className={`badge state-${round.state}`}>{STATES[round.state]}</span>}</div>
          <button className="text-button" disabled={race.loading} onClick={() => void race.refresh()}>{race.loading ? 'Odświeżam…' : 'Odśwież ↻'}</button></div>

        <div className="stats-grid">
          <Stat label="PULA RUNDY" value={round ? `${eth(round.totalPool)} ETH` : '— ETH'} note="Suma wszystkich zakładów" />
          <Stat label="DLA GRACZY" value={round ? `${eth(round.state === 4 ? round.totalPool : round.totalPool - round.totalPool * 5n / 100n)} ETH` : '— ETH'} note={round?.state === 4 ? 'Pełny zwrot po anulowaniu' : 'Pula po odjęciu prowizji'} />
          <Stat label="PROWIZJA" value="5%" note="Pobierana po rozstrzygnięciu" />
        </div>

        {round ? <div className="arena-grid"><section className="race-panel">
          <div className="panel-heading"><h3>Zawodnicy</h3><span>{round.snails.length} ślimaki na starcie</span></div>
          {round.state === 3 && <div className="result-banner"><span className="result-symbol">✦</span><div><strong>Wygrywa {round.snails[round.winner]}!</strong>
            <p>{round.snailPools[round.winner] === 0n ? 'Nikt nie obstawił zwycięzcy. Gracze odbierają wpłaty pomniejszone o prowizję.' : 'Nagrody czekają na graczy, którzy wybrali zwycięzcę.'}</p></div></div>}
          {round.state === 2 && <div className="inline-note">{expired ? 'Minął termin ujawnienia sekretu. Rundę można anulować.' : 'Zakłady zamknięte. Czekamy na wynik od organizatora.'}</div>}
          {round.state === 4 && <div className="inline-note">Runda anulowana. Każdy gracz może odebrać pełną stawkę.</div>}
          <div className="snail-grid">{round.snails.map((name, index) => {
            const chosen = selected === index;
            const winner = round.state === 3 && round.winner === index;
            const disabled = round.state !== 1 || (!!round.bet.amount && round.bet.snailId !== index);
            return <button key={index} className={`snail-card ${chosen ? 'selected' : ''} ${winner ? 'winner' : ''}`}
              disabled={disabled || busy} aria-pressed={chosen} aria-label={`Wybierz ślimaka ${name}`} onClick={() => setSelectedSnail(index)}>
              <span className="snail-number">ZAWODNIK {String(index + 1).padStart(2, '0')}</span>
              {winner && <span className="winner-tag">ZWYCIĘZCA</span>}
              <Snail color={COLORS[index % COLORS.length]} className="card-snail" />
              <h4>{name}</h4><div className="snail-details"><span>Kurs <strong>{odds(round, index)}</strong></span><span>{eth(round.snailPools[index])} ETH</span></div>
              <div className="pool-bar"><span style={{ width: `${round.totalPool ? Number(round.snailPools[index] * 100n / round.totalPool) : 0}%`, background: COLORS[index % COLORS.length] }} /></div>
              <span className="selection-label">{chosen ? '✓ Twój wybór' : round.state === 1 ? 'Wybierz ślimaka' : winner ? 'Pierwszy na mecie' : 'Zakłady zakończone'}</span>
            </button>;
          })}</div>
          <p className="panel-footnote">Kurs jest orientacyjny i zmienia się wraz z pulą. Ostateczna wypłata zależy od stawek przy zamknięciu zakładów.</p>
        </section><aside className="bet-panel"><span className="eyebrow muted">TWÓJ TYP</span><h3>Postaw na swojego.</h3>
          {round.bet.amount > 0n && <div className="my-bet"><span>Twój zakład</span><strong>{round.snails[round.bet.snailId]}</strong><span>{eth(round.bet.amount, 8)} ETH · {round.bet.claimed ? 'odebrany' : 'zapisany'}</span></div>}
          {round.state === 1 ? <form onSubmit={e => void bet(e)}>
            <label htmlFor="stake">Stawka w ETH</label><div className="amount-input"><input id="stake" inputMode="decimal" value={stake} onChange={e => setStake(e.target.value)} placeholder="0.01" required /><span>ETH</span></div>
            <div className="bet-summary"><span>Wybrany ślimak</span><strong>{selected === undefined ? 'Wybierz zawodnika' : round.snails[selected]}</strong></div>
            {wallet.account ? <button className="button primary full" type="submit" disabled={!canWrite || selected === undefined}>{busy ? 'Trwa transakcja…' : round.bet.amount ? 'Zwiększ stawkę' : 'Obstaw ślimaka'} <span aria-hidden="true">↗</span></button> : connectButton('Połącz i obstaw')}
            <p className="fine-print">Jeden ślimak na portfel w rundzie. Złożonego zakładu nie można wycofać.</p>
          </form> : <div className="claim-block"><span>Do odebrania</span><strong className="claim-value">{eth(round.claimable, 8)} ETH</strong>
            {wallet.account ? claimButton(round) : connectButton('Połącz portfel')}
            <p className="fine-print">{round.bet.claimed ? 'Środki z tej rundy zostały już odebrane.' : 'Wygrane i zwroty odbierasz samodzielnie na swój portfel.'}</p></div>}
          <div className="trust-note"><span aria-hidden="true">◇</span> Wpłaty i wypłaty rozlicza kontrakt.</div>
        </aside></div> : <section className="empty-state"><Snail /><h3>{race.loading ? 'Wczytuję arenę…' : 'Pierwszy wyścig jeszcze przed nami.'}</h3>
          <p>{config.address ? 'Organizator może już przygotować ślimaki i otworzyć rundę.' : 'Zacznij od ustawienia połączenia z kontraktem.'}</p>
          <button className="button primary" onClick={() => setView(config.address ? 'organizer' : 'settings')}>{config.address ? 'Panel organizatora' : 'Ustaw połączenie'} ↗</button></section>}
        <div className="how-it-works">{['Połącz portfel', 'Wybierz ślimaka i stawkę', 'Odbierz swoją wygraną'].map((text, i) => <div key={text}><span>0{i + 1}</span><p>{text}</p></div>)}</div>
      </>}

      {view === 'bets' && <section><PageTitle eyebrow="TWOJE RUNDY" title="Zakłady i wygrane" description="Historia rund oraz środki gotowe do odebrania." />
        {!wallet.account && <div className="notice info"><span>Połącz portfel, aby zobaczyć swoje stawki.</span>{connectButton()}</div>}
        {race.rounds.length ? <div className="history-list">{race.rounds.map(item => <article className="history-card" key={item.id}>
          <div><span className="eyebrow muted">RUNDA #{item.id}</span><h3>{item.state === 3 ? `Wygrywa ${item.snails[item.winner]}` : STATES[item.state]}</h3><span className={`badge state-${item.state}`}>{STATES[item.state]}</span></div>
          <div><small>Twój zakład</small><strong>{item.bet.amount ? `${item.snails[item.bet.snailId]} · ${eth(item.bet.amount, 8)} ETH` : 'Brak zakładu'}</strong></div>
          <div><small>Do odebrania</small><strong>{item.bet.claimed ? 'Odebrane ✓' : `${eth(item.claimable, 8)} ETH`}</strong></div>
          <div className="history-actions">{isEligible(item) && claimButton(item)}<button className="button secondary" onClick={() => { setSelectedId(item.id); setView('arena'); }}>Zobacz rundę</button></div>
        </article>)}</div> : <div className="empty-state compact"><p>Historia pojawi się po utworzeniu pierwszej rundy.</p></div>}
      </section>}

      {view === 'organizer' && <section><PageTitle eyebrow="ZA KULISAMI" title="Panel organizatora" description="Przygotuj rundę, zamknij obstawianie i ogłoś wynik." />
        {!wallet.account ? <div className="empty-state compact"><p>Połącz portfel organizatora.</p>{connectButton()}</div>
          : !isOrganizer ? <div className="notice info"><span>{race.organizer ? `Organizatorem jest ${race.organizer}. Wybierz to konto w portfelu.` : 'Najpierw skonfiguruj połączenie z wdrożonym kontraktem.'}</span></div>
          : <div className="organizer-grid"><section className="form-card"><h3>Nowy wyścig</h3><p className="muted">Każda runda otrzymuje własny sekret i zapisane wcześniej zobowiązanie.</p>
            <form onSubmit={e => void createRound(e)}><label htmlFor="snail-names">Ślimaki — po jednym w wierszu</label><textarea id="snail-names" rows={5} value={names} onChange={e => setNames(e.target.value)} required />
              <p className="fine-print">Od 2 do 10 zawodników. Sekret zapisze się lokalnie w tej przeglądarce przed wysłaniem transakcji.</p>
              <button type="submit" className="button primary full" disabled={!canWrite || !canCreate}>{busy ? 'Trwa transakcja…' : 'Utwórz i otwórz rundę'} ↗</button>
              {!canCreate && <p className="fine-print">Najpierw zakończ bieżącą rundę.</p>}
            </form><div className="backup-tools"><button className="text-button" onClick={() => { try { backupSecrets(config); } catch (e) { report(e); } }}>Pobierz kopię sekretów ↓</button>
              <label className="text-button file-label">Wczytaj kopię ↑<input type="file" accept="application/json,.json" onChange={e => { void importBackup(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
            <p className="fine-print">Zachowaj kopię przed zamknięciem rundy. Usunięcie danych przeglądarki usuwa lokalny sekret.</p>
          </section><section className="form-card"><h3>{round ? `Obsługa rundy #${round.id}` : 'Obsługa rundy'}</h3>
            {race.rounds.length > 0 && <><label htmlFor="organizer-round">Wybierz rundę</label><select id="organizer-round" value={round?.id || ''} onChange={e => setSelectedId(Number(e.target.value))}>{race.rounds.map(item => <option value={item.id} key={item.id}>Runda #{item.id} · {STATES[item.state]}</option>)}</select></>}
            {round ? <div className="organizer-actions"><span className={`badge state-${round.state}`}>{STATES[round.state]}</span>
              {round.state === 1 && <><p>Zakłady trwają, dopóki nie zamkniesz rundy.</p><button className="button primary full" disabled={!canWrite} onClick={() => void run('Zakłady zamknięte. Ujawnij sekret w ciągu 10 minut.', () => send('closeRound', [round.id]))}>Zamknij zakłady</button></>}
              {round.state === 2 && <><p>{expired ? 'Termin ujawnienia minął. Dostępne są pełne zwroty po anulowaniu.' : `Czas na ujawnienie: ${Math.max(0, Math.ceil((round.refundAt - now) / 60))} min.`}</p>
                <label htmlFor="secret">Sekret (opcjonalnie, jeśli brakuje lokalnego zapisu)</label><input id="secret" type="password" autoComplete="off" value={secretInput} onChange={e => setSecretInput(e.target.value)} placeholder="0x… lub użyj zapisanego sekretu" />
                <button className="button primary full" disabled={!canWrite || expired} onClick={() => void reveal()}>Ujawnij sekret i rozstrzygnij</button></>}
              {round.state === 3 && <><p>Zwycięzca: <strong>{round.snails[round.winner]}</strong></p><p>Prowizja: {eth(round.commission, 8)} ETH</p><button className="button primary full" disabled={!canWrite || round.commissionClaimed} onClick={() => void run('Prowizja odebrana.', () => send('claimCommission', [round.id]))}>{round.commissionClaimed ? 'Prowizja odebrana ✓' : 'Odbierz prowizję'}</button></>}
              {round.state === 4 && <p>Runda anulowana. Gracze mogą odbierać pełne wpłaty.</p>}
            </div> : <p className="muted">Utwórz pierwszą rundę, aby rozpocząć.</p>}
          </section></div>}
      </section>}

      {view === 'settings' && <section><PageTitle eyebrow="POŁĄCZENIE" title="Sieć i kontrakt" description="Portfel, interfejs i Remix muszą korzystać z tej samej sieci." />
        <Settings config={config} onSave={next => { localStorage.setItem('snailrace.config', JSON.stringify(next)); setConfig(next); setNotice({ kind: 'success', text: 'Połączenie zapisane.' }); }} onError={report} />
      </section>}

      {round && expired && view !== 'settings' && <div className="notice info refund-notice"><span>Organizator nie ujawnił sekretu rundy #{round.id}. Każdy gracz może uruchomić pełne zwroty.</span>
        <button className="button secondary" disabled={!canWrite} onClick={() => void run('Runda anulowana. Gracze mogą odbierać stawki.', () => send('cancelExpiredRound', [round.id]))}>Anuluj rundę i odblokuj zwroty</button></div>}
    </main>
    <footer className="site-footer"><span>ślimakrace <span className="muted">· Projekt laboratoryjny</span></span>
      <span>{wallet.account && race.balance !== undefined ? `${eth(race.balance)} ETH w portfelu` : 'Solidity · EVM'}</span>
      <span className="muted">Spokojnie. To tylko testowe ETH.</span></footer>
  </>;
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="stat"><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}
function PageTitle({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="page-title"><span className="eyebrow muted">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>;
}
function Settings({ config, onSave, onError }: { config: Config; onSave: (c: Config) => void; onError: (e: unknown) => void }) {
  const [draft, setDraft] = useState(config);
  useEffect(() => setDraft(config), [config]);
  function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const parsed = new URL(draft.rpcUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('RPC musi używać http lub https.');
      if (!Number.isSafeInteger(draft.chainId) || draft.chainId <= 0) throw new Error('Podaj poprawny Chain ID.');
      if (!isAddress(draft.address)) throw new Error('Podaj poprawny adres kontraktu EVM.');
      if (!draft.chainName.trim()) throw new Error('Podaj nazwę sieci.');
      onSave({ ...draft, address: draft.address.trim(), rpcUrl: draft.rpcUrl.trim() });
    } catch (error) { onError(error); }
  }
  return <div className="settings-grid"><form className="form-card" onSubmit={submit}>
    <label htmlFor="rpc">Adres RPC</label><input id="rpc" value={draft.rpcUrl} onChange={e => setDraft({ ...draft, rpcUrl: e.target.value })} required />
    <div className="two-fields"><div><label htmlFor="chain-name">Nazwa sieci</label><input id="chain-name" value={draft.chainName} onChange={e => setDraft({ ...draft, chainName: e.target.value })} required /></div>
      <div><label htmlFor="chain-id">Chain ID</label><input id="chain-id" type="number" min="1" value={draft.chainId} onChange={e => setDraft({ ...draft, chainId: Number(e.target.value) })} required /></div></div>
    <label htmlFor="contract-address">Adres kontraktu</label><input id="contract-address" value={draft.address} onChange={e => setDraft({ ...draft, address: e.target.value })} placeholder="0x…" required spellCheck={false} />
    <button className="button primary full" type="submit">Zapisz połączenie ↗</button>
  </form><div className="setup-note"><h3>Połączenie z kontraktem</h3><ol><li>Wybierz lokalną sieć w swoim MetaMask.</li><li>Wdróż kontrakt <code>SnailRaceBetting</code> w Remix na tej samej sieci.</li><li>Wpisz adres kontraktu, zapisz ustawienia i połącz portfel.</li></ol><p>Konfiguracja zapisuje się w tej przeglądarce. Klucz prywatny zostaje w portfelu.</p></div></div>;
}
