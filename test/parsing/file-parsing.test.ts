import { describe, expect, test } from 'vitest';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { URI } from 'vscode-uri';
import { createAuroraServices } from '../../src/language/aurora-module.js';
import type { AuroraServices } from '../../src/language/aurora-module.js';
import { parseFromText } from '../../src/extension/src/parser/parser.js';
import { NodeFileSystem } from 'langium/node';
import { isIssues } from '../../src/language/generated/ast.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const fixturesRoot = path.resolve(repoRoot, 'test/fixtures');

async function parseFixture(services: AuroraServices, fixtureName: string) {
    const absolutePath = path.resolve(fixturesRoot, fixtureName);
    const contents = await fs.readFile(absolutePath, 'utf-8'); 
    const fileUri = URI.file(absolutePath);
    const pcm = await parseFromText(services, contents, fileUri as any);
    return { pcm, fileUri };
}

describe('Single file parsing', () => {
    test('Parse-3.aurora parses without diagnostics', async () => {
        const services = createAuroraServices(NodeFileSystem).Aurora;
        const { pcm } = await parseFixture(services, 'Parse-3.aurora');

        const diagnostics = pcm.$document?.diagnostics ?? [];
        expect(diagnostics.length).toBe(0);
        expect(pcm.module?.name).toBe('moduleA');

        const moduleElements = pcm.module?.elements ?? [];
        const issueNames = moduleElements
            .filter(element => element.$type === 'Issues')
            .flatMap(issues => (issues as any).coord ?? [])
            .map((coord: any) => coord.name);

        expect(issueNames).toContain('a');
    });

    test('Parse-4.aurora resolves module reference from Parse-3.aurora', async () => {
        const services = createAuroraServices(NodeFileSystem).Aurora;

        const { pcm: moduleDocument } = await parseFixture(services, 'Parse-3.aurora');
        const moduleDiagnostics = moduleDocument.$document?.diagnostics ?? [];
        expect(moduleDiagnostics.length).toBe(0);

        const { pcm: referencingDocument } = await parseFixture(services, 'Parse-4.aurora');
        const referencingDiagnostics = referencingDocument.$document?.diagnostics ?? [];
        expect(referencingDiagnostics.length).toBe(0);

        const issues = referencingDocument.elements.filter(isIssues);
        expect(issues.length).toBeGreaterThan(0);

        const coords = issues[0].coord;
        expect(coords.length).toBeGreaterThan(0);

        const mods = coords[0].mods;
        expect(mods.length).toBeGreaterThan(0);
        const moduleRef = mods[0];

        expect(moduleRef.error).toBeUndefined();
        expect(moduleRef.ref?.name).toBe('moduleA');
        expect(moduleDocument.module).toBeDefined();
        expect(moduleRef.ref).toBe(moduleDocument.module);
    });
});
