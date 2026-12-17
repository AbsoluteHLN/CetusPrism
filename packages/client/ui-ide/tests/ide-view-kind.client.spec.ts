import { describe, expect, it } from 'vitest'
import { ideMimeType, ideViewKind, ideViewUsesTextRead } from '../src/client/ide-view-kind.ts'

describe('IDE view kind routing', () => {
  it('keeps source edits on text-like suffixes', () => {
    expect(ideViewKind('/project/a.ts')).toBe('text')
    expect(ideViewKind('/project/readme.md')).toBe('markdown')
    expect(ideViewKind('/project/page.html')).toBe('html')
    expect(ideViewUsesTextRead('markdown')).toBe(true)
  })

  it('routes binary media through readBytes', () => {
    expect(ideViewKind('/project/logo.png')).toBe('image')
    expect(ideViewKind('/project/manual.pdf')).toBe('pdf')
    expect(ideViewKind('/project/clip.mp4')).toBe('video')
    expect(ideViewUsesTextRead('image')).toBe(false)
    expect(ideMimeType('/project/logo.png')).toBe('image/png')
  })

  it('recognizes additional browser-supported media', () => {
    expect(ideViewKind('/project/photo.avif')).toBe('image')
    expect(ideViewKind('/project/movie.mkv')).toBe('video')
    expect(ideViewKind('/project/voice.opus')).toBe('audio')
    expect(ideMimeType('/project/movie.mkv')).toBe('video/x-matroska')
    expect(ideMimeType('/project/voice.opus')).toBe('audio/ogg')
  })

  it('does not decode unsupported binary formats as text', () => {
    expect(ideViewKind('/project/archive.zip')).toBe('binary')
    expect(ideViewKind('/project/report.docx')).toBe('binary')
    expect(ideViewUsesTextRead('binary')).toBe(false)
  })
})
