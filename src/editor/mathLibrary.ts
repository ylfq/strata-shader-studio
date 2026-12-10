import { definitionOf, formatSignature, nodeDefinitions, type Kind, type NodeSignature } from '../graph'

/** 搜索输入中常见的全角/Unicode 数学符号别名。 */
const symbolAliases: Partial<Record<string, string>> = {
  '−': '-',
  '×': '*',
  '÷': '/',
}

export interface MathItem {
  /** 条目唯一标识（多态节点为 `${kind}:${signatureId}`）。 */
  key: string
  kind: Kind
  signatureId: string
  name: string
  group: string
  signature: string
  label: string
  component: boolean
  quickSearch: boolean
  search: string
}

export const componentGroup = '组合与拆分'

export function isComponentKind(kind: Kind): boolean {
  return Boolean(definitionOf(kind).library?.component)
}

function buildItem(def: (typeof nodeDefinitions)[number], sig: NodeSignature): MathItem {
  const meta = def.library!
  const signature = formatSignature(sig)
  const label = sig.label ?? def.label
  const en = sig.en ?? def.en
  const search = [meta.name, def.kind, sig.id, label, signature, en, meta.group, ...(meta.search ?? [])]
    .join(' ')
    .toLowerCase()
  return {
    key: `${def.kind}:${sig.id}`,
    kind: def.kind,
    signatureId: sig.id,
    name: meta.name,
    group: meta.group,
    signature,
    label,
    component: Boolean(meta.component),
    quickSearch: meta.quickSearch ?? true,
    search,
  }
}

/** 从单 kind 多态节点的 signatures 直接生成运算库条目，无需再按 900+ 独立 kind 反推家族。 */
export const mathItems: MathItem[] = nodeDefinitions.flatMap(def =>
  def.library ? def.signatures.map(sig => buildItem(def, sig)) : [],
)

export const mathGroups = [...new Set(mathItems.map(x => x.group))]

/** 运算符按完整符号匹配，避免减号或比较符误中签名中的箭头。 */
export function matchesMath(item: MathItem, q: string): boolean {
  return q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every(term => {
      if (/^[+*/%!~<>=&|^×÷−-]+$/.test(term)) {
        const symbol = symbolAliases[term] ?? term
        return item.name === symbol
      }
      return item.search.includes(term) || item.group === term
    })
}
