// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { IdeCodeEditor } from '../src/client/IdeCodeEditor.tsx'

afterEach(cleanup)

const getClientRects = Range.prototype.getClientRects
beforeAll(() => {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
})
afterAll(() => { Range.prototype.getClientRects = getClientRects })

function surface(content = 'const a = 1\nconst b = 2\n'): {
  onChange: ReturnType<typeof vi.fn<(content: string) => void>>
  onSave: ReturnType<typeof vi.fn<() => void>>
  onCursor: ReturnType<typeof vi.fn<(line: number, column: number) => void>>
  rerender: (props: { content?: string; readOnly?: boolean; language?: string }) => void
} {
  const onChange = vi.fn<(content: string) => void>()
  const onSave = vi.fn<() => void>()
  const onCursor = vi.fn<(line: number, column: number) => void>()
  const result = render(
    <IdeCodeEditor
      content={content}
      language="typescript"
      onChange={onChange}
      onSave={onSave}
      onCursor={onCursor}
      ariaLabel="Source"
    />,
  )
  return {
    onChange, onSave, onCursor,
    rerender: props => result.rerender(
      <IdeCodeEditor
        content={props.content ?? content}
        language={props.language ?? 'typescript'}
        {...(props.readOnly === undefined ? {} : { readOnly: props.readOnly })}
        onChange={onChange}
        onSave={onSave}
        onCursor={onCursor}
        ariaLabel="Source"
      />,
    ),
  }
}

function editor(): EditorView {
  const element = document.querySelector('[data-ide-code-editor] .cm-editor')
  if (!(element instanceof HTMLElement)) throw new Error('CodeMirror did not mount')
  const view = EditorView.findFromDOM(element)
  if (view === null) throw new Error('CodeMirror view is unavailable')
  return view
}

describe('the IDE code surface', () => {
  it('renders the document and numbered gutter through one editor', () => {
    surface('a\nb\nc\n')
    expect(editor().state.doc.toString()).toBe('a\nb\nc\n')
    expect(editor().state.doc.lines).toBe(4)
    const numbers = [...document.querySelectorAll('.cm-lineNumbers .cm-gutterElement')]
    expect(numbers.some(element => element.textContent === '1')).toBe(true)
    expect(numbers.some(element => element.textContent === '3')).toBe(true)
    expect(document.querySelector('.cm-line')?.textContent).toBe('a')
  })

  it('hands each user edit to the owner without recreating the editor', () => {
    const { onChange } = surface('ab')
    const view = editor()
    view.dispatch({ changes: { from: 2, to: 2 }, userEvent: 'delete.backward' })
    expect(onChange).toHaveBeenCalledWith('a')
    onChange.mockClear()
    view.dispatch({ changes: { from: 1, insert: 'b' }, userEvent: 'input.insert' })
    expect(onChange).toHaveBeenCalledWith('ab')
    expect(editor()).toBe(view)
  })

  it('does not report programmatic document replacements to onChange', () => {
    const { onChange, rerender } = surface('old')
    onChange.mockClear()
    rerender({ content: 'new' })
    expect(editor().state.doc.toString()).toBe('new')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('reports the actual selection head in one-based coordinates', () => {
    const { onCursor } = surface('one\ntwo')
    const view = editor()
    view.dispatch({ selection: EditorSelection.cursor(4) })
    expect(onCursor).toHaveBeenLastCalledWith(2, 1)
    view.dispatch({ selection: EditorSelection.cursor(7) })
    expect(onCursor).toHaveBeenLastCalledWith(2, 4)
  })

  it('saves on Ctrl+S and prevents the browser dialog', () => {
    const { onSave } = surface()
    const handled = fireEvent.keyDown(screen.getByLabelText('Source'), { key: 's', ctrlKey: true })
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(handled).toBe(false)
  })

  it('indents with Tab instead of moving focus', () => {
    const { onChange } = surface('ab')
    const view = editor()
    view.dispatch({ selection: EditorSelection.range(0, 2) })
    fireEvent.keyDown(screen.getByLabelText('Source'), { key: 'Tab' })
    expect(onChange).toHaveBeenCalledWith('  ab')
    expect(view.state.selection.main.head).toBe(4)
  })

  it('accepts an external edit while preserving a bounded cursor', () => {
    const { rerender } = surface('abcd')
    const view = editor()
    view.dispatch({ selection: EditorSelection.cursor(4) })
    rerender({ content: 'a' })
    expect(view.state.doc.toString()).toBe('a')
    expect(view.state.selection.main.head).toBe(1)
  })

  it('applies read-only mode without replacing the document', () => {
    const { rerender } = surface('abc')
    const view = editor()
    rerender({ readOnly: true })
    expect(view.state.readOnly).toBe(true)
    expect(view.state.facet(EditorView.editable)).toBe(false)
    rerender({ readOnly: false })
    expect(view.state.readOnly).toBe(false)
    expect(view.state.facet(EditorView.editable)).toBe(true)
  })

  it('reconfigures language support when the file type changes', () => {
    const { rerender } = surface('# Title')
    rerender({ content: '# Title', language: 'markdown' })
    expect(editor().state.doc.toString()).toBe('# Title')
    expect(document.querySelector('[data-ide-code-editor] .cm-editor')).not.toBeNull()
  })
})
