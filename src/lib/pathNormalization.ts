// 用户手动输入路径的标准化：只做「输入层面」的清洗，不做文件系统探测，也不猜测不存在的路径。
// - 去掉包裹用的成对引号（从资源管理器复制路径时常见）
// - 统一分隔符为正斜杠，合并连续斜杠
// - 折叠 . 与 .. 段（不越过盘符根 / POSIX 根 / UNC 前缀）
// - 保留盘符大小写、UNC 前缀与 POSIX 根，去掉多余的尾部斜杠
// 前端 store 的 normalizePath 仍会再做一次自己的规范化，这里仅保证交给下游的路径干净。

const WINDOWS_VERBATIM = /^[\\/]{2}\?[\\/](UNC[\\/])?/i

/** 合并「路径标准化」所需的全部清洗，返回空字符串表示输入无效。 */
export function normalizeInputPath(raw: string): string {
  let path = raw.trim()
  if (!path) return ''
  if (path.length >= 2 && ((path.startsWith('"') && path.endsWith('"')) || (path.startsWith("'") && path.endsWith("'")))) {
    path = path.slice(1, -1).trim()
  }
  if (!path) return ''

  // 剥离 Windows 的 \\?\ 前缀：UNC 形式还原成普通 UNC 路径，其余按原样继续处理。
  const verbatim = path.match(WINDOWS_VERBATIM)
  if (verbatim) {
    path = path.slice(verbatim[0].length)
    if (verbatim[1]) path = `//${path}`
  }

  path = path.replace(/\\/g, '/')

  // 抽出不可被 '..' 越过的根前缀：POSIX '/'、Windows 盘符 'D:/'、UNC '//server/share'。
  let prefix = ''
  if (path.startsWith('//')) {
    prefix = '//'
    path = path.slice(2)
  } else if (path.startsWith('/')) {
    prefix = '/'
    path = path.slice(1)
  } else if (/^[a-z]:\//i.test(path)) {
    prefix = path.slice(0, 3)
    path = path.slice(3)
  }

  // UNC 的 server/share 两段属于根的一部分，同样不允许被 '..' 越过。
  if (prefix === '//' && path) {
    const parts = path.split('/')
    const rootParts: string[] = []
    while (parts.length && rootParts.length < 2) {
      const part = parts.shift() ?? ''
      if (!part || part === '.') continue
      rootParts.push(part)
    }
    if (rootParts.length) prefix += rootParts.join('/')
    path = parts.join('/')
  }

  const absolute = prefix !== ''
  const segments: string[] = []
  for (const segment of path.split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') {
      // 绝对路径的根之上不能再退；相对路径允许多余的 .. 保留。
      const canPop = segments.length > 0 && segments[segments.length - 1] !== '..'
      if (canPop) segments.pop()
      else if (!absolute) segments.push('..')
      continue
    }
    segments.push(segment)
  }
  const body = segments.join('/')

  if (prefix === '/') return `/${body}`
  if (prefix === '//') return '//'
  if (prefix.startsWith('//')) return body ? `${prefix}/${body}` : `${prefix}/`
  if (/^[a-z]:\/$/i.test(prefix)) return `${prefix}${body}`
  return body
}
