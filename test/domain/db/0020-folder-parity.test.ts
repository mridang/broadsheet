import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it } from '@jest/globals';

import { compareText } from '@/domain/shared/intl';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { DatabaseSync } from 'node:sqlite';

const FILES_A_FEED_IN_PATTERN = /UNIQUE|PRIMARY/u;

let raw: DatabaseSync;

/** A database just before the migration, with a section and a feed in it. */
beforeEach(async () => {
  raw = sqliteD1(
    ...APP_MIGRATIONS.filter(
      (file) => compareText(file, '0020_folder_parity.sql') < 0,
    ),
  ).raw;
  raw.exec(
    "INSERT INTO sections (id, user_id, name) VALUES (1, 1, 'Tech');" +
      'INSERT INTO subscriptions (id, user_id, source_id, section_id) VALUES (1, 1, 1, 1);',
  );
  raw.exec(
    await readFile(
      path.join(process.cwd(), 'migrations', '0020_folder_parity.sql'),
      'utf8',
    ),
  );
});

describe('0020_folder_parity.sql', () => {
  it('leaves existing sections and feeds with no icon, inheriting the days', () => {
    expect(
      raw.prepare('SELECT icon, auto_mark_read_days FROM sections').get(),
    ).toEqual({ icon: null, auto_mark_read_days: null });
    expect(
      raw
        .prepare('SELECT custom_icon, auto_mark_read_days FROM subscriptions')
        .get(),
    ).toEqual({ custom_icon: null, auto_mark_read_days: null });
  });

  it('files a feed in a section at most once beyond its own', () => {
    const insert = raw.prepare(
      'INSERT INTO subscription_sections (subscription_id, section_id) VALUES (1, 2)',
    );
    insert.run();
    expect(() => insert.run()).toThrow(FILES_A_FEED_IN_PATTERN);
  });
});
