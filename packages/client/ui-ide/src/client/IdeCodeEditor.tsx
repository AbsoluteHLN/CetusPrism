/**
 * The IDE's editable source surface.
 *
 * CodeMirror owns the document, caret, selection, scrolling, and language
 * parsing. Keeping them in one viewport prevents separate highlight and input
 * layers from drifting apart under font replacement or scrollbar layout.
 */

import { useEffect, useRef, type ReactNode } from 'react'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { EditorView, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, rectangularSelection } from '@codemirror/view'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete'
import { bracketMatching, HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'
import { sql } from '@codemirror/lang-sql'
import { xml } from '@codemirror/lang-xml'
import { tags } from '@lezer/highlight'
import styles from './IdeWorkspace.module.css'

/** Props for one source document. */
export interface IdeCodeEditorProps {
  /** The file's text. */
  readonly content: string
  /** The syntax language; empty means plain text. */
  readonly language: string
  /** Whether the text may be edited. */
  readonly readOnly?: boolean
  /** The editor's own edit. */
  readonly onChange: (content: string) => void
  /** Write the file back to disk. */
  readonly onSave: () => void
  /** Report the primary selection head. */
  readonly onCursor?: (line: number, column: number) => void
  /** The surface's accessible label. */
  readonly ariaLabel: string
}

const HIGHLIGHT = HighlightStyle.define([
  { tag: tags.keyword, class: 'ideSyntaxKeyword' },
  { tag: tags.string, class: 'ideSyntaxString' },
  { tag: tags.number, class: 'ideSyntaxNumber' },
  { tag: tags.comment, class: 'ideSyntaxComment' },
  { tag: tags.function(tags.variableName), class: 'ideSyntaxFunction' },
  { tag: tags.typeName, class: 'ideSyntaxType' },
  { tag: tags.propertyName, class: 'ideSyntaxProperty' },
  { tag: tags.tagName, class: 'ideSyntaxTag' },
  { tag: tags.attributeName, class: 'ideSyntaxAttribute' },
  { tag: tags.heading, class: 'ideSyntaxHeading' },
])

const BASE: Extension = [
  lineNumbers(),
  history(),
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  highlightActiveLineGutter(),
  highlightActiveLine(),
  bracketMatching(),
  closeBrackets(),
  autocompletion(),
  rectangularSelection(),
  keymap.of([indentWithTab, ...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...completionKeymap]),
]

function languageExtension(language: string): Extension {
  switch (language) {
    case 'typescript':
    case 'javascript':
    case 'jsx':
    case 'tsx': return javascript({ jsx: true, typescript: language === 'typescript' || language === 'tsx' })
    case 'json':
    case 'jsonc': return json()
    case 'css':
    case 'scss':
    case 'less': return css()
    case 'html':
    case 'vue':
    case 'svelte': return html()
    case 'xml':
    case 'svg': return xml()
    case 'markdown':
    case 'mdx': return markdown()
    case 'python': return python()
    case 'sql': return sql()
    default: return []
  }
}

/**
 * Render one CodeMirror document.
 * @param props - the source document and its edit/save callbacks.
 * @returns the editable code surface.
 */
export function IdeCodeEditor(props: IdeCodeEditorProps): ReactNode {
  const { content, language, readOnly = false, onChange, onSave, onCursor, ariaLabel } = props
  const host = useRef<HTMLDivElement>(null)
  const editability = useRef(new Compartment())
  const latest = useRef({ content, onChange, onSave, onCursor, readOnly })
  latest.current = { content, onChange, onSave, onCursor, readOnly }

  useEffect(() => {
    const container = host.current
    if (container === null) return
    const initial = latest.current
    const view = new EditorView({
      state: EditorState.create({
        doc: initial.content,
        extensions: [
          BASE,
          syntaxHighlighting(HIGHLIGHT),
          languageExtension(language),
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
          editability.current.of([
            EditorView.editable.of(!initial.readOnly),
            EditorState.readOnly.of(initial.readOnly),
          ]),
          EditorView.updateListener.of(update => {
            if (update.docChanged && update.transactions.some(tr => (
              tr.docChanged && (tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('undo') || tr.isUserEvent('redo'))
            ))) {
              latest.current.onChange(update.state.doc.toString())
            }
            if (update.selectionSet || update.docChanged) {
              const head = update.state.selection.main.head
              const line = update.state.doc.lineAt(head)
              latest.current.onCursor?.(line.number, head - line.from + 1)
            }
          }),
          EditorView.domEventHandlers({
            keydown(event: KeyboardEvent) {
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                event.preventDefault()
                latest.current.onSave()
                return true
              }
              return false
            },
          }),
        ],
      }),
      parent: container,
    })
    const head = view.state.selection.main.head
    const line = view.state.doc.lineAt(head)
    latest.current.onCursor?.(line.number, head - line.from + 1)
    return () => { view.destroy() }
  }, [ariaLabel, language])

  useEffect(() => {
    const container = host.current
    if (container === null) return
    const view = EditorView.findFromDOM(container)
    if (view === null) return
    const current = view.state.doc.toString()
    if (current !== content) {
      const cursor = view.state.selection.main.head
      view.dispatch({
        changes: { from: 0, to: current.length, insert: content },
        selection: { anchor: Math.min(cursor, content.length) },
      })
    }
    const effects = []
    if (view.state.readOnly !== readOnly) effects.push(EditorState.readOnly.of(readOnly))
    if (view.state.facet(EditorView.editable) !== !readOnly) effects.push(EditorView.editable.of(!readOnly))
    if (effects.length > 0) view.dispatch({ effects: editability.current.reconfigure(effects) })
  }, [content, readOnly])

  return <div ref={host} className={styles.cmEditor} data-ide-code-editor="" />
}
