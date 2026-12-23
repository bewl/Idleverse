import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { SPACE_NAME } from '@/game/words';

const RETIRED = [
  /\bISK\b/, /\b[Cc]orps?\b/, /\b[Dd]atacores?\b/, /\b([Hh]igh|[Ll]ow|[Nn]ull)[- ]?[Ss]ec(urity)?\b/, /\bT[12]\b/, /\bTech (I|II|1|2)\b/, /\bBP[CO]\b/, /\bPOS\b/,
  /\b(Concordat|Covenant|Syndicate|New Aether|Forge world)\b/, /\b(Arkonite|Crokitite|Isorium|Noxium|Zyridium|Megacite|Morphite|Zydrine)\b/i,
  /\b(Mining Laser|Shield Extender|Warp Scrambler|Cargo Scanner|Scan Pinpointing|Tracking Computer|Cargo Expander)\b/i, /\b([Dd]ata|[Rr]elic|[Cc]ombat) sites?\b/,
  /\b(Astrometrics|Astrogeology|Ladar|Spaceship Command|CPU Management)\b/, /\bDPS\b/, /\bDoctrine\b/, /\bmining barges?\b/i,
];

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'dev' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function shownText(path: string): string[] {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const literal = ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node);
    if (literal && !ts.isImportDeclaration(node.parent) && /[A-Z ]/.test(node.text)) found.push(node.text.replace(/\s+/g, ' ').trim());
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('displayed words', () => {
  it('never shows a retired word', () => {
    const slips = sourceFiles(join(process.cwd(), 'src')).flatMap(path => shownText(path).filter(text => RETIRED.some(word => word.test(text))).map(text => `${path}: ${text}`));
    expect(slips).toEqual([]);
  }, 60_000);

  it('writes money and space levels in the shared words', () => {
    expect(formatCredits(1_500)).toBe('1.5K mk');
    expect(Object.values(SPACE_NAME)).toEqual(['Lit space', 'Dim space', 'Dark space']);
  });
});
