import { arg, op, components, typeName, vectorTypes, type MathSpec } from './types'

export const packingMath: MathSpec[] = []
const packingGroup = '打包与解包'

function shaderPack(parts: string[], bits: number): string {
  return parts.map((v, i) => `((${v} & ${2 ** bits - 1}u) << ${i * bits}u)`).join(' | ')
}
function shaderPart(i: number, bits: number, signed: boolean): string {
  const value = `((a >> ${i * bits}u) & ${2 ** bits - 1}u)`
  if (!signed) return value
  const sign = 2 ** (bits - 1)
  return `(i32(${value} ^ ${sign}u) - ${sign})`
}

for (const size of [2, 4] as const)
  for (const signed of [false, true]) {
    const bits = 32 / size
    const name = `${size}x${bits}${signed ? 's' : 'u'}norm`
    const type = vectorTypes.scalar[size]
    packingMath.push(
      op('pack' + name, '打包归一化向量', 'pack' + name, packingGroup, [arg('a', type, 0.5)], 'uint', `pack${name}(a)`),
    )
    packingMath.push(
      op(
        'unpack' + name,
        '解包归一化向量',
        'unpack' + name,
        packingGroup,
        [arg('a', 'uint', 0)],
        type,
        `unpack${name}(a)`,
      ),
    )
  }

for (const signed of [false, true]) {
  const family = signed ? 'int' : 'uint'
  const type = vectorTypes[family][4],
    suffix = signed ? 'I8' : 'U8'
  for (const clamp of [false, true]) {
    const name = 'pack4x' + suffix + (clamp ? 'Clamp' : '')
    const parts = components.map(lane => {
      if (!clamp) return 'a.' + lane
      return signed ? `clamp(a.${lane}, -128, 127)` : `min(a.${lane}, 255u)`
    })
    const wg = shaderPack(
      parts.map(v => (signed ? `bitcast<u32>(${v})` : v)),
      8,
    )
    packingMath.push(
      op(name, clamp ? '限幅打包整数' : '打包整数', name, packingGroup, [arg('a', type, [1, 2, 3, 4])], 'uint', wg),
    )
  }
  const name = 'unpack4x' + suffix
  const lanes = components.map((_, i) => shaderPart(i, 8, signed)).join(', ')
  packingMath.push(
    op(name, '解包整数', name, packingGroup, [arg('a', 'uint', 0x04030201)], type, `${typeName(type)}(${lanes})`),
  )
}

packingMath.push(
  op(
    'pack2x16float',
    '打包半精度浮点数',
    'pack2x16float',
    packingGroup,
    [arg('a', 'uv', [1, 0.5])],
    'uint',
    'pack2x16float(a)',
  ),
)
packingMath.push(
  op(
    'unpack2x16float',
    '解包半精度浮点数',
    'unpack2x16float',
    packingGroup,
    [arg('a', 'uint', 0x38003c00)],
    'uv',
    'unpack2x16float(a)',
  ),
)
