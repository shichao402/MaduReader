// 多根工作区的路径工具：判断路径属于哪个根目录、算相对路径、给根目录取显示名。
// 大小写规则和文件树一致：Windows 盘符/UNC 路径不区分大小写，POSIX 路径区分大小写。

function slashed(path: string): string {
  return path.replace(/\\/g, '/')
}

function trimmedRoot(root: string): string {
  const value = slashed(root)
  return value === '/' ? '/' : value.replace(/\/+$/, '')
}

/** 把绝对路径转成相对 root 的路径，统一用正斜杠；不在 root 内时原样返回。 */
export function toRelative(path: string, root: string): string {
  const p = slashed(path)
  const slashedRoot = slashed(root)
  const r = trimmedRoot(root)
  const prefix = r === '/' ? '/' : `${r}/`
  const windowsRoot = /^[a-z]:\//i.test(slashedRoot) || r.startsWith('//')
  const matches = windowsRoot
    ? p.toLowerCase().startsWith(prefix.toLowerCase())
    : p.startsWith(prefix)

  if (r && matches) return p.slice(prefix.length)
  return p
}

/** 路径所在的根目录；根目录互相嵌套时取最深的那个，不在任何根内返回 null。 */
export function containingRoot(path: string, roots: readonly string[]): string | null {
  const p = slashed(path)
  let best: string | null = null
  for (const root of roots) {
    if (!root || toRelative(p, root) === p) continue
    if (best === null || trimmedRoot(root).length > trimmedRoot(best).length) best = root
  }
  return best
}

/** 相对所属根目录的路径；不在任何根内时 relative 是统一斜杠后的完整路径。 */
export function relativeToRoots(path: string, roots: readonly string[]): { root: string | null; relative: string } {
  const root = containingRoot(path, roots)
  return { root, relative: root ? toRelative(path, root) : slashed(path) }
}

/** 根目录显示名：取最后一段；盘符根显示 D:，POSIX 根显示 /。 */
export function rootDisplayName(root: string): string {
  const value = trimmedRoot(root)
  if (value === '/') return '/'
  return value.split('/').filter(Boolean).pop() || value
}

/** 根目录的上级路径，仅用于同名根目录时区分显示。 */
export function rootParentLabel(root: string): string {
  const value = trimmedRoot(root)
  const index = value.lastIndexOf('/')
  return index > 0 ? value.slice(0, index) : ''
}

/**
 * 每个根目录的简短可区分标签：名字不冲突时就是目录名；
 * 同名（不区分大小写）时加上一级目录名，如 `projA/docs`；仍冲突则用完整路径。
 */
export function rootLabels(roots: readonly string[]): Map<string, string> {
  const key = (value: string) => value.toLowerCase()
  const count = (labels: string[]) => labels.reduce((map, label) => map.set(key(label), (map.get(key(label)) ?? 0) + 1), new Map<string, number>())
  const names = roots.map(rootDisplayName)
  const nameCounts = count(names)
  const withParent = roots.map((root, index) => {
    if ((nameCounts.get(key(names[index])) ?? 0) < 2) return names[index]
    const parent = rootDisplayName(rootParentLabel(root) || root)
    return parent && parent !== names[index] ? `${parent}/${names[index]}` : trimmedRoot(root)
  })
  const labelCounts = count(withParent)
  return new Map(roots.map((root, index) => [
    root,
    (labelCounts.get(key(withParent[index])) ?? 0) > 1 ? trimmedRoot(root) : withParent[index],
  ]))
}
