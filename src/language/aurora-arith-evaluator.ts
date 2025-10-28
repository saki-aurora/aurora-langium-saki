import {
    Arith_Module,
    BinaryExpression,
    Evaluation,
    Expression,
    PCM,
    Statement,
    isArith_Module,
    isBinaryExpression,
    isBooleanLiteral,
    isDefinition,
    isEvaluation,
    isFunctionCall,
    isNumberLiteral,
    isPCM
} from './generated/ast.js';

export type EvalContext = {
    memory: Map<string, number | boolean>
    stdout: string[]
}

export function evalStatement(statement: Statement, ctx: EvalContext): void {
    if (isDefinition(statement)) {
        const val = evalExpression(statement.expr, ctx);
        ctx.memory.set(statement.name, val);
    } else if (isEvaluation(statement)) {
        const val = evalExpression(statement.expression, ctx);
        ctx.stdout.push(String(val));
    } else {
        console.error('Impossible statement case: ' + statement.$type);
    }
}

type RuntimeExpression = Expression | BinaryExpression;

export function evalExpression(expr: RuntimeExpression, ctx: EvalContext): number | boolean {
    if (isNumberLiteral(expr)) {
        return expr.value;
    }
    if (isBooleanLiteral(expr)) {
        return expr.value === 'true';
    }
    if (isBinaryExpression(expr)) {
        const left = evalExpression(expr.left, ctx);
        const right = evalExpression(expr.right, ctx);
        return applyOp(expr.operator)(left, right);
    }
    if (isFunctionCall(expr)) {
        const def = expr.func.ref;
        if (isDefinition(def)) {
            return evalExpression(def.expr, ctx);
        }
        const targetName = def?.name ?? expr.func.$refText;
        if (targetName) {
            const memoized = ctx.memory.get(targetName);
            if (memoized !== undefined) {
                return memoized;
            }
        }
    }
    throw new Error('Invalid expression type: ' + expr.$type);
}

function applyOp(op: BinaryExpression['operator']): (a: number | boolean, b: number | boolean) => number | boolean {
    switch (op) {
        case '+': return (a, b) => +a + +b;
        case '-': return (a, b) => +a - +b;
        case '*': return (a, b) => +a * +b;
        case '/': return (a, b) => +a / +b;
        case '%': return (a, b) => +a % +b;
        case '^': return (a, b) => Math.pow(+a, +b);
        case '==': return (a, b) => a === b;
        case '!=': return (a, b) => a !== b;
        case '<': return (a, b) => a < b;
        case '>': return (a, b) => a > b;
        case '<=': return (a, b) => a <= b;
        case '>=': return (a, b) => a >= b;
        default: throw new Error('Unknown operator: ' + op);
    }
}

export function interpretEvaluations(model: PCM | Arith_Module): Map<Evaluation, number | boolean> {
    const context: EvalContext = {
        memory: new Map(),
        stdout: []
    };
    const results = new Map<Evaluation, number | boolean>();

    const processStatements = (statements: Iterable<Statement>) => {
        for (const statement of statements) {
            if (isEvaluation(statement)) {
                const value = evalExpression(statement.expression, context);
                context.stdout.push(String(value));
                results.set(statement, value);
            } else {
                evalStatement(statement, context);
            }
        }
    };

    if (isArith_Module(model)) {
        processStatements(model.statements);
        return results;
    }

    if (isPCM(model)) {
        for (const element of model.elements) {
            if (isArith_Module(element)) {
                processStatements(element.statements);
            } else if (isEvaluation(element)) {
                const value = evalExpression(element.expression, context);
                context.stdout.push(String(value));
                results.set(element, value);
            }
        }
    }

    return results;
}
