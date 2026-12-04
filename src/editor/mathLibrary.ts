import { nodeKinds, definitionOf, outputPorts, type Kind } from '../graph'
import { mathByKind, operationAliases as aliases, shortcutNames as standard } from '../math/registry'
import { typeName } from '../math/types'

export interface MathItem {
  kind: Kind
  name: string
  group: string
  signature: string
  label: string
  search: string
}

/** 界面按用途分组，同一运算的标量和向量签名可以来自不同的实现模块。 */
function category(name: string, origin: string, id: string): string {
  if (origin === '打包与解包') return origin
  if (origin === '矩阵运算') return origin
  if (
    [
      'sin',
      'cos',
      'tan',
      'asin',
      'acos',
      'atan',
      'atan2',
      'sinh',
      'cosh',
      'tanh',
      'asinh',
      'acosh',
      'atanh',
      'radians',
      'degrees',
    ].includes(name)
  )
    return '三角与角度'
  if (['exp', 'exp2', 'log', 'log2', 'pow', 'sqrt', 'inverseSqrt'].includes(name)) return '指数与对数'
  if (['clamp', 'min', 'max', 'mix', 'saturate', 'step', 'smoothstep'].includes(name)) return '范围与插值'
  if (
    ['ceil', 'floor', 'trunc', 'round', 'fract', 'ldexp', 'quantizeToF16'].includes(name) ||
    /^(frexp|modf)/.test(name)
  )
    return '取整与分解'
  if (
    ['==', '!=', '<', '<=', '>', '>=', '!', '&&', '||', 'select', 'all', 'any'].includes(name) ||
    (id.includes('Bool') && ['&', '|'].includes(name))
  )
    return '比较与逻辑'
  if (['&', '|', '~', '^', '<<', '>>'].includes(name) || /Bit|Zeros|dot4/.test(name)) return '整数与位运算'
  if (
    [
      'dot',
      'length',
      'distance',
      'cross',
      'normalize',
      'reflect',
      'refract',
      'faceForward',
      'Index',
    ].includes(name)
  )
    return '向量与几何'
  if (/^(vec|mat|[iuf]32|bool|bitcast)/.test(name)) return '构造与转换'
  return '算术'
}
export const componentGroup = '组合与拆分'
export function isComponentKind(kind: string): boolean {
  return kind.startsWith('split.') || /^wgsl\.make[ibu]?vec[234]$/.test(kind)
}
/** 预先生成搜索文本和签名，输入关键词时只做过滤。 */
export const mathItems: MathItem[] = nodeKinds.flatMap((kind) => {
  const spec = mathByKind[kind],
    legacy = standard[kind],
    components = isComponentKind(kind)
  if (!spec && !legacy && !components) return []
  const def = definitionOf(kind),
    raw = spec?.name ?? legacy ?? def.en
  const split = kind.startsWith('split.')
  let name = aliases[raw] ?? raw
  if (components) name = split ? 'Split' : 'Combine'
  else if (spec?.id.startsWith('bitcast')) name = 'bitcast'
  else if (spec?.id.startsWith('cast')) name = typeName(spec.output)
  const group = components ? componentGroup : category(name, spec?.group ?? '', spec?.id ?? kind)
  const outputs = outputPorts(kind)
  if (!outputs[0]) throw new Error('运算节点缺少输出端口 ' + kind)
  const result = split
    ? '(' + outputs.map((p) => p.label + ' ' + typeName(p.type)).join(', ') + ')'
    : typeName(outputs[0].type)
  const signature = '(' + def.inputs.map((p) => typeName(p.type)).join(', ') + ') → ' + result
  const vectorName = split ? kind.slice('split.'.length) : spec?.id.slice('make'.length)
  const terms = components
    ? [
        vectorName,
        split
          ? '分离 拆开 拆解 分解 通道 separate decompose break'
          : '构造 合并 拼接 compose merge join construct',
        vectorName?.startsWith('vec') ? 'float' : '',
      ]
    : [group, spec?.group]
  const search = [name, raw, spec?.id ?? kind, def.label, signature, def.en, ...terms].join(' ').toLowerCase()
  return [{ kind, name, group, signature, label: def.label, search }]
})
export const mathGroups = [...new Set(mathItems.map((x) => x.group))]
/** 运算符按完整符号匹配，避免减号或比较符误中签名中的箭头。 */
export function matchesMath(item: MathItem, q: string): boolean {
  return q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((term) => {
      if (/^[+*/%!~<>=&|^×÷−-]+$/.test(term)) {
        const symbol = aliases[term] ?? term
        return item.name === symbol || (symbol === '*' && item.name.includes('×'))
      }
      return item.search.includes(term) || item.group === term
    })
}
