import { describe, expect, it } from 'vitest'
import { normalizeInputPath } from '../../src/lib/pathNormalization'

describe('normalizeInputPath', () => {
  it.each([
    ['', ''],
    ['   ', ''],
    ['"D:\\notes\\README.md"', 'D:/notes/README.md'],
    ["'/Users/me/notes'", '/Users/me/notes'],
    ['D:\\notes\\\\README.md', 'D:/notes/README.md'],
    ['D:\\notes\\.\\README.md', 'D:/notes/README.md'],
    ['D:\\notes\\sub\\..\\README.md', 'D:/notes/README.md'],
    ['D:\\notes\\..\\..\\README.md', 'D:/README.md'],
    ['/Users/me/docs/../notes', '/Users/me/notes'],
    ['/../../notes', '/notes'],
    ['\\\\server\\share\\docs\\a.md', '//server/share/docs/a.md'],
    ['\\\\?\\UNC\\server\\share\\a.md', '//server/share/a.md'],
    ['\\\\?\\D:\\notes\\a.md', 'D:/notes/a.md'],
    ['D:\\', 'D:/'],
    ['/', '/'],
    ['//', '//'],
    ['D:\\notes\\', 'D:/notes'],
  ])('normalizes %s into %s', (input, expected) => {
    expect(normalizeInputPath(input)).toBe(expected)
  })
  it('keeps drive letter case and UNC prefix intact', () => {
    expect(normalizeInputPath('d:\\Notes\\A.MD')).toBe('d:/Notes/A.MD')
    expect(normalizeInputPath('\\\\SERVER\\Share\\a.md')).toBe('//SERVER/Share/a.md')
  })
  it('keeps relative paths without inventing a root', () => {
    expect(normalizeInputPath('notes\\a.md')).toBe('notes/a.md')
    expect(normalizeInputPath('../a.md')).toBe('../a.md')
  })
})
