import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const sdk = "@get-bb/plugin-sdk";
function preview(entry, name) {
  return (
    /^\.\/(environment-provider|machine-provider|provider-bridge\/(acp(-next)?|testing))$/.test(
      entry,
    ) ||
    /^(experimental_|Experimental|internal_DO_NOT_USE_|InternalDoNotUse|PluginHook|PluginThreadAction(Bulk)?ItemInput$|PluginMachineProvider|PluginEnvironmentProvider|PromptHistory|PluginPromptHistory)/.test(
      name,
    )
  );
}

function surface(dir) {
  const pkg = JSON.parse(
    readFileSync(join(dir, "node_modules", sdk, "package.json")),
  );
  const entries = Object.keys(pkg.exports).filter(
    (path) => !path.startsWith("./internal/"),
  );
  if (!entries.includes(".")) throw Error("Missing SDK root");
  const file = join(dir, "surface.mts");
  writeFileSync(
    file,
    entries
      .map(
        (path, i) =>
          `export * as E${i} from ${JSON.stringify(sdk + path.slice(1))};`,
      )
      .join("\n"),
  );
  const runtime = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
 const result={};
 for(const entry of JSON.parse(process.argv[1])){
 const specifier="@get-bb/plugin-sdk"+entry.slice(1);
 result[entry]={url:import.meta.resolve(specifier),names:Object.keys(await import(specifier))};
 }
 console.log(JSON.stringify(result));`,
        JSON.stringify(entries),
      ],
      { cwd: dir, encoding: "utf8", timeout: 30000 },
    ),
  );
  return { file, entries, runtime, dir };
}

function projectedDeclarations(source, other, rows, checker, side) {
  const edits = [];
  const helpers = [];
  for (const decl of source.statements) {
    if (!ts.isTypeAliasDeclaration(decl) && !ts.isInterfaceDeclaration(decl))
      continue;
    const name = decl.name.text;
    const params = decl.typeParameters;
    if (params?.length) {
      const signature = params.map((p) => p.getText()).join(",");
      const args = params.map((p) => p.name.text).join(",");
      helpers.push(
        `declare function __compare_${name}<${signature}>(): ${name}<${args}>;`,
      );
    }
    if (!ts.isInterfaceDeclaration(decl)) continue;
    const peer = other?.statements.find(
      (d) => ts.isInterfaceDeclaration(d) && d.name.text === name,
    );
    if (!peer) continue;
    const byName = (m) => m.name?.getText();
    const peers = Map.groupBy(peer.members, byName);
    for (const [key, members] of Map.groupBy(decl.members, byName)) {
      if (!key?.startsWith("experimental_")) continue;
      const matches = peers.get(key);
      if (
        matches?.length === members.length &&
        members.every((member, i) => member.getText() === matches[i].getText())
      ) {
        const here = checker.getSymbolAtLocation(members[0].name);
        const there = checker.getSymbolAtLocation(matches[0].name);
        const a = checker.getTypeAtLocation(members[0]);
        const b = checker.getTypeAtLocation(matches[0]);
        if (
          (checker.isTypeAssignableTo(a, b) &&
            checker.isTypeAssignableTo(b, a)) ||
          sameGraph(checker, here, there)
        )
          continue;
      }
      rows.push({
        entry: source.fileName.split(sdk + "/").at(-1),
        symbol: name + "." + key,
        kind: "member",
        result: "experimental",
        detail: { side, declarations: members.map((m) => m.getText()) },
      });
      edits.push(...members);
    }
  }
  let text = source.text;
  for (const member of edits.sort((a, b) => b.pos - a.pos))
    text = text.slice(0, member.getStart()) + text.slice(member.end);
  return text + "\n" + helpers.join("\n");
}

function compile(inputs, rows) {
  const options = {
    strict: true,
    noEmit: true,
    module: ts.ModuleKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  host.resolveModuleNameLiterals = (names, file) =>
    names.map(({ text }) => {
      const resolved = ts.resolveModuleName(text, file, options, host);
      if (resolved.resolvedModule?.packageId?.name === sdk)
        resolved.resolvedModule.packageId = undefined;
      return resolved;
    });
  function checkedProgram() {
    const program = ts.createProgram(
      inputs.map((i) => i.file),
      options,
      host,
    );
    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length)
      throw new Error(ts.formatDiagnostics(diagnostics, host));
    return program;
  }
  const original = checkedProgram();
  const files = new Map();
  const roots = inputs.map((i) => join(i.dir, "node_modules", sdk) + "/");
  for (const source of original.getSourceFiles()) {
    const index = roots.findIndex((dir) => source.fileName.startsWith(dir));
    if (index < 0) continue;
    const other = original.getSourceFile(
      source.fileName.replace(roots[index], roots[1 - index]),
    );
    files.set(
      source.fileName,
      projectedDeclarations(
        source,
        other,
        rows,
        original.getTypeChecker(),
        index === 0 ? "baseline" : "candidate",
      ),
    );
  }
  const read = host.readFile;
  host.readFile = (file) => files.get(file) ?? read(file);
  const program = checkedProgram();
  const checker = program.getTypeChecker();
  const factories = new Map();
  const helpers = new Set();
  for (const file of files.keys()) {
    const source = program.getSourceFile(file);
    for (const node of source.statements) {
      if (
        ts.isFunctionDeclaration(node) &&
        node.name?.text.startsWith("__compare_")
      ) {
        helpers.add(checker.getSymbolAtLocation(node.name));
        factories.set(
          source.fileName + ":" + node.name.text.slice(10),
          checker.getTypeAtLocation(node.name),
        );
      }
    }
  }
  function exportsFor({ file, entries, runtime }) {
    const modules = new Map();
    for (const [i, node] of program.getSourceFile(file).statements.entries()) {
      const mod = checker.getSymbolAtLocation(node.moduleSpecifier);
      const symbols = new Map();
      const entry = entries[i];
      for (const exp of checker.getExportsOfModule(mod)) {
        if (helpers.has(exp)) continue;
        const actual =
          exp.flags & ts.SymbolFlags.Alias
            ? checker.getAliasedSymbol(exp)
            : exp;
        const part = { actual };
        if (actual.flags & ts.SymbolFlags.Type) {
          const factory = factories.get(
            actual.declarations?.[0].getSourceFile().fileName +
              ":" +
              actual.name,
          );
          part.type = factory ?? checker.getDeclaredTypeOfSymbol(actual);
        }
        if (
          actual.flags & ts.SymbolFlags.Value &&
          !exp.declarations?.some(
            (d) =>
              ts.isExportSpecifier(d) &&
              (d.isTypeOnly || d.parent.parent.isTypeOnly),
          )
        )
          part.value = checker.getTypeOfSymbol(actual);
        symbols.set(exp.name, part);
      }
      for (const name of runtime[entry].names)
        symbols.set(name, { ...symbols.get(name), runtime: true });
      modules.set(entry, { ...runtime[entry], symbols });
    }
    return modules;
  }
  return { checker, modules: inputs.map(exportsFor) };
}

function sameGraph(checker, left, right, seen = new Map()) {
  if (!left || !right) return false;
  if (left === right || seen.get(left)?.has(right)) return true;
  if (!seen.has(left)) seen.set(left, new Set());
  seen.get(left).add(right);
  const a = left.declarations,
    b = right.declarations;
  if (!a?.length || a.length !== b?.length) return false;
  function references(node) {
    const ids = [];
    function walk(n) {
      if (ts.isIdentifier(n)) {
        const symbol = checker.getSymbolAtLocation(n);
        if (symbol)
          ids.push(
            symbol.flags & ts.SymbolFlags.Alias
              ? checker.getAliasedSymbol(symbol)
              : symbol,
          );
      }
      ts.forEachChild(n, walk);
    }
    walk(node);
    return ids;
  }
  return a.every((decl, i) => {
    if (decl.getText() !== b[i].getText()) return false;
    const x = references(decl),
      y = references(b[i]);
    return (
      x.length === y.length &&
      x.every((sym, j) => sameGraph(checker, sym, y[j], seen))
    );
  });
}

function requiredArguments(signature) {
  return signature.getParameters().filter((param) => {
    const declaration = param.valueDeclaration;
    return (
      declaration &&
      ts.isParameter(declaration) &&
      !declaration.questionToken &&
      !declaration.initializer &&
      !declaration.dotDotDotToken
    );
  }).length;
}

function inspectMembers(checker, record, path, old, current, depth) {
  for (const prop of old.getProperties()) {
    if (
      prop.name.startsWith("__@") ||
      !prop.declarations?.some((d) => d.getSourceFile().fileName.includes(sdk))
    )
      continue;
    const target = current.getProperty(prop.name);
    const name = path + "." + prop.name;
    if (!target) {
      record(name, "member", "break", "missing");
      continue;
    }
    const from = checker.getTypeOfSymbol(prop),
      to = checker.getTypeOfSymbol(target);
    const calls = from.getCallSignatures(),
      impl = to.getCallSignatures();
    const compatible = checker.isTypeAssignableTo(to, from);
    if (!compatible) {
      record(
        name,
        "member",
        "review",
        [from, to].map((type) =>
          checker
            .typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation)
            .slice(0, 3000),
        ),
      );
    }
    if (
      calls.length === 1 &&
      impl.length === 1 &&
      !calls[0].typeParameters &&
      !impl[0].typeParameters
    ) {
      const [a] = calls,
        [b] = impl;
      if (!compatible && requiredArguments(b) > requiredArguments(a)) {
        record(
          name,
          "parameter",
          "break",
          `required arguments ${requiredArguments(a)} -> ${requiredArguments(b)}`,
        );
      }
      for (const [index, param] of a.parameters.entries()) {
        if (!b.parameters[index]) continue;
        const input = checker.getTypeOfSymbol(param);
        const accepts = checker.getTypeOfSymbol(b.parameters[index]);
        if (
          !checker.isTypeAssignableTo(input, accepts) &&
          !sameGraph(checker, param, b.parameters[index])
        ) {
          const simple =
            input.flags & ts.TypeFlags.StringLike &&
            accepts.flags & ts.TypeFlags.StringLike;
          record(name, "parameter", simple ? "break" : "review", [
            `argument ${index + 1}`,
            checker.typeToString(input),
            checker.typeToString(accepts),
          ]);
        }
      }
      const out = a.getReturnType(),
        result = b.getReturnType();
      if (!checker.isTypeAssignableTo(result, out)) {
        record(
          name,
          "return",
          out.flags &
            (ts.TypeFlags.String | ts.TypeFlags.Number | ts.TypeFlags.Boolean)
            ? "break"
            : "review",
          [out, result].map((t) =>
            checker
              .typeToString(t, undefined, ts.TypeFormatFlags.NoTruncation)
              .slice(0, 3000),
          ),
        );
      }
    }
    if (depth > 1 && !calls.length)
      inspectMembers(checker, record, name, from, to, depth - 1);
  }
}

export function compare(base, next) {
  const inputs = [surface(base), surface(next)];
  const rows = [];
  const {
    checker,
    modules: [before, after],
  } = compile(inputs, rows);
  for (const entry of new Set([...before.keys(), ...after.keys()])) {
    const left = before.get(entry);
    const right = after.get(entry);
    function record(symbol, kind, result, detail) {
      if (
        result !== "pass" &&
        result !== "inconclusive" &&
        symbol.split(".").some((name) => preview(entry, name))
      )
        result = "experimental";
      if (result === "addition" && /^SteeringThreadDelta/.test(symbol))
        result = "distribution";
      rows.push({ entry, symbol, kind, result, detail });
    }
    record(entry, "module", !left ? "addition" : !right ? "break" : "pass", [
      left?.url,
      right?.url,
    ]);
    const old = left?.symbols ?? new Map();
    const current = right?.symbols ?? new Map();
    for (const symbol of new Set([...old.keys(), ...current.keys()])) {
      const a = old.get(symbol) ?? {};
      const b = current.get(symbol) ?? {};
      for (const kind of ["runtime", "value", "type"]) {
        const from = a[kind],
          to = b[kind];
        if (!from && !to) continue;
        if (kind === "value" && ((from && !a.runtime) || (to && !b.runtime))) {
          record(
            symbol,
            kind,
            a.runtime && !b.runtime ? "break" : "inconclusive",
            "Missing runtime value",
          );
        } else if (!from || !to) {
          record(
            symbol,
            kind,
            from ? "break" : "addition",
            from ? "removed" : "added",
          );
        } else if (kind === "runtime") {
          record(symbol, kind, "pass");
        } else {
          const compatible =
            checker.isTypeAssignableTo(to, from) ||
            sameGraph(checker, a.actual, b.actual);
          if (
            kind === "type" &&
            (from.isUnion() || /Input$|Args$|Request$|Options$/.test(symbol)) &&
            !checker.isTypeAssignableTo(from, to) &&
            !sameGraph(checker, a.actual, b.actual)
          ) {
            record(
              symbol,
              "input",
              "review",
              "baseline values may no longer be accepted",
            );
          }
          if (compatible) {
            record(symbol, kind, "pass");
          } else {
            record(
              symbol,
              kind,
              "review",
              `candidate ${symbol} is not assignable to baseline ${symbol}`,
            );
          }
          if (
            kind === "type" &&
            !from.isUnionOrIntersection() &&
            !(from.getFlags() & ts.TypeFlags.Object)
          )
            continue;
          const root = [
            "BbPluginApi",
            "PluginBbSdk",
            "PluginBrowserBbSdk",
            "PluginAppBuilder",
          ].includes(symbol);
          if (root || !compatible)
            inspectMembers(checker, record, symbol, from, to, root ? 2 : 1);
          else
            for (const prop of from.getProperties()) {
              if (
                !prop.name.startsWith("__@") &&
                !to.getProperty(prop.name) &&
                prop.flags & ts.SymbolFlags.Optional
              )
                record(
                  symbol + "." + prop.name,
                  "member",
                  "break",
                  "optional member removed",
                );
            }
        }
      }
    }
  }
  return rows;
}
