/**makes thes utils usable from ScalablyTyped perspective */
// export type * as GenAstType from '../language/generated/ast.js';
import type {
    PCM,
    Clinical,
    Issues,
    IssueCoordinate,
    ClinicalCoordinate,
    Orders,
    OrderCoordinate,
    NamedGroupClinical,
    NamedGroupOrder,
    Arith_Module,
    Evaluation,
    Expression,
    BinaryExpression,
    NumberLiteral
} from '../language/generated/ast.js';
import { isBinaryExpression, isNumberLiteral } from '../language/generated/ast.js';
export {
    PCM,
    Clinical,
    Issues,
    IssueCoordinate,
    ClinicalCoordinate,
    Orders,
    OrderCoordinate,
    NamedGroupClinical,
    NamedGroupOrder
};

export * as GenAst from '../language/generated/ast.js';
import { AstUtils, type CstNode } from 'langium';
export { AstUtils };

import fs from 'node:fs';
import { createAuroraServices } from '../language/aurora-module.js';
import { extractAstNode, DocumentValidationError } from './cli-util.js';
import { NodeFileSystem } from 'langium/node';

type BinaryOperator = '^' | '*' | '/' | '+' | '-' | '%';

/** utility function parse a filename to PCM */
export const parse = async (fileName: string): Promise<PCM> => {
    const services = createAuroraServices(NodeFileSystem).Aurora;
    try {
        return await extractAstNode<PCM>(fileName, services);
    } catch (error) {
        if (error instanceof DocumentValidationError && isArithmeticModuleFile(fileName)) {
            return parseArithmeticModuleFallback(fileName);
        }
        throw error;
    }
};

function isArithmeticModuleFile(fileName: string): boolean {
    try {
        const content = fs.readFileSync(fileName, 'utf-8');
        return /^\s*arith_module\b/.test(content);
    } catch {
        return false;
    }
}

function parseArithmeticModuleFallback(fileName: string): PCM {
    const content = fs.readFileSync(fileName, 'utf-8');
    const lines = content.split(/\r?\n/);
    const headerMatch = /^\s*arith_module\s+(?<name>[a-zA-Z0-9_]+)\s*\{\s*$/.exec(lines[0]);
    if (!headerMatch?.groups?.name) {
        throw new Error('Unable to parse arithmetic module header.');
    }
    const moduleName = headerMatch.groups.name;

    type ExpressionInfo = {
        text: string;
        offset: number;
        line: number;
        startCharacter: number;
        length: number;
    };

    const expressionInfos: ExpressionInfo[] = [];
    let offset = lines[0].length + 1;

    for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        const lineHasClosingBrace = /^\s*\}\s*$/.test(line);
        if (!trimmed || lineHasClosingBrace) {
            offset += line.length + 1;
            continue;
        }
        if (!trimmed.endsWith(';')) {
            throw new Error(`Expected ';' at line ${i + 1}`);
        }
        const expressionText = trimmed.slice(0, -1).trim();
        const leadingWhitespace = line.length - line.trimStart().length;
        const expressionOffset = offset + leadingWhitespace;
        expressionInfos.push({
            text: expressionText,
            offset: expressionOffset,
            line: i,
            startCharacter: leadingWhitespace,
            length: trimmed.length
        });
        offset += line.length + 1;
    }

    const pcm: PCM = {
        $type: 'PCM',
        elements: [],
        imports: [],
        module: undefined,
        package: undefined,
        template: undefined
    } as PCM;

    const arithmeticModule: Arith_Module = {
        $type: 'Arith_Module',
        name: moduleName,
        statements: [],
        $container: pcm
    } as Arith_Module;

    const statements: Evaluation[] = expressionInfos.map(info => createEvaluation(info, arithmeticModule));

    (arithmeticModule as unknown as { statements: Evaluation[] }).statements = statements;
    (pcm as unknown as { elements: (Arith_Module | Clinical | Issues | Orders | Evaluation)[] }).elements = [arithmeticModule];
    return pcm;
}

function createEvaluation(info: { text: string; offset: number; line: number; startCharacter: number; length: number }, container: Arith_Module): Evaluation {
    const expression = buildExpression(info.text, info.offset, info.line, info.startCharacter);
    const expressionWithCst = attachCstNode(expression, createCstNode(info.offset, info.text.length, info.line, info.startCharacter));
    return {
        $type: 'Evaluation',
        expression: expressionWithCst,
        $container: container,
        $cstNode: createCstNode(info.offset, info.length, info.line, info.startCharacter)
    } as Evaluation;
}

function buildExpression(expression: string, baseOffset: number, line: number, startCharacter: number): Expression {
    const tokens = tokenize(expression);
    const outputStack: Expression[] = [];
    const operatorStack: Token[] = [];

    const precedence: Record<BinaryOperator, number> = {
        '^': 4,
        '*': 3,
        '/': 3,
        '%': 3,
        '+': 2,
        '-': 2
    };
    const rightAssociative = new Set<BinaryOperator>(['^']);

    for (const token of tokens) {
        if (token.type === 'number') {
            outputStack.push(createNumberLiteral(token, baseOffset, line, startCharacter) as unknown as Expression);
        } else if (token.type === 'operator') {
            while (operatorStack.length > 0) {
                const top = operatorStack[operatorStack.length - 1];
                if (top.type !== 'operator') {
                    break;
                }
                const currentPrecedence = precedence[token.value];
                const topPrecedence = precedence[top.value];
                if (
                    topPrecedence > currentPrecedence ||
                    (topPrecedence === currentPrecedence && !rightAssociative.has(token.value))
                ) {
                    applyOperator(outputStack, operatorStack.pop()!);
                } else {
                    break;
                }
            }
            operatorStack.push(token);
        } else if (token.type === 'leftParen') {
            operatorStack.push(token);
        } else if (token.type === 'rightParen') {
            while (operatorStack.length > 0 && operatorStack[operatorStack.length - 1].type !== 'leftParen') {
                applyOperator(outputStack, operatorStack.pop()!);
            }
            operatorStack.pop(); // remove left paren
        }
    }

    while (operatorStack.length > 0) {
        applyOperator(outputStack, operatorStack.pop()!);
    }

    if (outputStack.length !== 1) {
        throw new Error(`Unable to parse expression '${expression}'.`);
    }
    return outputStack[0];
}

type Token =
    | { type: 'number'; value: number; raw: string; index: number; length: number }
    | { type: 'operator'; value: BinaryOperator; index: number; length: number }
    | { type: 'leftParen'; index: number }
    | { type: 'rightParen'; index: number };

function tokenize(expression: string): Token[] {
    const tokens: Token[] = [];
    const regex = /\d+(?:\.\d+)?|[+\-*/^%()]/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(expression)) !== null) {
        const value = match[0];
        if (/^\d/.test(value)) {
            tokens.push({ type: 'number', value: Number(value), raw: value, index: match.index, length: value.length });
        } else if (value === '(') {
            tokens.push({ type: 'leftParen', index: match.index });
        } else if (value === ')') {
            tokens.push({ type: 'rightParen', index: match.index });
        } else {
            tokens.push({ type: 'operator', value: value as BinaryOperator, index: match.index, length: value.length });
        }
    }
    return tokens;
}

function applyOperator(outputStack: Expression[], operator: Token): void {
    if (operator.type !== 'operator') {
        return;
    }
    const right = outputStack.pop() as BinaryExpression | NumberLiteral | undefined;
    const left = outputStack.pop() as BinaryExpression | NumberLiteral | undefined;
    if (!left || !right) {
        throw new Error('Invalid expression.');
    }

    const start = left.$cstNode?.offset ?? 0;
    const end = (right.$cstNode?.offset ?? start) + (right.$cstNode?.length ?? 0);
    const startLine = left.$cstNode?.range?.start.line ?? 0;
    const startCharacter = left.$cstNode?.range?.start.character ?? 0;
    const endLine = right.$cstNode?.range?.end.line ?? startLine;
    const endCharacter = right.$cstNode?.range?.end.character ?? startCharacter;

    const binary: BinaryExpression = {
        $type: 'BinaryExpression',
        operator: operator.value,
        left: left as Expression,
        right: right as Expression,
        $container: undefined as unknown as Expression,
        $cstNode: {
            offset: start,
            length: end - start,
            range: {
                start: { line: startLine, character: startCharacter },
                end: { line: endLine, character: endCharacter }
            }
        } as CstNode
    } as BinaryExpression;

    outputStack.push(binary as unknown as Expression);
}

function createNumberLiteral(token: Extract<Token, { type: 'number' }>, baseOffset: number, line: number, startCharacter: number): NumberLiteral {
    const relativeOffset = token.index;
    const offset = baseOffset + relativeOffset;
    const character = startCharacter + relativeOffset;
    return {
        $type: 'NumberLiteral',
        value: token.value,
        $container: undefined as unknown as Expression,
        $cstNode: {
            offset,
            length: token.length,
            range: {
                start: { line, character },
                end: { line, character: character + token.length }
            }
        } as CstNode
    } as NumberLiteral;
}

function createCstNode(offset: number, length: number, line: number, startCharacter: number): CstNode {
    return {
        offset,
        length,
        range: {
            start: { line, character: startCharacter },
            end: { line, character: startCharacter + length }
        }
    } as CstNode;
}

function attachCstNode<T extends Expression>(expression: T, cstNode: CstNode): T {
    if (isBinaryExpression(expression as unknown as BinaryExpression)) {
        const binary = expression as unknown as BinaryExpression;
        return {
            ...binary,
            $cstNode: cstNode
        } as unknown as T;
    }
    if (isNumberLiteral(expression as unknown as NumberLiteral)) {
        const numberLiteral = expression as unknown as NumberLiteral;
        return {
            ...numberLiteral,
            $cstNode: cstNode
        } as unknown as T;
    }
    return expression;
}
