// Téléchargement des vrais cours (sources publiques, gratuites, sans clé) :
// - or : gold-api.com (dollars l'once troy, en continu) ;
// - change dollar → euro : Frankfurter (taux de référence de la BCE), sinon directement la BCE ;
// - Euribor 1 an : Banque centrale européenne (moyenne mensuelle) ;
// - prix des œufs et inflation en France : Eurostat (indice des prix à la consommation harmonisé, mensuel).
// Les derniers cours sont gardés sur l'appareil : sans réseau, le jeu repart des derniers connus.
import { MARKETS } from './config/balance';
import { setRealMarkets, type RealMarkets } from './sim/realMarkets';

const CACHE_KEY = 'cocotte-markets';
const ECB = 'https://data-api.ecb.europa.eu/service/data';

async function getJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

type Obj = Record<string, unknown>;
const o = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});

/** Dernière observation d'une série SDMX de la BCE (format jsondata) : valeur et période. */
async function ecbLast(series: string): Promise<{ value: number; period: string }> {
  const j = o(await getJson(`${ECB}/${series}?lastNObservations=1&format=jsondata`));
  const ds = o((j.dataSets as unknown[])?.[0]);
  const serie = o(Object.values(o(ds.series))[0]);
  const obs = Object.values(o(serie.observations))[0] as unknown[] | undefined;
  const value = Number(obs?.[0]);
  const dims = o(o(j.structure).dimensions);
  const timeDim = o((dims.observation as unknown[] | undefined)?.[0]);
  const period = String(o((timeDim.values as unknown[] | undefined)?.[0]).id ?? '');
  if (!Number.isFinite(value)) throw new Error('série vide');
  return { value, period };
}

async function fetchGold() {
  const j = o(await getJson('https://api.gold-api.com/price/XAU'));
  const at = Date.parse(String(j.updatedAt ?? ''));
  return { goldUsdOz: Number(j.price), at: Number.isFinite(at) ? at : Date.now() };
}

async function fetchEurPerUsd() {
  try {
    const j = o(await getJson('https://api.frankfurter.dev/v1/latest?from=USD&to=EUR'));
    const v = Number(o(j.rates).EUR);
    if (Number.isFinite(v) && v > 0) return v;
  } catch {
    /* on essaie la BCE */
  }
  const { value } = await ecbLast('EXR/D.USD.EUR.SP00.A'); // dollars pour un euro
  return 1 / value;
}

async function fetchEuribor() {
  const { value, period } = await ecbLast('FM/M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA');
  return { euribor: value / 100, euriborPeriod: period };
}

/** Prix à la consommation en France (Eurostat, IPCH, nomenclature 2026) : indice des œufs et inflation sur un an. */
async function fetchPrices() {
  const j = o(
    await getJson(
      'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr?geo=FR&coicop18=CP01148&coicop18=TOTAL&unit=I25&unit=RCH_A&lastTimePeriod=1&format=JSON',
    ),
  );
  const ids = (j.id as string[]) ?? [];
  const size = (j.size as number[]) ?? [];
  const dims = o(j.dimension);
  const values = o(j.value);
  // une valeur du cube JSON-stat, la dernière période
  const pick = (want: Record<string, string>) => {
    let idx = 0;
    for (let d = 0; d < ids.length; d++) {
      const cat = o(o(o(dims[ids[d]]).category).index);
      const pos = ids[d] === 'time' ? size[d] - 1 : want[ids[d]] !== undefined ? Number(cat[want[ids[d]]]) : 0;
      idx = idx * size[d] + pos;
    }
    return Number(values[String(idx)]);
  };
  const time = o(o(o(dims.time).category).index);
  const period = Object.keys(time).sort().pop() ?? '';
  const eggIndex = pick({ unit: 'I25', coicop18: 'CP01148' });
  const eggRate = pick({ unit: 'RCH_A', coicop18: 'CP01148' });
  const total = pick({ unit: 'RCH_A', coicop18: 'TOTAL' });
  if (!Number.isFinite(eggIndex)) throw new Error('indice absent');
  return { eggIndex, eggInflation: eggRate / 100, inflation: total / 100, pricePeriod: period };
}

/** Reprend les derniers cours gardés sur l'appareil (au démarrage, avant tout réseau). */
export function loadCachedMarkets() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) setRealMarkets({ ...(JSON.parse(raw) as Partial<RealMarkets>), live: false });
  } catch {
    /* pas de stockage : valeurs de secours */
  }
}

/** Télécharge les cours du moment ; chaque source qui échoue garde sa dernière valeur. */
export async function refreshMarkets(): Promise<RealMarkets> {
  const [gold, fx, rate, prices] = await Promise.allSettled([fetchGold(), fetchEurPerUsd(), fetchEuribor(), fetchPrices()]);
  const got: Partial<RealMarkets> = {};
  if (gold.status === 'fulfilled') Object.assign(got, gold.value);
  if (fx.status === 'fulfilled') got.eurPerUsd = fx.value;
  if (rate.status === 'fulfilled') Object.assign(got, rate.value);
  if (prices.status === 'fulfilled') Object.assign(got, prices.value);
  const anyLive = gold.status === 'fulfilled' || fx.status === 'fulfilled' || rate.status === 'fulfilled' || prices.status === 'fulfilled';
  const m = setRealMarkets({ ...got, live: anyLive });
  if (anyLive) {
    try {
      const { live: _l, ...keep } = m;
      localStorage.setItem(CACHE_KEY, JSON.stringify(keep));
    } catch {
      /* stockage plein ou bloqué */
    }
  }
  return m;
}

/** Relevés réguliers pendant qu'on joue (toutes les 30 minutes). */
export function startMarketWatch(onChange: () => void) {
  const run = () =>
    void refreshMarkets()
      .then(onChange)
      .catch(() => {});
  run();
  return window.setInterval(run, MARKETS.refreshMs);
}
