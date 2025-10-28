import { AstNode, MaybePromise } from 'langium';
import { AstNodeHoverProvider } from 'langium/lsp';
import { isClinicalCoordinate, isIssueCoordinate, isOrderCoordinate } from "./generated/ast.js";

export class CustomHoverProvider extends AstNodeHoverProvider {

    protected getAstNodeHoverContent(node: AstNode): MaybePromise<string | undefined> {
        if (isIssueCoordinate(node)) {
            const issueName = node.name;
            const snomed = node.snomed?.name;
            const mods = node.mods.map(mod => mod.ref?.name);
            const temps = node.temps.map(temp => temp.ref?.name);

            let hoverContent = `**Issue:** ${issueName}\n\n`;
            if (snomed) {
                hoverContent += `**Snomed:** ${snomed}\n\n`;
            }

            if (mods.length > 0) {
                hoverContent += `**From Modules:** ${mods.join(', ')}\n\n`;
            }

            if (temps.length > 0) {
                hoverContent += `**With Templates:** ${temps.join(', ')}\n\n`;
            }
            return hoverContent;
        }

        if (isOrderCoordinate(node)) {
            const orderName = node.name;
            const quRefs = node.qurc?.quRefs.map(quRef => quRef.ref.ref?.name);

            let hoverContent = `**Order:** ${orderName}\n\n`;
            if (quRefs && quRefs.length > 0) {
                hoverContent += `**References:** ${quRefs.join(', ')}\n\n`;
            }
            return hoverContent;
        }

        if (isClinicalCoordinate(node)) {
            const clinicalName = node.name;
            const quRefs = node.qurc?.quRefs.map(quRef => quRef.ref.ref?.name);

            let hoverContent = `**Clinical:** ${clinicalName}\n\n`;
            if (quRefs && quRefs.length > 0) {
                hoverContent += `**References:** ${quRefs.join(', ')}\n\n`;
            }
            return hoverContent;
        }

        return undefined;
    }
}
