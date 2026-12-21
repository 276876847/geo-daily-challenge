import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COUNTRIES } from '../src/data/countries';

const WORLD_NAME_BY_ID: Record<string, string> = {
  '156': 'China',
  '392': 'Japan',
  '410': 'South Korea',
  '356': 'India',
  '360': 'Indonesia',
  '764': 'Thailand',
  '704': 'Vietnam',
  '458': 'Malaysia',
  '608': 'Philippines',
  '496': 'Mongolia',
  '398': 'Kazakhstan',
  '682': 'Saudi Arabia',
  '364': 'Iran',
  '792': 'Turkey',
  '784': 'United Arab Emirates',
  '586': 'Pakistan',
  '050': 'Bangladesh',
  '826': 'United Kingdom',
  '250': 'France',
  '276': 'Germany',
  '380': 'Italy',
  '724': 'Spain',
  '620': 'Portugal',
  '528': 'Netherlands',
  '756': 'Switzerland',
  '752': 'Sweden',
  '578': 'Norway',
  '246': 'Finland',
  '616': 'Poland',
  '804': 'Ukraine',
  '300': 'Greece',
  '352': 'Iceland',
  '372': 'Ireland',
  '056': 'Belgium',
  '040': 'Austria',
  '203': 'Czechia',
  '643': 'Russia',
  '818': 'Egypt',
  '710': 'South Africa',
  '566': 'Nigeria',
  '404': 'Kenya',
  '504': 'Morocco',
  '231': 'Ethiopia',
  '834': 'Tanzania',
  '012': 'Algeria',
  '450': 'Madagascar',
  '288': 'Ghana',
  '840': 'United States of America',
  '124': 'Canada',
  '484': 'Mexico',
  '192': 'Cuba',
  '076': 'Brazil',
  '032': 'Argentina',
  '152': 'Chile',
  '604': 'Peru',
  '170': 'Colombia',
  '068': 'Bolivia',
  '036': 'Australia',
  '554': 'New Zealand',
  '242': 'Fiji',
};

interface WorldGeometry {
  id?: string;
  properties: { name: string };
}

const world = JSON.parse(
  readFileSync(
    new URL('../node_modules/world-atlas/countries-110m.json', import.meta.url),
    'utf8',
  ),
) as { objects: { countries: { geometries: WorldGeometry[] } } };

const worldNameById = new Map<string, string>();
for (const g of world.objects.countries.geometries) {
  if (g.id !== undefined) worldNameById.set(String(g.id), g.properties.name);
}

describe('题库 countries.ts', () => {
  it('总数恰好 60 条，且无重复 id / alpha2 / 中文名 / 首都', () => {
    expect(COUNTRIES).toHaveLength(60);
    expect(new Set(COUNTRIES.map((c) => c.id)).size).toBe(60);
    expect(new Set(COUNTRIES.map((c) => c.alpha2)).size).toBe(60);
    expect(new Set(COUNTRIES.map((c) => c.nameZh)).size).toBe(60);
    expect(new Set(COUNTRIES.map((c) => c.capitalZh)).size).toBe(60);
  });

  it('大洲覆盖满足要求（亚洲≥15、欧洲≥15、非洲≥10、美洲≥10、大洋洲≥3）', () => {
    const count = (continents: string[]) =>
      COUNTRIES.filter((c) => continents.includes(c.continentZh)).length;
    expect(count(['亚洲'])).toBeGreaterThanOrEqual(15);
    expect(count(['欧洲'])).toBeGreaterThanOrEqual(15);
    expect(count(['非洲'])).toBeGreaterThanOrEqual(10);
    expect(count(['北美洲', '南美洲'])).toBeGreaterThanOrEqual(10);
    expect(count(['大洋洲'])).toBeGreaterThanOrEqual(3);
    const allowed = new Set(['亚洲', '欧洲', '非洲', '北美洲', '南美洲', '大洋洲']);
    for (const c of COUNTRIES) {
      expect(allowed.has(c.continentZh)).toBe(true);
    }
  });

  it('每条字段非空、格式正确，知识点 20–60 字', () => {
    for (const c of COUNTRIES) {
      for (const value of [c.id, c.alpha2, c.nameZh, c.capitalZh, c.continentZh, c.factZh]) {
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
        expect(value).toBe(value.trim());
      }
      expect(c.id).toMatch(/^\d{3}$/);
      expect(c.alpha2).toMatch(/^[A-Z]{2}$/);
      const factLength = [...c.factZh].length;
      expect(factLength, `${c.nameZh} 知识点字数`).toBeGreaterThanOrEqual(20);
      expect(factLength, `${c.nameZh} 知识点字数`).toBeLessThanOrEqual(60);
    }
  });

  it('每个 id 均存在于 countries-110m.json 且与对应国家 properties.name 一致', () => {
    for (const c of COUNTRIES) {
      expect(worldNameById.has(c.id), `${c.nameZh}(${c.id}) 不在 world-atlas 中`).toBe(true);
      expect(worldNameById.get(c.id), `${c.nameZh}(${c.id}) 名称不匹配`).toBe(
        WORLD_NAME_BY_ID[c.id],
      );
    }
  });

  it('每个 alpha2 都有对应的 flag-icons 离线 SVG 文件', () => {
    for (const c of COUNTRIES) {
      const flagPath = new URL(
        `../node_modules/flag-icons/flags/4x3/${c.alpha2.toLowerCase()}.svg`,
        import.meta.url,
      );
      expect(existsSync(flagPath), `${c.nameZh} 缺少国旗 ${c.alpha2}`).toBe(true);
    }
  });
});
