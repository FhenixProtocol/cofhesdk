import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Records every name this package exports, per entry point, in `exports.snap.txt`. A name whose
 * declaration carries `@deprecated` is marked so. Deprecated members of an export (a method, an enum
 * member) are not listed.
 *
 * An export is a promise to outside users, so adding or removing one should be a decision someone
 * sees in review. When this test fails, check that the change to the public surface is intended,
 * then update the file with `pnpm vitest run src/api-surface --project unit -u`.
 *
 * The names are read with the TypeScript compiler, without running the entries, so that types are
 * listed too.
 */

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Entry point in `package.json` `exports` -> its source file. Must match `tsup.config.ts`. */
const ENTRY_SOURCES: Record<string, string> = {
  '.': 'src/index.ts',
  './internal': 'src/internal.ts',
  './ui': 'src/ui-base.ts',
};
/** Entries in `package.json` `exports` that are not code. */
const NON_CODE_ENTRIES = ['./styles.css'];

function listExports(): string {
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

  const sections = Object.entries(ENTRY_SOURCES).map(([entry, file]) => {
    const sourceFile = program.getSourceFile(resolve(packageRoot, file));
    const moduleSymbol = sourceFile && checker.getSymbolAtLocation(sourceFile);
    if (!moduleSymbol) throw new Error(`No exports found in ${file}`);

    const lines = checker.getExportsOfModule(moduleSymbol).map((exported) => {
      const target = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      // A name re-exported from a package that is not built resolves to nothing, and would be
      // recorded as a type whatever it is.
      if (!target.declarations?.length) {
        throw new Error(
          `Could not resolve the export "${exported.getName()}" of ${file}. Build the workspace packages it comes from first.`
        );
      }
      // A class or an enum is both a type and a value: it is listed as a value.
      const isValue = (target.flags & ts.SymbolFlags.Value) !== 0;
      // Deprecating a name is a change to the promise too, so the tag is part of the record.
      const isDeprecated = [exported, target].some((symbol) =>
        symbol.getJsDocTags(checker).some((tag) => tag.name === 'deprecated')
      );
      return `${isValue ? 'value' : 'type '} ${exported.getName()}${isDeprecated ? '  @deprecated' : ''}`;
    });
    lines.sort((a, b) => a.slice(6).localeCompare(b.slice(6), 'en') || a.localeCompare(b, 'en'));

    const specifier = entry === '.' ? '@cofhe/react' : `@cofhe/react/${entry.slice(2)}`;
    return [`## ${specifier} (${file})`, ...lines].join('\n');
  });

  return sections.join('\n\n') + '\n';
}

describe('public exports', () => {
  it('covers every entry point in package.json', () => {
    const pkg = JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as {
      exports: Record<string, unknown>;
    };
    expect([...Object.keys(ENTRY_SOURCES), ...NON_CODE_ENTRIES].sort()).toEqual(Object.keys(pkg.exports).sort());
  });

  it('match the recorded list', async () => {
    await expect(listExports()).toMatchFileSnapshot('./exports.snap.txt');
  }, 120_000);

  // One name, one import path: a name the main entry or the UI entry exports is not repeated in
  // `internal`, where a reader could not tell that it is supported.
  it('exports no name from internal that another entry exports', () => {
    const sections = listExports()
      .split('\n\n')
      .map(
        (section) =>
          new Set(
            section
              .split('\n')
              .slice(1)
              .map((line) => line.slice(6).split(' ')[0])
          )
      );
    const [main, internal, ui] = sections;
    expect([...internal].filter((name) => main.has(name) || ui.has(name))).toEqual([]);
  }, 120_000);

  // A hook whose types cannot be named leaves the app that wraps it to rebuild them by hand.
  it('exports the return type of every hook in the main entry', () => {
    const main = listExports().split('\n\n')[0].split('\n').slice(1);
    const names = new Set(main.map((line) => line.slice(6).split(' ')[0]));
    const hooks = [...names].filter((name) => /^use[A-Z]/.test(name));
    expect(hooks.length).toBeGreaterThan(0);
    const missing = hooks.map((hook) => `U${hook.slice(1)}ReturnType`).filter((type) => !names.has(type));
    expect(missing).toEqual([]);
  }, 120_000);
});
