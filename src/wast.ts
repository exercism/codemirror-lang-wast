import {delimitedIndent, indentNodeProp, foldNodeProp, foldInside, LRLanguage, LanguageSupport} from "@codemirror/language"
import {styleTags, tags as t} from "@lezer/highlight"
import {parser} from "./wast.grammar"
import {keywordCompletionSource, localCompletionSource} from "./complete"

export {keywordCompletionSource, localCompletionSource, snippets, instructions, keywords, types} from "./complete"

export const wastLanguage = LRLanguage.define({
  name: "wast",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        App: delimitedIndent({closing: ")", align: false})
      }),
      foldNodeProp.add({
        App: foldInside,
        BlockComment(tree) { return {from: tree.from + 2, to: tree.to - 2} }
      }),
      styleTags({
        Keyword: t.keyword,
        Type: t.typeName,
        Number: t.number,
        String: t.string,
        Identifier: t.variableName,
        Definition: t.definition(t.variableName),
        Callee: t.function(t.variableName),
        LineComment: t.lineComment,
        BlockComment: t.blockComment,
        "( )": t.paren
      })
    ]
  }),
  languageData: {
    commentTokens: {line: ";;", block: {open: "(;", close: ";)"}},
    closeBrackets: {brackets: ["(", '"']}
  }
})

/// WebAssembly text format support. Includes completion for
/// keywords, instructions, types, snippets and the `$` names declared
/// in the file.
export function wast() {
  return new LanguageSupport(wastLanguage, [
    wastLanguage.data.of({autocomplete: keywordCompletionSource}),
    wastLanguage.data.of({autocomplete: localCompletionSource})
  ])
}
