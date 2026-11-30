import {Completion, CompletionContext, CompletionResult, CompletionSource,
        completeFromList, ifNotIn, snippetCompletion} from "@codemirror/autocomplete"
import {syntaxTree} from "@codemirror/language"
import {EditorState} from "@codemirror/state"
import {SyntaxNode, Tree} from "@lezer/common"

const numericOps = {
  int: "const clz ctz popcnt add sub mul div_s div_u rem_s rem_u and or xor shl shr_s shr_u rotl rotr " +
    "eqz eq ne lt_s lt_u gt_s gt_u le_s le_u ge_s ge_u load load8_s load8_u load16_s load16_u " +
    "store store8 store16 extend8_s extend16_s trunc_f32_s trunc_f32_u trunc_f64_s trunc_f64_u " +
    "trunc_sat_f32_s trunc_sat_f32_u trunc_sat_f64_s trunc_sat_f64_u",
  i32: "wrap_i64 reinterpret_f32",
  i64: "load32_s load32_u store32 extend32_s extend_i32_s extend_i32_u reinterpret_f64",
  float: "const abs neg ceil floor trunc nearest sqrt add sub mul div min max copysign " +
    "eq ne lt gt le ge load store convert_i32_s convert_i32_u convert_i64_s convert_i64_u",
  f32: "demote_f64 reinterpret_i32",
  f64: "promote_f32 reinterpret_i64"
}

function prefixed(type: string, ops: string) {
  return ops.split(" ").map(op => type + "." + op)
}

/// The names of the WebAssembly instructions, such as `i32.add` and
/// `local.get`.
export const instructions: readonly string[] = [
  ...("unreachable nop block loop if then else end br br_if br_table return call call_indirect " +
    "return_call return_call_indirect drop select").split(" "),
  ..."local.get local.set local.tee global.get global.set".split(" "),
  ..."memory.size memory.grow memory.fill memory.copy memory.init data.drop".split(" "),
  ..."table.get table.set table.size table.grow table.fill table.copy table.init elem.drop".split(" "),
  ..."ref.null ref.is_null ref.func".split(" "),
  ...prefixed("i32", numericOps.int + " " + numericOps.i32),
  ...prefixed("i64", numericOps.int + " " + numericOps.i64),
  ...prefixed("f32", numericOps.float + " " + numericOps.f32),
  ...prefixed("f64", numericOps.float + " " + numericOps.f64)
]

/// The keywords that start a module field or a part of one, such as
/// `func`, `param` and `export`.
export const keywords: readonly string[] =
  "module func param result local global mut export import memory table data elem start type offset item declare"
    .split(" ")

/// The value and reference types.
export const types: readonly string[] = "i32 i64 f32 f64 v128 funcref externref".split(" ")

// Snippets are written without their outer parentheses, which the
// completion source adds when the word isn't already after a `(`.
const snippetTemplates: readonly {template: string, label: string, detail: string}[] = [
  {template: "module\n\t${}\n", label: "module", detail: "definition"},
  {template: "func $${name} (param $${param} ${i32}) (result ${i32})\n\t${}\n", label: "func", detail: "definition"},
  {template: "func (export \"${name}\") (param $${param} ${i32}) (result ${i32})\n\t${}\n",
   label: "func", detail: "exported definition"},
  {template: "export \"${name}\" (func $${name})", label: "export", detail: "function"},
  {template: "import \"${module}\" \"${name}\" (func $${name} (param ${i32}))", label: "import", detail: "function"},
  {template: "param $${name} ${i32}", label: "param", detail: "definition"},
  {template: "local $${name} ${i32}", label: "local", detail: "definition"},
  {template: "global $${name} (mut ${i32}) (${i32}.const ${0})", label: "global", detail: "mutable definition"},
  {template: "memory (export \"${mem}\") ${1}", label: "memory", detail: "exported definition"},
  {template: "block $${block}\n\t${}\n", label: "block", detail: "labelled"},
  {template: "loop $${loop}\n\t${}\n\t(br_if $${loop} ${condition})\n", label: "loop", detail: "with br_if"},
  {template: "if (${condition})\n\t(then\n\t\t${}\n\t)\n", label: "if", detail: "block"},
  {template: "if (${condition})\n\t(then\n\t\t${}\n\t)\n\t(else\n\t\t${}\n\t)\n", label: "if", detail: "/ else block"}
]

/// Snippets for common WebAssembly constructs, such as modules,
/// functions, loops and blocks.
export const snippets: readonly Completion[] = snippetTemplates.map(s => snippetCompletion(s.template, s))

const word = /^[a-z][\w.]*$/
const dontComplete = ["String", "LineComment", "BlockComment", "Identifier", "Definition", "Callee"]

function snippetSource(context: CompletionContext): CompletionResult | null {
  let before = context.matchBefore(/[a-z][\w.]*$/)
  if (!before && !context.explicit) return null
  let from = before ? before.from : context.pos
  let afterParen = context.state.sliceDoc(from - 1, from) == "("
  let options = snippetTemplates.map(s => {
    let template = afterParen ? s.template : "(" + s.template + ")"
    return snippetCompletion(template, {label: s.label, detail: s.detail, type: "keyword"})
  })
  return {from, options, validFor: word}
}

const keywordCompletions: readonly Completion[] = [
  ...keywords.map(label => ({label, type: "keyword"})),
  ...instructions.filter(i => keywords.indexOf(i) < 0).map(label => ({label, type: "function", detail: "instruction"})),
  ...types.map(label => ({label, type: "type"}))
]

/// Completes keywords, instructions, types and snippets, everywhere
/// except in strings, comments and `$` names.
export const keywordCompletionSource: CompletionSource =
  ifNotIn(dontComplete, context => {
    let list = completeFromList(keywordCompletions as Completion[])(context) as CompletionResult | null
    let snips = snippetSource(context)
    if (!list) return snips
    if (!snips) return list
    return {...list, options: list.options.concat(snips.options)}
  })

// How a declared name is used. The keyword before a name decides its
// kind, and instructions such as `local.get` only accept one kind.
type Kind = "func" | "local" | "global" | "label" | "type" | "memory" | "table" | "data" | "elem" | "tag"

const kindOfKeyword: {[keyword: string]: Kind} = {
  func: "func", param: "local", local: "local", global: "global",
  block: "label", loop: "label", if: "label",
  type: "type", memory: "memory", table: "table", data: "data", elem: "elem", tag: "tag"
}

const kindWanted: {[keyword: string]: Kind} = {
  "local.get": "local", "local.set": "local", "local.tee": "local",
  "global.get": "global", "global.set": "global",
  call: "func", return_call: "func", "ref.func": "func",
  br: "label", br_if: "label", br_table: "label",
  type: "type"
}

const completionType: {[kind: string]: string} = {
  func: "function", local: "variable", global: "variable", label: "namespace", type: "type"
}

function keywordOf(state: EditorState, app: SyntaxNode) {
  let first = app.firstChild?.nextSibling
  return first && first.name == "Keyword" ? state.sliceDoc(first.from, first.to) : ""
}

function enclosing(state: EditorState, node: SyntaxNode, keyword: string) {
  for (let cur = node.parent; cur; cur = cur.parent)
    if (cur.name == "App" && keywordOf(state, cur) == keyword) return cur
  return null
}

interface Declared { name: string, kind: Kind, detail: string }

// For each scope, keyed by the start of the function or folded block
// that holds it, the names declared in it. Module-wide names, such as
// functions and globals, are under -1. Parameters, locals and flat `loop $l ... end` labels belong to their
// function. A folded `(block $l ...)` label belongs to the block.
const scopeCache = new WeakMap<Tree, Map<number, Declared[]>>()

function declaredNames(state: EditorState, tree: Tree) {
  let cached = scopeCache.get(tree)
  if (cached) return cached
  let scopes = new Map<number, Declared[]>()
  tree.iterate({
    enter(ref) {
      if (ref.name != "Definition") return
      let node = ref.node, kw = node.prevSibling
      let keyword = kw ? state.sliceDoc(kw.from, kw.to) : ""
      let kind = kindOfKeyword[keyword]
      if (!kind) return
      let scope: SyntaxNode | null = null
      if (kind == "local") {
        scope = enclosing(state, node, "func")
      } else if (kind == "label") {
        let parent = node.parent
        scope = parent && parent.name == "App" && keywordOf(state, parent) == keyword ? parent
          : enclosing(state, node, "func")
      }
      let at = scope ? scope.from : -1
      let list = scopes.get(at)
      if (!list) scopes.set(at, list = [])
      let name = state.sliceDoc(node.from, node.to)
      if (!list.some(d => d.name == name && d.kind == kind))
        list.push({name, kind, detail: keyword})
    }
  })
  scopeCache.set(tree, scopes)
  return scopes
}

const nameBefore = /\$[0-9A-Za-z!#$%&'*+\-./:<=>?@^_`|~]*$/
const keywordBeforeName = /([a-z][\w.]*)\s+$/

/// Completes the `$` names declared in the file (functions, parameters,
/// locals, globals, labels and so on) that are in scope at the cursor.
/// After an instruction such as `local.get` or `call`, it offers only
/// names of the kind the instruction takes.
export const localCompletionSource: CompletionSource = context => {
  let before = context.matchBefore(nameBefore)
  if (!before) return null
  let tree = syntaxTree(context.state)
  let inner = tree.resolveInner(context.pos, -1)
  if (["String", "LineComment", "BlockComment", "Definition"].indexOf(inner.name) > -1) return null
  let lineStart = context.state.doc.lineAt(before.from).from
  let prev = keywordBeforeName.exec(context.state.sliceDoc(lineStart, before.from))
  let keyword = prev ? prev[1] : ""
  let inExport = !!enclosing(context.state, inner, "export")
  // Right after a declaring keyword, such as in `(param $`, the user is
  // writing a new name. In `(export "f" (func $` and `(type $`, the
  // name refers to one declared elsewhere.
  if (kindOfKeyword[keyword] && !inExport && keyword != "type") return null
  let wanted = kindWanted[keyword] || (inExport ? kindOfKeyword[keyword] : undefined)

  let scopes = declaredNames(context.state, tree)
  let options: Completion[] = []
  let add = (at: number) => {
    for (let d of scopes.get(at) || [])
      if (!wanted || d.kind == wanted)
        options.push({label: d.name, type: completionType[d.kind] || "constant", detail: d.detail})
  }
  add(-1)
  for (let cur: SyntaxNode | null = inner; cur; cur = cur.parent)
    if (cur.name == "App" && scopes.has(cur.from)) add(cur.from)
  return {from: before.from, options, validFor: nameBefore}
}
