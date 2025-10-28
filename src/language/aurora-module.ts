import { inject, Module } from 'langium';
import {
    createDefaultModule,
    createDefaultSharedModule,
    type DefaultSharedModuleContext,
    type LangiumServices,
    type LangiumSharedServices,
    type PartialLangiumServices
} from 'langium/lsp';
import { AuroraGeneratedModule, AuroraGeneratedSharedModule } from './generated/module.js';
import { AuroraValidator, registerValidationChecks } from './aurora-validator.js';
import { AuroraScopeComputation, AuroraScopeProvider } from './aurora-scope.js';
import { AuroraDiagramGenerator } from './aurora-diagram-generator.js';
import { SprottyDefaultModule, SprottySharedModule } from 'langium-sprotty';
import type { LangiumSprottyServices } from 'langium-sprotty';
import { DefaultElementFilter, ElkFactory, ElkLayoutEngine, type IElementFilter, type ILayoutConfigurator } from 'sprotty-elk';
import ElkConstructor from 'elkjs/lib/elk.bundled.js';
import { CustomHoverProvider } from './hover-provider.js';
import { AuroraCommandHandler } from './aurora-commands.js';
import { AuroraLayoutConfigurator } from '../../shared/utils.js';

export type AuroraAddedServices = {
    validation: {
        AuroraValidator: AuroraValidator
    },
    layout: {
        ElkFactory: ElkFactory
        ElementFilter: IElementFilter
        LayoutConfigurator: ILayoutConfigurator
    }
}

export type AuroraServices = LangiumServices & AuroraAddedServices;

const auroraModule = {
    diagram: {
        DiagramGenerator: (services: LangiumServices) => new AuroraDiagramGenerator(services as unknown as LangiumSprottyServices),
        ModelLayoutEngine: (services: LangiumServices) => {
            const layout = (services as unknown as AuroraServices).layout;
            return new ElkLayoutEngine(
                layout.ElkFactory,
                layout.ElementFilter,
                layout.LayoutConfigurator
            );
        }
    },
    validation: {
        AuroraValidator: () => new AuroraValidator()
    },
    references: {
        ScopeComputation: (services: LangiumServices) => new AuroraScopeComputation(services),
        ScopeProvider: (services: LangiumServices) => new AuroraScopeProvider(services)
    },
    layout: {
        ElkFactory: () => () => new ElkConstructor.default({ algorithms: ['layered', 'stress', 'mrtree', 'radial', 'force', 'disco'] }),
        ElementFilter: () => new DefaultElementFilter(),
        LayoutConfigurator: () => new AuroraLayoutConfigurator()
    },
    lsp: {
        HoverProvider: (services: LangiumServices) => new CustomHoverProvider(services as unknown as AuroraServices)
    }
} as Module<LangiumServices, PartialLangiumServices>;

export function createAuroraServices(context: DefaultSharedModuleContext): {
    shared: unknown,
    Aurora: AuroraServices
} {
    const shared = inject(
        createDefaultSharedModule(context),
        AuroraGeneratedSharedModule,
        SprottySharedModule as unknown as Module<LangiumSharedServices>
    );
    const Aurora = inject(
        createDefaultModule({ shared: shared as LangiumSharedServices }),
        SprottyDefaultModule as unknown as Module<LangiumServices>,
        AuroraGeneratedModule as Module<LangiumServices>,
        auroraModule
    ) as AuroraServices;
    (shared as any).ServiceRegistry?.register(Aurora);
    registerValidationChecks(Aurora);
    if (context.connection) {
        const commandHandler = new AuroraCommandHandler();
        context.connection.onExecuteCommand(async params => {
            return commandHandler.executeCommand(params.command, params.arguments ?? []);
        });
    } else {
        (shared as any).workspace?.ConfigurationProvider?.initialized({});
    }
    return { shared, Aurora };
}
