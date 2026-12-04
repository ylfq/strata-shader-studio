import {
  arg,
  op,
  argumentKeys,
  components,
  shortVector,
  scalarTypes,
  typeName,
  unit,
  vectorTypes,
  widths,
  type MathSpec,
} from './types'
import { liftedMath, vectorGroup } from './lift'
import { matrixMath } from './matrix'
import { packingMath } from './packing'

const geometryMath: MathSpec[] = []

// 构造、广播、索引和归约都依赖向量宽度，逐个标量族注册相应签名。
for (const size of widths) {
  const lanes = components.slice(0, size)
  for (const family of scalarTypes) {
    const type = vectorTypes[family][size]
    const wg = typeName(type)
    const tag = shortVector(family, size)
    const params = argumentKeys.slice(0, size)
    const inputs = params.map((key, i) => arg(key, family, Number(i === 0), lanes[i]!.toUpperCase()))
    geometryMath.push(
      op(
        `make${tag}`,
        '组合 ' + tag.replace('vec', 'Vec').replace(/^[ibu]/, ch => ch.toUpperCase()),
        wg,
        '组合与拆分',
        inputs,
        type,
        `${wg}(${params.join(', ')})`,
      ),
    )
    geometryMath.push(op(`splat${tag}`, '广播标量', wg, vectorGroup, [arg('a', family, 1)], type, `${wg}(a)`))
    geometryMath.push(
      op(
        `element${tag}`,
        '提取分量',
        'Index',
        vectorGroup,
        [arg('a', type, unit(size)), arg('b', 'int', 0, '分量索引')],
        family,
        `a[clamp(b, 0, ${size - 1})]`,
      ),
    )
    if (family === 'bool') {
      for (const reduction of ['any', 'all'] as const) {
        geometryMath.push(
          op(
            `${reduction}Vec${size}`,
            reduction === 'any' ? '任意分量为真' : '全部分量为真',
            reduction,
            vectorGroup,
            [arg('a', type, unit(size))],
            'bool',
            `${reduction}(a)`,
          ),
        )
      }
    } else {
      const pair = [arg('a', type, unit(size)), arg('b', type, unit(size))]
      geometryMath.push(op(`dot${tag}`, '点积', 'dot', vectorGroup, pair, family, 'dot(a, b)'))
    }
  }
  const type = vectorTypes.scalar[size]
  const a = arg('a', type, unit(size))
  const b = arg('b', type, unit(size, 1))
  const wg = typeName(type)
  geometryMath.push(op(`lengthVec${size}`, '向量长度', 'length', vectorGroup, [a], 'scalar', 'length(a)'))
  geometryMath.push(op(`distanceVec${size}`, '两点距离', 'distance', vectorGroup, [a, b], 'scalar', 'distance(a, b)'))
  geometryMath.push(
    op(
      `normalizeVec${size}`,
      '归一化',
      'normalize',
      vectorGroup,
      [a],
      type,
      `if (all(a == ${wg}(0.0))) { return a; } return normalize(a);`,
      { wgslBody: true, description: '将非零向量缩放为单位长度。零向量保留为零。' },
    ),
  )
  geometryMath.push(op(`reflectVec${size}`, '反射方向', 'reflect', vectorGroup, [a, b], type, 'reflect(a, b)'))
  geometryMath.push(
    op(
      `refractVec${size}`,
      '折射方向',
      'refract',
      vectorGroup,
      [a, b, arg('c', 'scalar', 0.75, '折射率比')],
      type,
      'refract(a, b, c)',
    ),
  )
  geometryMath.push(
    op(
      `faceForwardVec${size}`,
      '调整法线朝向',
      'faceForward',
      vectorGroup,
      [a, b, arg('c', type, unit(size), '参考法线')],
      type,
      'faceForward(a, b, c)',
    ),
  )
}
geometryMath.push(
  op(
    'crossVec3',
    '叉积',
    'cross',
    vectorGroup,
    [arg('a', 'color', [1, 0, 0]), arg('b', 'color', [0, 1, 0])],
    'color',
    'cross(a, b)',
  ),
)

/** 按原有顺序汇总所有复合类型签名，供注册表统一索引。 */
export const vectorMath: MathSpec[] = [...liftedMath, ...geometryMath, ...matrixMath, ...packingMath]
