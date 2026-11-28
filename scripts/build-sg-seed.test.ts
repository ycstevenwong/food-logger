import { test } from 'node:test';
import assert from 'node:assert';
import { buildSeed } from './build-sg-seed.ts';

const HEADER = 'name,aliases,serving_g,kcal_100g,protein_100g,carbs_100g,fat_100g,source_ref';

test('buildSeed emits inserts with names, text[] aliases and escaped quotes', () => {
  const csv = [
    HEADER,
    '"Chicken rice, Hainanese",chicken rice|hainanese chicken rice,346,147,5.95,21.88,3.6,F05100133',
    "Ma'ling luncheon,ma'ling|luncheon meat,100,250,12,3,20,F00000001",
  ].join('\n');
  const sql = buildSeed(csv);
  assert.match(sql, /insert into sg_dishes \(name, aliases, serving_g, kcal_100g, protein_100g, carbs_100g, fat_100g\)/);
  assert.ok(sql.includes("'Chicken rice, Hainanese'"));
  assert.ok(sql.includes("'Ma''ling luncheon'"));
  assert.ok(sql.includes("array['chicken rice','hainanese chicken rice']::text[]"));
  assert.ok(sql.includes("array['ma''ling','luncheon meat']::text[]"));
  assert.ok(sql.includes('346, 147, 5.95, 21.88, 3.6'));
});

test('buildSeed throws with the row number on a non-numeric kcal_100g', () => {
  const csv = [HEADER, 'A,a,100,100,1,1,1,X1', 'B,b,100,abc,1,1,1,X2'].join('\n');
  assert.throws(() => buildSeed(csv), /row 2.*kcal_100g/);
});

test('buildSeed on a header-only CSV yields no insert statement', () => {
  assert.doesNotMatch(buildSeed(HEADER + '\n'), /insert into/);
});
