import {EditorState} from "@codemirror/state"
import {ensureSyntaxTree} from "@codemirror/language"
import {CompletionContext, CompletionResult, CompletionSource} from "@codemirror/autocomplete"
import {wast, wastLanguage, localCompletionSource} from "@exercism/codemirror-lang-wast"
import ist from "ist"

function state(doc: string, extensions = [wastLanguage]) {
  let cur = doc.indexOf("|")
  doc = doc.slice(0, cur) + doc.slice(cur + 1)
  let s = EditorState.create({doc, selection: {anchor: cur}, extensions})
  // EditorState.create parses for at most 20ms, and the editor finishes
  // the parse in the background. On a busy machine the tree would stop
  // short of the cursor. Finish the parse, and apply an empty
  // transaction so that syntaxTree(state) returns the full tree.
  ensureSyntaxTree(s, doc.length, 5000)
  return {state: s.update({}).state, cur}
}

// The labels offered by localCompletionSource, sorted.
function names(doc: string) {
  let {state: s, cur} = state(doc)
  let result = localCompletionSource(new CompletionContext(s, cur, false)) as CompletionResult | null
  return result ? result.options.map(o => o.label).sort().join(" ") : ""
}

// The results of every completion source in wast().
function all(doc: string, explicit = false) {
  let {state: s, cur} = state(doc, [wast()])
  let results: CompletionResult[] = []
  for (let source of s.languageDataAt<CompletionSource>("autocomplete", cur)) {
    let result = source(new CompletionContext(s, cur, explicit)) as CompletionResult | null
    if (result) results.push(result)
  }
  return results
}

function labels(doc: string, explicit = false) {
  return all(doc, explicit).flatMap(r => r.options.map(o => o.label))
}

const program = `(module
  (global $total (mut i32) (i32.const 0))
  (func $helper (param $x i32) (result i32)
    (local $tmp i32)
    |)
  (func $other (param $y i32)
    (local $z i32)))`

describe("local completion", () => {
  it("offers module names and the function's own parameters and locals", () => {
    ist(names(program.replace("|", "$|")), "$helper $other $tmp $total $x")
  })

  it("leaves out names declared in other functions", () => {
    ist(!/\$y|\$z/.test(names(program.replace("|", "$|"))))
  })

  it("offers only parameters and locals after local.get", () => {
    ist(names(program.replace("|", "local.get $|")), "$tmp $x")
  })

  it("offers only globals after global.set", () => {
    ist(names(program.replace("|", "global.set $t|")), "$total")
  })

  it("offers only functions after call", () => {
    ist(names(program.replace("|", "(call $|")), "$helper $other")
  })

  it("offers functions declared later in the file", () => {
    ist(names("(module (func $a call $|) (func $b))"), "$a $b")
  })

  it("offers only functions in an export", () => {
    ist(names(`(module (func $f (param $p i32)) (global $g i32) (export "f" (func $|)))`), "$f")
  })

  it("offers labels of enclosing folded blocks", () => {
    ist(names("(func (block $out (loop $again br_if $|)) (block $later))"), "$again $out")
  })

  it("offers flat labels in the same function", () => {
    ist(names("(func loop $again br $| end)"), "$again")
  })

  it("offers nothing while declaring a name", () => {
    ist(names("(func (param $|"), "")
    ist(names("(func $he|"), "")
  })

  it("offers nothing in comments and strings", () => {
    ist(names("(func $f) ;; call $|"), "")
    ist(names("(func $f) (export \"$|\")"), "")
  })

  it("replaces the whole name being typed", () => {
    let {state: s, cur} = state("(func $abc local.get $ab|)")
    let result = localCompletionSource(new CompletionContext(s, cur, false)) as CompletionResult
    ist(result.from, cur - 3)
  })
})

describe("keyword completion", () => {
  it("offers instructions", () => {
    let found = labels("(func (i32.a|")
    ist(found.includes("i32.add"))
    ist(found.includes("i32.and"))
  })

  it("offers local and global instructions", () => {
    let found = labels("(func loc|")
    ist(found.includes("local.get"))
    ist(found.includes("local.tee"))
    ist(found.includes("local"))
  })

  it("offers types", () => {
    ist(labels("(param $x f6|").includes("f64"))
  })

  it("offers snippets for module, func, export, loop and block", () => {
    let found = labels("(|", true)
    for (let name of ["module", "func", "export", "loop", "block", "if"])
      ist(found.includes(name))
  })

  it("adds parentheses to snippets when the word has none", () => {
    let snippet = all("(func\n  loo|)").flatMap(r => r.options).find(o => o.label == "loop" && o.apply)
    ist(snippet)
    let {state: s, cur} = state("(func\n  loo|)", [wast()])
    let target = {state: s, dispatch(tr: any) { this.state = tr.state }} as any
    ;(snippet!.apply as any)(target, snippet, cur - 3, cur)
    ist(target.state.doc.toString().slice(cur - 4, cur - 2), " (")
  })

  it("leaves out snippet parentheses after a (", () => {
    let snippet = all("(func\n  (loo|)").flatMap(r => r.options).find(o => o.label == "loop" && o.apply)
    let {state: s, cur} = state("(func\n  (loo|)", [wast()])
    let target = {state: s, dispatch(tr: any) { this.state = tr.state }} as any
    ;(snippet!.apply as any)(target, snippet, cur - 3, cur)
    ist(target.state.doc.toString().slice(cur - 4, cur + 2), "(loop ")
  })

  // Where the options that have this label start, in code that ends in a word.
  function completed(code: string, label: string) {
    let cur = code.indexOf("|")
    return all(code).filter(r => r.options.some(o => o.label == label))
      .map(r => code.slice(r.from, cur)).join(" ")
  }

  it("completes a word at the start of an indented line", () => {
    ist(completed("(func $f (result i32)\n    unre|", "unreachable"), "unre")
    ist(completed("(func $f (result i32)\n    local.g|", "local.get"), "local.g")
    ist(completed("(module\n  (func $f\n    i32.ad|))", "i32.add"), "i32.ad")
  })

  it("completes a word after another word and a space", () => {
    ist(completed("(func $f\n  else dr|)", "drop"), "dr")
    ist(completed("(local i|", "i32"), "i")
  })

  it("offers control instructions", () => {
    let l = labels("(func $f\n  (b|))")
    for (let name of ["unreachable", "nop", "block", "loop", "end", "br_if", "call_indirect", "drop"])
      ist(l.indexOf(name), -1, ">")
  })

  it("offers no label that is a space or a comma", () => {
    ist(!labels("(func $f\n  (b|))").some(l => /[\s,]/.test(l)))
  })

  it("offers nothing in comments, strings or names", () => {
    ist(labels(";; i32.a|").length, 0)
    ist(labels("(export \"i32.a|\")").length, 0)
    ist(labels("(func $loc|)").length, 0)
  })
})
