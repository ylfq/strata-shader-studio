import { arg, op, type MathInput, type MathSpec } from './types'

/** 标量浮点运算的 WGSL 定义，逐分量重载由 lift 模块统一生成。 */
const group = '标量数学'
const floatArg = (key: string, value: number, label?: string): MathInput => arg(key, 'scalar', value, label)
const unary = (name: string, label: string, initial = 0.5, wgsl = name + '(a)'): MathSpec =>
  op(name, label, name, group, [floatArg('a', initial)], 'scalar', wgsl)
const binary = (id: string, label: string, name: string, wgsl = name + '(a, b)'): MathSpec =>
  op(id, label, name, group, [floatArg('a', 0.5), floatArg('b', 2)], 'scalar', wgsl)

const threeFloats = (a: number, b: number, c: number, labels: [string, string, string]): MathInput[] => [
  floatArg('a', a, labels[0]),
  floatArg('b', b, labels[1]),
  floatArg('c', c, labels[2]),
]

export const floatMath: MathSpec[] = [
  unary('acos', '反余弦'),
  unary('acosh', '反双曲余弦', 1.5),
  unary('asin', '反正弦'),
  unary('asinh', '反双曲正弦'),
  unary('atan', '反正切'),
  unary('atanh', '反双曲正切'),
  binary('atan2', '双参数反正切', 'atan2', 'atan2(a, b)'),
  unary('tan', '正切'),
  unary('sinh', '双曲正弦'),
  unary('cosh', '双曲余弦'),
  unary('tanh', '双曲正切'),
  unary('degrees', '转为角度'),
  unary('radians', '转为弧度', 30),
  unary('floor', '向下取整'),
  unary('ceil', '向上取整'),
  unary('trunc', '向零取整', 1.75),
  unary('round', '就近取偶', 2.5, 'round(a)'),
  unary('exp', '自然指数'),
  unary('exp2', '二进制指数'),
  unary('log', '自然对数'),
  unary('log2', '二进制对数'),
  unary('sqrt', '平方根'),
  unary('inverseSqrt', '平方根倒数', 0.5, 'inverseSqrt(a)'),
  binary('pow', '幂', 'pow'),
  unary('sign', '符号', -0.5),
  unary('saturate', '饱和限制', 1.25, 'saturate(a)'),
  unary('negate', '取负', 0.5, '(-a)'),
  binary('remainder', '浮点余数', '%', '(a % b)'),
  unary('lengthScalar', '标量长度', -0.5, 'length(a)'),
  binary('distanceScalar', '标量距离', 'distance'),
  op('clamp', '范围限制', 'clamp', group, threeFloats(0.5, 0, 1, ['输入', '下限', '上限']), 'scalar', 'clamp(a, b, c)'),
  op('mixScalar', '线性插值', 'mix', group, threeFloats(0, 1, 0.5, ['起点', '终点', '权重']), 'scalar', 'mix(a, b, c)'),
  op('fma', '乘加', 'fma', group, threeFloats(0.5, 2, 0.25, ['乘数 A', '乘数 B', '加数']), 'scalar', 'fma(a, b, c)'),
  op('step', '阶跃', 'step', group, [floatArg('a', 0.5, '边界'), floatArg('b', 0.75, '输入')], 'scalar', 'step(a, b)'),
  op(
    'smoothstep',
    '平滑阶跃',
    'smoothstep',
    group,
    threeFloats(0, 1, 0.5, ['下边界', '上边界', '输入']),
    'scalar',
    'smoothstep(a, b, c)',
  ),
  // 结构体的各字段分别注册，每个签名只投影一个返回值。
  op('frexpFract', '浮点尾数', 'frexp · fract', group, [floatArg('a', 6)], 'scalar', 'frexp(a).fract'),
  op('frexpExp', '浮点指数', 'frexp · exp', group, [floatArg('a', 6)], 'int', 'frexp(a).exp'),
  // ldexp 分段计算 2 的幂，避免中间值过早溢出。
  op(
    'ldexp',
    '按二次幂缩放',
    'ldexp',
    group,
    [floatArg('a', 0.75, '尾数'), arg('b', 'int', 3, '指数')],
    'scalar',
    'let e = clamp(b, -300, 128); let first = clamp(e, -126, 127); return (a * exp2(f32(first))) * exp2(f32(e - first));',
    { wgslBody: true },
  ),
  op('modfFract', '带符号小数', 'modf · fract', group, [floatArg('a', -2.75)], 'scalar', 'modf(a).fract'),
  op('modfWhole', '整数部分', 'modf · whole', group, [floatArg('a', -2.75)], 'scalar', 'modf(a).whole'),
  unary('quantizeToF16', '半精度量化', 0.3333, 'quantizeToF16(a)'),
  op(
    'selectScalar',
    '条件选择 · 标量',
    'select',
    '比较与逻辑',
    [floatArg('a', 0), floatArg('b', 1), arg('c', 'bool', 1, '条件')],
    'scalar',
    'select(a, b, c)',
  ),
]

const comparisons = [
  ['eq', '等于', '=='],
  ['notEqual', '不等于', '!='],
  ['lessThan', '小于', '<'],
  ['lessEqual', '小于等于', '<='],
  ['greaterThan', '大于', '>'],
  ['greaterEqual', '大于等于', '>='],
] as const
for (const [id, label, sign] of comparisons) {
  floatMath.push(
    op(id + 'Scalar', label, sign, '比较与逻辑', [floatArg('a', 0.25), floatArg('b', 0.5)], 'bool', `(a ${sign} b)`),
  )
}
