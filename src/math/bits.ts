import { arg, op, scalarTypes, scalarWgsl, type MathInput, type MathSpec, type MathType } from './types'

/** 整数、布尔、类型转换和压缩点积的标量 WGSL 签名。 */
export const bitMath: MathSpec[] = []
const group = '整数与位运算'

const addSpec = (
  id: string,
  label: string,
  name: string,
  inputs: MathInput[],
  type: MathType,
  wgsl: string,
  options: Pick<MathSpec, 'wgslBody'> = {},
): void => {
  bitMath.push(op(id, label, name, group, inputs, type, wgsl, options))
}

for (const type of ['int', 'uint'] as const) {
  const signed = type === 'int'
  const suffix = signed ? 'I32' : 'U32',
    tag = signed ? 'i32' : 'u32'
  const a = arg('a', type, signed ? -19 : 19),
    b = arg('b', type, 3)
  const register = (
    id: string,
    label: string,
    name: string,
    inputs: MathInput[],
    wgsl: string,
    output: MathType = type,
  ): void => addSpec(id + suffix, label + ' · ' + tag, name, inputs, output, wgsl)

  register('value', '整数', tag, [a], 'a')
  const arithmetic = [
    ['add', '加法', '+'],
    ['subtract', '减法', '-'],
    ['product', '乘法', '*'],
  ] as const
  for (const [id, label, symbol] of arithmetic) {
    register(id, label, symbol, [a, b], `(a ${symbol} b)`)
  }
  if (signed) {
    register('negate', '取负', '-', [a], '(-a)')
    register('sign', '符号', 'sign', [a], 'sign(a)')
  }
  register('abs', '绝对值', 'abs', [a], 'abs(a)')
  register('divide', '除法', '/', [a, b], '(a / b)')
  register('remainder', '余数', '%', [a, b], '(a % b)')
  register('min', '最小值', 'min', [a, b], 'min(a, b)')
  register('max', '最大值', 'max', [a, b], 'max(a, b)')
  register('clamp', '范围限制', 'clamp', [a, arg('b', type, 0), arg('c', type, 8)], 'clamp(a, b, c)')
  register('select', '条件选择', 'select', [a, b, arg('c', 'bool', 1, '条件')], 'select(a, b, c)')

  const comparisons = [
    ['eq', '等于', '=='],
    ['notEqual', '不等于', '!='],
    ['lessThan', '小于', '<'],
    ['lessEqual', '小于等于', '<='],
    ['greaterThan', '大于', '>'],
    ['greaterEqual', '大于等于', '>='],
  ] as const
  for (const [id, label, sign] of comparisons) {
    register(id, label, sign, [a, b], `(a ${sign} b)`, 'bool')
  }
  register('bitAnd', '按位与', '&', [a, b], '(a & b)')
  register('bitOr', '按位或', '|', [a, b], '(a | b)')
  register('bitXor', '按位异或', '^', [a, b], '(a ^ b)')
  register('bitNot', '按位取反', '~', [a], '(~a)')
  const shift = arg('b', 'uint', 3, '位移')
  register('shiftLeft', '左移', '<<', [a, shift], '(a << (b & 31u))')
  register('shiftRight', '右移', '>>', [a, shift], '(a >> (b & 31u))')

  register('countLeadingZeros', '前导零计数', 'countLeadingZeros', [a], 'countLeadingZeros(a)')
  register('countTrailingZeros', '尾随零计数', 'countTrailingZeros', [a], 'countTrailingZeros(a)')
  register('countOneBits', '置位数', 'countOneBits', [a], 'countOneBits(a)')
  register('firstLeadingBit', '最高有效位', 'firstLeadingBit', [a], 'firstLeadingBit(a)')
  register('firstTrailingBit', '最低有效位', 'firstTrailingBit', [a], 'firstTrailingBit(a)')
  register('reverseBits', '位序反转', 'reverseBits', [a], 'reverseBits(a)')
  register(
    'extractBits',
    '提取位段',
    'extractBits',
    [a, arg('b', 'uint', 2, '偏移'), arg('c', 'uint', 4, '位数')],
    `select(extractBits(a, min(b, 31u), min(c, 32u - min(b, 32u))), ${tag}(0), b >= 32u || c == 0u)`,
  )
  register(
    'insertBits',
    '替换位段',
    'insertBits',
    [a, b, arg('c', 'uint', 2, '偏移'), arg('d', 'uint', 4, '位数')],
    'insertBits(a, b, min(c, 32u), min(d, 32u - min(c, 32u)))',
  )
}

const truth = arg('a', 'bool', 1),
  other = arg('b', 'bool', 0)
addSpec('valueBool', '布尔值', 'bool', [truth], 'bool', 'a')
addSpec('logicalNot', '逻辑非', '!', [truth], 'bool', '(!a)')
for (const [id, label, symbol] of [
  ['logicalAnd', '逻辑与', '&&'],
  ['logicalOr', '逻辑或', '||'],
  ['eqBool', '布尔相等', '=='],
  ['notEqualBool', '布尔不等', '!='],
] as const) {
  addSpec(id, label, symbol, [truth, other], 'bool', `(a ${symbol} b)`)
}
addSpec('andBool', '非短路与', '&', [truth, other], 'bool', '(a & b)')
addSpec('orBool', '非短路或', '|', [truth, other], 'bool', '(a | b)')
addSpec('allBool', '全部为真 · 标量', 'all', [truth], 'bool', 'all(a)')
addSpec('anyBool', '任一为真 · 标量', 'any', [truth], 'bool', 'any(a)')
addSpec('selectBool', '条件选择 · 布尔', 'select', [truth, other, arg('c', 'bool', 1, '条件')], 'bool', 'select(a, b, c)')

const tag = { scalar: 'F32', int: 'I32', uint: 'U32', bool: 'Bool' }
for (const from of scalarTypes)
  for (const to of scalarTypes) {
    if (from === to) continue
    addSpec(
      'cast' + tag[from] + 'To' + tag[to],
      '类型转换 · ' + scalarWgsl[from] + ' → ' + scalarWgsl[to],
      scalarWgsl[to] + '(' + scalarWgsl[from] + ')',
      [arg('a', from, 1)],
      to,
      scalarWgsl[to] + '(a)',
    )
  }

const numeric = ['scalar', 'int', 'uint'] as const
for (const from of numeric)
  for (const to of numeric) {
    if (from === to) continue
    addSpec(
      'bitcast' + tag[from] + 'To' + tag[to],
      '位重解释 · ' + scalarWgsl[from] + ' → ' + scalarWgsl[to],
      'bitcast<' + scalarWgsl[to] + '>',
      [arg('a', from, from === 'scalar' ? 1 : 1065353216)],
      to,
      'bitcast<' + scalarWgsl[to] + '>(a)',
    )
  }

// 逐字节提取并按需扩展符号位，使压缩点积在任意 WebGPU 设备上都稳定可用。
for (const signed of [false, true]) {
  const name = signed ? 'dot4I8Packed' : 'dot4U8Packed'
  const read = (argName: string): string => {
    const byte = `((${argName} >> shift) & 255u)`
    return !signed ? byte : `(bitcast<i32>(${byte} << 24u) >> 24u)`
  }
  addSpec(
    name,
    '四通道点积 · ' + (signed ? 'i8' : 'u8'),
    name,
    [arg('a', 'uint', 0x01020304), arg('b', 'uint', 0x02030405)],
    signed ? 'int' : 'uint',
    `var result: ${signed ? 'i32' : 'u32'} = 0;
     for (var shift = 0u; shift < 32u; shift += 8u) { result += ${read('a')} * ${read('b')}; } return result;`,
    { wgslBody: true },
  )
}
