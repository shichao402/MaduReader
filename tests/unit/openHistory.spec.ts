import { describe, expect, it } from 'vitest'
import { mergeHistory, recordOpenHistory } from '../../src/lib/openHistory'

describe('open history', () => {
  it('keeps at most 5 entries, newest first', () => {
    let list: string[] = []
    for (let i = 1; i <= 7; i++) list = mergeHistory(list, `/docs/${i}.md`)
    expect(list).toEqual(['/docs/7.md', '/docs/6.md', '/docs/5.md', '/docs/4.md', '/docs/3.md'])
  })
  it('deduplicates case-insensitively for windows paths', () => {
    const list = mergeHistory(['D:\\Notes\\README.md', 'D:/notes/a.md'], 'd:/NOTES/readme.MD')
    expect(list).toEqual(['d:/NOTES/readme.MD', 'D:/notes/a.md'])
  })
  it('ignores empty input', () => {
    expect(mergeHistory(['/a.md'], '   ')).toEqual(['/a.md'])
  })
  it('records per-kind without touching the other list', () => {
    const data = recordOpenHistory({ file: ['/a.md'], directory: ['/docs'] }, 'directory', '/other')
    expect(data.file).toEqual(['/a.md'])
    expect(data.directory).toEqual(['/other', '/docs'])
  })
})
