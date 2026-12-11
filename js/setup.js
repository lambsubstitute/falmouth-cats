// Builds the rules-side world: terrain, houses, the walking network.
// Shared by the game and the tests.
import { MAP } from './mapdata.js';
import { buildTerrain } from './terrain.js';
import { makeNav } from './nav.js';
import { placeHouses, placeTrees, seafront, parkThings, marketStalls, parkCars } from './town.js';
import { PATHS, POND, DOCKS, RESERVED } from './sights.js';
import { solids, LM } from './solids.js';

export function setupWorld() {
  const terrain = buildTerrain(MAP, {
    paths: PATHS.filter((p) => !p.pier), piers: PATHS.filter((p) => p.pier), pond: POND, blockPolys: [DOCKS],
  });
  for (const s of solids()) terrain.block(s);
  const front = seafront(MAP, terrain, PATHS);
  const parks = parkThings(MAP, terrain);
  const market = marketStalls(terrain, LM.tree);
  const houses = placeHouses(MAP, terrain, RESERVED);
  const trees = placeTrees(MAP, terrain, RESERVED);
  const cars = parkCars(MAP, terrain, PATHS);
  const nav = makeNav(MAP, PATHS);
  return { MAP, terrain, houses, trees, nav, front, parks, market, cars };
}
