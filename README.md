<!-- NOTE: README.md is generated from src/README.md -->

# @codemirror/lang-wast [![NPM version](https://img.shields.io/npm/v/@codemirror/lang-wast.svg)](https://www.npmjs.org/package/@codemirror/lang-wast)

## Exercism's fork

This is Exercism's fork of [@codemirror/lang-wast](https://code.haverbeke.berlin/codemirror/lang-wast).
Exercism uses it in the WebAssembly editor on [exercism.org](https://exercism.org).
It is published on npm as `@exercism/codemirror-lang-wast`.
Our changes are on the `exercism` branch, and the `main` branch follows upstream.
Below this section, the README is upstream's.

The fork adds completion for keywords, instructions, types, snippets and the `$` names declared in the file.
Its grammar marks declared names as `Definition` nodes and called functions as `Callee` nodes, so completion can find them.

### Install

```
npm install @exercism/codemirror-lang-wast
```

### Building and testing

To build and test it from a checkout, run `npm install` (which also builds the package), then `npm test`.

### Contributing

Contributions to this fork follow the Exercism [Code of Conduct](https://exercism.org/docs/using/legal/code-of-conduct).
Please read about how to [contribute to Exercism](https://exercism.org/docs/building).

---

[ [**WEBSITE**](https://codemirror.net/) | [**ISSUES**](https://code.haverbeke.berlin/codemirror/dev/issues) | [**FORUM**](https://discuss.codemirror.net/c/next/) | [**CHANGELOG**](https://code.haverbeke.berlin/codemirror/lang-wast/src/branch/main/CHANGELOG.md) ]

This package implements WebAssembly Text Format language support for
the [CodeMirror](https://codemirror.net/) code editor.

The [project page](https://codemirror.net/) has more information, a
number of [examples](https://codemirror.net/examples/) and the
[documentation](https://codemirror.net/docs/).

This code is released under an
[MIT license](https://code.haverbeke.berlin/codemirror/lang-wast/tree/main/LICENSE).

We aim to be an inclusive, welcoming community. To make that explicit,
we have a [code of
conduct](http://contributor-covenant.org/version/1/1/0/) that applies
to communication around the project.

## Usage

```javascript
import {EditorView, basicSetup} from "codemirror"
import {wast} from "@exercism/codemirror-lang-wast"

const view = new EditorView({
  parent: document.body,
  doc: `(call $log (i32.const 0) (i32.const 13))`,
  extensions: [basicSetup, wast()]
})
```

## API Reference

<dl>
<dt id="user-content-wast">
  <code><strong><a href="#user-content-wast">wast</a></strong>() → <a href="https://codemirror.net/docs/ref#language.LanguageSupport">LanguageSupport</a></code></dt>

<dd></dd>
<dt id="user-content-wastlanguage">
  <code><strong><a href="#user-content-wastlanguage">wastLanguage</a></strong>: <a href="https://codemirror.net/docs/ref#language.LRLanguage">LRLanguage</a></code></dt>

<dd></dd>
</dl>
