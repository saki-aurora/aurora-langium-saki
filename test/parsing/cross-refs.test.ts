import { describe, expect, test } from 'vitest';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { createAuroraServices, type AuroraServices } from '../../src/language/aurora-module.js';
import type { PCM } from '../../src/language/generated/ast.js';
import { isIssues } from '../../src/language/generated/ast.js';

const moduleSource = `
module: moduleA
Issues:
a : A

Orders:
Investigations:
a(a)
`.trim();

const referencingSource = `
Issues:
a from moduleA
`.trim();

function createParse() {
    const services: AuroraServices = createAuroraServices(EmptyFileSystem).Aurora;
    const parse = parseHelper<PCM>(services);
    return { services, parse };
}

describe('Aurora cross references (in-memory)', () => {
    test('resolves module references across documents', async () => {
        const { services, parse } = createParse();

        const moduleDocument = await parse(moduleSource);
        const referencingDocument = await parse(referencingSource);

        await services.shared.workspace.DocumentBuilder.build(
            [moduleDocument, referencingDocument],
            { validation: true }
        );

        const moduleDiagnostics = moduleDocument.diagnostics ?? [];
        expect(moduleDiagnostics.length).toBe(0);

        const referencingDiagnostics = referencingDocument.diagnostics ?? [];
        expect(referencingDiagnostics.length).toBe(0);

        const modulePcm = moduleDocument.parseResult.value;
        const referencingPcm = referencingDocument.parseResult.value;

        expect(modulePcm.module?.name).toBe('moduleA');

        const issues = referencingPcm.elements.filter(isIssues);
        expect(issues.length).toBeGreaterThan(0);

        const coords = issues[0].coord;
        expect(coords.length).toBeGreaterThan(0);

        const moduleRef = coords[0].mods[0];
        expect(moduleRef).toBeDefined();
        expect(moduleRef.error).toBeUndefined();
        expect(moduleRef.ref).toBe(modulePcm.module);
    });

    test('reports diagnostics when module definition is missing', async () => {
        const { services, parse } = createParse();

        const referencingDocument = await parse(referencingSource);
        await services.shared.workspace.DocumentBuilder.build([referencingDocument], { validation: true });
        const referencingDiagnostics = referencingDocument.diagnostics ?? [];

        expect(referencingDiagnostics.length).toBeGreaterThan(0);
        expect(
            referencingDiagnostics.some(diag => diag.message.includes("Could not resolve reference") && diag.message.includes("moduleA"))
        ).toBe(true);

        const referencingPcm = referencingDocument.parseResult.value;
        const issues = referencingPcm.elements.filter(isIssues);
        expect(issues.length).toBeGreaterThan(0);

        const coords = issues[0].coord;
        expect(coords.length).toBeGreaterThan(0);

        const moduleRef = coords[0].mods[0];
        expect(moduleRef.ref).toBeUndefined();
        expect(moduleRef.error).toBeDefined();
    });
});
