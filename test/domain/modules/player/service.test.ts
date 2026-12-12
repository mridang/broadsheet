import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import {
  EMPTY_PLAYER,
  PlayerRepository,
  PlayerService,
} from '@/domain/modules/player';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let player: PlayerService;

beforeEach(() => {
  player = new PlayerService(
    new PlayerRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1)),
  );
});

const state = {
  rate: 1.25,
  current: { article_id: 3, position: 40 },
  queue: [4, 5],
  history: [2, 1],
};

describe('PlayerService', () => {
  it('gives the empty player to someone who never listened', async () => {
    expect(await player.get(1)).toEqual(EMPTY_PLAYER);
  });

  it('saves a player and reads it back for that person only', async () => {
    await player.put(1, state);
    expect(await player.get(1)).toEqual(state);
    expect(await player.get(2)).toEqual(EMPTY_PLAYER);
  });

  it('clears a player once, and says when there was none', async () => {
    await player.put(1, state);
    expect([await player.clear(1), await player.clear(1)]).toEqual([
      true,
      false,
    ]);
    expect(await player.get(1)).toEqual(EMPTY_PLAYER);
  });
});
