// La carte des fermes vues du ciel : les points qui se toucheraient n'en font qu'un, et rien ne casse sans serveur.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { knownFarmMap, refreshFarmMap, type MapFarm } from '../src/online/farms';
import { minZoom, viewAt } from '../src/render/space';
import { groupFarms } from '../src/ui/farmGroups';

const farm = (name: string, lat: number, lon: number, level = 1): MapFarm => ({ name, level, hens: 3, logo: null, lat, lon });
const WORLD = viewAt(minZoom(16 / 9));
const some = [farm('Rouen', 49.4, 1.1, 5), farm('Paris', 48.9, 2.4, 30), farm('Marseille', 43.3, 5.4, 8), farm('Tokyo', 35.7, 139.7, 2), farm('Fidji', -17.7, 179.9, 4), farm('Samoa', -17.8, -179.9, 3)];
const names = (l: ReturnType<typeof groupFarms>) => l.map((g) => g.farms.map((f) => f.name));

describe('Les fermes sur la Terre', () => {
  it('de très loin, Rouen et Paris ne font qu’un point ; de près, chaque ferme a le sien', () => {
    expect(names(groupFarms(some, WORLD, 800))).toEqual([['Paris', 'Rouen'], ['Marseille'], ['Fidji', 'Samoa'], ['Tokyo']]);
    expect(names(groupFarms(some.slice(0, 4), 1500, 800))).toEqual([['Paris'], ['Marseille'], ['Rouen'], ['Tokyo']]);
  });

  it('aucune ferme ne se perd, et les points restent écartés à toutes les hauteurs', () => {
    const many = Array.from({ length: 300 }, (_, i) => farm(`F${i}`, 42 + ((i * 37) % 90) / 10, -4 + ((i * 53) % 120) / 10, i % 40));
    let last = 0;
    for (const view of [WORLD, 30000, 12000, 5000, 1500]) {
      const g = groupFarms(many, view, 800);
      expect(g.flatMap((x) => x.farms).length).toBe(300);
      expect(new Set(g.map((x) => x.id)).size).toBe(g.length);
      expect(g.length).toBeGreaterThanOrEqual(last);
      last = g.length;
    }
  });

  it('des fermes au même endroit restent ensemble, de la plus avancée à la plus petite', () => {
    const [g] = groupFarms([farm('b', 48, 2, 3), farm('a', 48, 2, 9), farm('c', 48, 2, 3)], 1100, 800);
    expect(g.id).toBe('a');
    expect(g.farms.map((f) => f.name)).toEqual(['a', 'b', 'c']);
  });
});

describe('La carte demandée au serveur', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sans la fonction côté serveur, rien ne s’affiche et rien ne casse ; ensuite, au plus une demande toutes les trois minutes', async () => {
    const call = vi.fn(async (): Promise<Response> => new Response(JSON.stringify({ message: 'Could not find the function' }), { status: 404 }));
    vi.stubGlobal('fetch', call);
    refreshFarmMap(1_000_000);
    await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 5));
    expect(knownFarmMap()).toEqual([]);

    call.mockImplementation(async () => new Response(JSON.stringify([farm('Paris', 48.9, 2.4), { ...farm('Nulle part', 0, 0), lat: null }])));
    refreshFarmMap(1_060_000);
    expect(call).toHaveBeenCalledTimes(1);
    refreshFarmMap(1_181_000);
    await vi.waitFor(() => expect(knownFarmMap().map((f) => f.name)).toEqual(['Paris']));
    expect(call).toHaveBeenCalledTimes(2);
  });
});
