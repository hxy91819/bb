import { createHash } from "node:crypto";
import data from "@mdn/browser-compat-data" with { type: "json" };
import { relative } from "node:path";
import baseline from "./baseline.json" with { type: "json" };

function unsupported(feature) {
  const support = feature?.__compat?.support.safari;
  if (!support) return false;
  return ![support]
    .flat()
    .some(
      ({
        version_added: version,
        prefix,
        flags,
        alternative_name,
        version_removed,
      }) => {
        if (
          prefix ||
          flags ||
          alternative_name ||
          version === false ||
          version === "preview"
        )
          return false;
        const [major, minor = 0] = String(version)
          .replace("≤", "")
          .split(".")
          .map(Number);
        return !(
          major > 16 ||
          (major === 16 && minor > 4) ||
          Number(version_removed) <= 16.4
        );
      },
    );
}

const globals = new Set();
const members = new Set();
const methods = new Map();
for (const group of [data.api, data.javascript.builtins]) {
  for (const [owner, feature] of Object.entries(group)) {
    if (unsupported(feature)) globals.add(owner);
    for (const [key, value] of Object.entries(feature)) {
      if (!unsupported(value)) continue;
      const name = key.replace(/_static$/, "");
      members.add(owner + "." + name);
      if (
        !key.endsWith("_static") &&
        name !== owner &&
        /^(checkVisibility|showPopover|hidePopover|togglePopover|requestClose|setHTMLUnsafe|getHTML|setHTML|moveBefore|toWellFormed|isWellFormed|difference|symmetricDifference|isSubsetOf|isSupersetOf|isDisjointFrom|waitAsync|bytes|scrollIntoViewIfNeeded|transferToFixedLength)$/.test(
          name,
        )
      )
        methods.set(name, owner + "." + name);
    }
  }
}

const SINGLETONS = {
  document: "Document",
  navigator: "Navigator",
  history: "History",
  performance: "Performance",
  screen: "Screen",
  visualViewport: "VisualViewport",
};

const POPOVER_ATTR = /^popover(?:target(?:action)?)?$/i;
const SCOPE_BOUNDARIES = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "WhileStatement",
  "DoWhileStatement",
]);

function propertyName(member) {
  if (member.type !== "MemberExpression") return null;
  return member.computed
    ? typeof member.property.value === "string"
      ? member.property.value
      : null
    : member.property.name;
}

function isNewStyleSheet(expr) {
  return (
    expr?.type === "NewExpression" &&
    expr.callee?.type === "Identifier" &&
    expr.callee.name === "CSSStyleSheet"
  );
}

function isFreshStyleSheet(expr, node) {
  if (!expr) return false;
  if (isNewStyleSheet(expr)) return true;
  if (expr.type !== "Identifier") return false;
  for (let current = node.parent; current; current = current.parent) {
    if (current.type === "Program") return false;
    if (current.type === "BlockStatement") {
      for (const statement of current.body) {
        if (statement.type !== "VariableDeclaration") continue;
        for (const decl of statement.declarations) {
          if (decl.id?.type === "Identifier" && decl.id.name === expr.name)
            return isNewStyleSheet(decl.init);
        }
      }
    }
    if (SCOPE_BOUNDARIES.has(current.type)) return false;
  }
  return false;
}

function create(context) {
  const source = context.sourceCode;
  const text = (node) => source.getText(node);
  let sourceHash;
  const fileHash = () =>
    (sourceHash ??= createHash("sha256").update(source.text).digest("hex"));
  const remaining = baseline.filter(
    (item) => item.file === relative(".", context.filename),
  );
  function waived(node) {
    const index = remaining.findIndex(
      (item) =>
        item.call === text(node) &&
        (!item.sha256 || item.sha256 === fileHash()),
    );
    if (index >= 0) {
      remaining.splice(index, 1);
      return true;
    }
    return false;
  }
  function report(node, message) {
    if (waived(node)) return;
    context.report({ node, message });
  }
  function implies(test, target, truth) {
    if (test.type === "UnaryExpression" && test.operator === "!")
      return implies(test.argument, target, !truth);
    if (
      test.type === "LogicalExpression" &&
      test.operator === (truth ? "&&" : "||")
    )
      return (
        implies(test.left, target, truth) || implies(test.right, target, truth)
      );
    if (test.type !== "BinaryExpression")
      return truth && text(test) === text(target);
    const { left, right, operator } = test;
    if (operator === "in")
      return (
        truth &&
        target.type === "MemberExpression" &&
        left.value === target.property.name &&
        text(right) === text(target.object)
      );
    if (left.operator !== "typeof" || text(left.argument) !== text(target))
      return false;
    if (!["===", "!==", "==", "!="].includes(operator)) return false;
    return operator.startsWith("!") !== truth
      ? right.value === "function"
      : right.value === "undefined";
  }
  function guarded(node, target) {
    for (let child = node; child.parent; child = child.parent) {
      const parent = child.parent;
      if (parent.type === "BlockStatement" || parent.type === "Program") {
        for (const previous of parent.body) {
          if (previous === child) break;
          if (previous?.type === "IfStatement" && !previous.alternate) {
            const branch = previous.consequent;
            const end =
              branch.type === "BlockStatement" ? branch.body.at(-1) : branch;
            if (
              end?.type === "ReturnStatement" &&
              implies(previous.test, target, false)
            )
              return true;
          }
        }
      }
      if (
        (parent.type === "ConditionalExpression" ||
          parent.type === "IfStatement") &&
        child !== parent.test &&
        implies(parent.test, target, child === parent.consequent)
      )
        return true;
      if (
        parent.type === "LogicalExpression" &&
        parent.right === child &&
        ["&&", "||"].includes(parent.operator) &&
        implies(parent.left, target, parent.operator === "&&")
      )
        return true;
    }
    return false;
  }
  function check(node) {
    const target = node.callee;
    if (
      target.type === "Identifier" &&
      target.name === "RegExp" &&
      node.arguments[1]?.type === "Literal" &&
      typeof node.arguments[1].value === "string" &&
      node.arguments[1].value.includes("v")
    ) {
      report(
        node,
        "RegExp v flag is unavailable in Safari 16.4. Use the u flag instead.",
      );
      return;
    }
    if (
      node.type === "CallExpression" &&
      target.type === "MemberExpression" &&
      propertyName(target) === "setAttribute" &&
      node.arguments[0]?.type === "Literal" &&
      typeof node.arguments[0].value === "string" &&
      POPOVER_ATTR.test(node.arguments[0].value)
    ) {
      report(
        node,
        "HTML popover attribute is unavailable in Safari 16.4. Use a supported overlay or fallback.",
      );
      return;
    }
    if (
      node.type === "CallExpression" &&
      target.type === "MemberExpression" &&
      propertyName(target.object) === "adoptedStyleSheets"
    ) {
      const mutator = propertyName(target);
      const inserted =
        mutator === "push" || mutator === "unshift"
          ? node.arguments
          : mutator === "splice"
            ? node.arguments.slice(2)
            : null;
      if (
        inserted &&
        inserted.some(
          (arg) =>
            arg.type === "SpreadElement" || !isFreshStyleSheet(arg, node),
        )
      ) {
        report(
          node,
          "Sharing a CSSStyleSheet across ShadowRoot.adoptedStyleSheets crashes WebKit 16.4. Construct a fresh CSSStyleSheet inside the owning scope.",
        );
        return;
      }
    }
    if (
      node.optional &&
      node.parent?.parent?.type === "LogicalExpression" &&
      node.parent.parent.operator === "??" &&
      node.parent.parent.left === node.parent
    )
      return;
    let api;
    if (target.type === "Identifier" && globals.has(target.name))
      api = target.name;
    if (target.type === "MemberExpression") {
      const name = propertyName(target);
      const owner = text(target.object).replace(
        /^(window|globalThis|self)\./,
        "",
      );
      const iface = SINGLETONS[owner] ?? owner;
      const path = iface + "." + name;
      api = members.has(path) ? path : methods.get(name);
      if (["window", "globalThis", "self"].includes(owner) && globals.has(name))
        api = name;
    }
    if (!api || guarded(node, target)) return;
    report(
      node,
      api +
        " is unavailable in Safari 16.4. Check support and provide a fallback.",
    );
  }
  function checkAssignment(node) {
    if (propertyName(node.left) !== "adoptedStyleSheets") return;
    if (
      node.right.type === "ArrayExpression" &&
      node.right.elements.every(
        (el) =>
          el !== null &&
          el.type !== "SpreadElement" &&
          isFreshStyleSheet(el, node),
      )
    )
      return;
    report(
      node,
      "Sharing a CSSStyleSheet across ShadowRoot.adoptedStyleSheets crashes WebKit 16.4. Construct a fresh CSSStyleSheet inside the owning scope.",
    );
  }
  function checkLiteral(node) {
    if (node.regex?.flags?.includes("v")) {
      report(
        node,
        "RegExp v flag is unavailable in Safari 16.4. Use the u flag instead.",
      );
    }
  }
  function checkJsxAttribute(node) {
    if (
      node.parent?.type === "JSXOpeningElement" &&
      node.parent.name?.type === "JSXIdentifier" &&
      /^[a-z]/.test(node.parent.name.name) &&
      node.name?.type === "JSXIdentifier" &&
      POPOVER_ATTR.test(node.name.name)
    ) {
      report(
        node,
        "HTML popover attribute is unavailable in Safari 16.4. Use a supported overlay or fallback.",
      );
    }
  }
  return {
    CallExpression: check,
    NewExpression: check,
    AssignmentExpression: checkAssignment,
    Literal: checkLiteral,
    JSXAttribute: checkJsxAttribute,
  };
}
export default { meta: { name: "safari" }, rules: { compat: { create } } };
