import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Records, in `jsdoc-gaps.snap.txt`, every exported name that has no JSDoc. The JSDoc of an export is
 * a short note on how the export is consumed, which also shows why it is exported.
 *
 * The file is a to-do list that should only get shorter. A new line in it means an export was added
 * without its documentation: write the JSDoc instead of updating the file.
 *
 * The rule itself is in `.memory/documentation.md`, "JSDoc on exports". This test can only see that a JSDoc is
 * there; whether it says how the export is consumed is for the reviewer.
 */

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Entry point in `package.json` `exports` -> its source file. Must match `publicExports.test.ts`. */
const ENTRY_SOURCES: Record<string, string> = {
  '.': 'src/index.ts',
  './internal': 'src/internal.ts',
  './ui': 'src/ui-base.ts',
};

function listGaps(): string {
  const configPath = resolve(packageRoot, 'tsconfig.json');
  const parsed = ts.getParsedCommandLineOfConfigFile(configPath, undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    },
  });
  if (!parsed) throw new Error(`Could not read ${configPath}`);

  const entryFiles = Object.values(ENTRY_SOURCES).map((file) => resolve(packageRoot, file));
  const program = ts.createProgram({ rootNames: entryFiles, options: parsed.options });
  const checker = program.getTypeChecker();

  let total = 0;
  let complete = 0;
  const sections = Object.entries(ENTRY_SOURCES).map(([entry, file]) => {
    const sourceFile = program.getSourceFile(resolve(packageRoot, file));
    const moduleSymbol = sourceFile && checker.getSymbolAtLocation(sourceFile);
    if (!moduleSymbol) throw new Error(`No exports found in ${file}`);

    const lines: string[] = [];
    for (const exported of checker.getExportsOfModule(moduleSymbol)) {
      const target = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      // A name re-exported from a package that is not built resolves to nothing.
      if (!target.declarations?.length) {
        throw new Error(
          `Could not resolve the export "${exported.getName()}" of ${file}. Build the workspace packages it comes from first.`
        );
      }
      const symbols = [exported, target];
      const tags = symbols.flatMap((symbol) => symbol.getJsDocTags(checker));
      const hasDescription = symbols.some(
        (symbol) => ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim() !== ''
      );
      total += 1;
      // A JSDoc that is only a tag with text, such as `@internal Used internally`, counts.
      if (hasDescription || tags.length > 0) {
        complete += 1;
        continue;
      }
      const isValue = (target.flags & ts.SymbolFlags.Value) !== 0;
      lines.push(`${isValue ? 'value' : 'type '} ${exported.getName()}`);
    }
    lines.sort((a, b) => a.slice(6).localeCompare(b.slice(6), 'en') || a.localeCompare(b, 'en'));

    const specifier = entry === '.' ? '@cofhe/react' : `@cofhe/react/${entry.slice(2)}`;
    return [`## ${specifier} (${file})`, ...lines].join('\n');
  });

  const summary = `${total} exports: ${complete} with a JSDoc, ${total - complete} without`;
  return [summary, ...sections].join('\n\n') + '\n';
}

describe('JSDoc on public exports', () => {
  it('matches the recorded list of gaps', async () => {
    await expect(listGaps()).toMatchFileSnapshot('./jsdoc-gaps.snap.txt');
  }, 120_000);
});
