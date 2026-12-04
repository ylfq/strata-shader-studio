import { floatMath } from './float'
import { bitMath } from './bits'
import {
  arg,
  op,
  components,
  laneCount,
  laneType,
  scalarWgsl,
  typeName,
  vectorTypes,
  widths,
  type MathSpec,
  type Width,
} from './types'

export const vectorGroup = '向量运算'
export const liftedMath: MathSpec[] = []

// 编辑器已单独注册快捷节点的标量版本，这组模板只用于生成相同运算的向量签名。
const unary = (name: string, label: string): MathSpec =>
  op(name, label, name, vectorGroup, [arg('a', 'scalar', 0.5)], 'scalar', `${name}(a)`)
const binary = (id: string, label: string, name: string, expression: string): MathSpec =>
  op(id, label, name, vectorGroup, [arg('a', 'scalar', 0.5), arg('b', 'scalar', 1)], 'scalar', expression)

const shortcutTemplates: MathSpec[] = [
  unary('sin', '正弦'),
  unary('cos', '余弦'),
  unary('abs', '绝对值'),
  unary('fract', '小数部分'),
  binary('add', '相加', '+', '(a + b)'),
  binary('subtract', '相减', '−', '(a - b)'),
  binary('product', '相乘', '×', '(a * b)'),
  binary('divide', '相除', '÷', '(a / b)'),
  binary('min', '最小值', 'min', 'min(a, b)'),
  binary('max', '最大值', 'max', 'max(a, b)'),
]

interface ShaderExpression {
  expression: string
  prelude?: string | undefined
}

/**
 * 逐分量调用标量 WGSL 实现。固定参数直接引用原值，其余参数按当前分量读取。
 * 简单表达式可内联，包含局部变量或分支的函数体额外声明辅助函数。
 */
function vectorShader(spec: MathSpec, size: Width, scalarInputs: ReadonlySet<number>): ShaderExpression {
  const body = spec.wgslBody
  const family = laneType(spec.output)
  const constructor = typeName(vectorTypes[family][size])
  const helperName = 'sv_' + spec.id
  const lanes = components.slice(0, size).map(component => {
    const args = spec.inputs.map((input, index) => input.key + (scalarInputs.has(index) ? '' : '.' + component))
    if (body) return `${helperName}(${args.join(', ')})`

    // 仅替换完整的形参名，保留结构体字段和更长的标识符。
    const identifiers = new Map(spec.inputs.map((input, index) => [input.key, args[index]]))
    return spec.wgsl.replace(/(?<![.\w])[a-zA-Z_]\w*/g, name => identifiers.get(name) ?? name)
  })

  let prelude: string | undefined
  if (body) {
    const parameters = spec.inputs.map(input => `${input.key}: ${scalarWgsl[laneType(input.type)]}`).join(', ')
    prelude = `fn ${helperName}(${parameters}) -> ${scalarWgsl[family]} {\n${spec.wgsl}\n}`
  }
  return { expression: `${constructor}(${lanes.join(', ')})`, prelude }
}

function lift(spec: MathSpec, size: Width, scalarInputs: ReadonlySet<number>, suffix = ''): MathSpec {
  const inputs = spec.inputs.map((input, index) =>
    scalarInputs.has(index)
      ? input
      : arg(input.key, vectorTypes[laneType(input.type)][size], input.defaults[0]!, input.label),
  )
  const wgsl = vectorShader(spec, size, scalarInputs)
  return op(
    `${spec.id}Vec${size}${suffix}`,
    spec.label,
    spec.name,
    vectorGroup,
    inputs,
    vectorTypes[laneType(spec.output)][size],
    wgsl.expression,
    { description: spec.description, wgslPrelude: wgsl.prelude },
  )
}

// 归约运算有独立的向量定义，短路逻辑和压缩点积只接受标量。
const scalarOnly = new Set([
  'lengthScalar',
  'distanceScalar',
  'allBool',
  'anyBool',
  'logicalAnd',
  'logicalOr',
  'dot4I8Packed',
  'dot4U8Packed',
])
const mixedArithmetic = /^(add|subtract|product|divide|remainder)(I32|U32)?$/
for (const spec of [...shortcutTemplates, ...floatMath, ...bitMath]) {
  if (scalarOnly.has(spec.id) || laneCount(spec.output) !== 1 || spec.inputs.some(input => laneCount(input.type) !== 1))
    continue

  // 位段的偏移和宽度始终为标量；插值、选择和四则运算另有混合签名。
  const fixed = new Set<number>()
  if (spec.name === 'extractBits') {
    fixed.add(1)
    fixed.add(2)
  }
  if (spec.name === 'insertBits') {
    fixed.add(2)
    fixed.add(3)
  }
  for (const size of widths) {
    liftedMath.push(lift(spec, size, fixed))
    if (spec.name === 'mix' || spec.name === 'select') liftedMath.push(lift(spec, size, new Set([2]), 'ScalarControl'))
    if (mixedArithmetic.test(spec.id)) {
      liftedMath.push(lift(spec, size, new Set([0]), 'ScalarLeft'))
      liftedMath.push(lift(spec, size, new Set([1]), 'ScalarRight'))
    }
  }
}
