import {
  arg,
  op,
  argumentKeys,
  matrixTypes,
  typeName,
  unit,
  vectorTypes,
  widths,
  type MathSpec,
  type Width,
} from './types'

export const matrixMath: MathSpec[] = []
const matrixGroup = '矩阵运算'

const identity = (cols: Width, rows: Width): number[] =>
  Array.from({ length: cols * rows }, (_, i) => Number(Math.floor(i / rows) === i % rows))

for (const cols of widths)
  for (const rows of widths) {
    const matrix = matrixTypes[cols][rows]
    const wg = typeName(matrix)
    const input = arg('a', matrix, identity(cols, rows))
    const column = vectorTypes.scalar[rows],
      row = vectorTypes.scalar[cols]
    const columns = argumentKeys.slice(0, cols)
    matrixMath.push(
      op(
        `make${matrix}`,
        '按列构造矩阵',
        wg,
        matrixGroup,
        columns.map((key, i) => arg(key, column, unit(rows, i), `列 ${i + 1}`)),
        matrix,
        `${wg}(${columns.join(', ')})`,
      ),
    )
    matrixMath.push(
      op(
        `column${matrix}`,
        '提取矩阵列',
        'Column',
        matrixGroup,
        [input, arg('b', 'int', 0, '列索引')],
        column,
        `a[clamp(b, 0, ${cols - 1})]`,
      ),
    )
    matrixMath.push(
      op(`transpose${matrix}`, '矩阵转置', 'transpose', matrixGroup, [input], matrixTypes[rows][cols], 'transpose(a)'),
    )
    if (cols === rows) {
      matrixMath.push(op(`determinant${matrix}`, '行列式', 'determinant', matrixGroup, [input], 'scalar', 'determinant(a)'))
    }
    for (const sign of ['+', '-'] as const) {
      matrixMath.push(
        op(
          `${sign === '+' ? 'add' : 'sub'}${matrix}`,
          sign === '+' ? '矩阵相加' : '矩阵相减',
          sign,
          matrixGroup,
          [input, arg('b', matrix, identity(cols, rows))],
          matrix,
          `a ${sign} b`,
        ),
      )
    }
    matrixMath.push(
      op(`scale${matrix}`, '矩阵缩放', 'Matrix × Scalar', matrixGroup, [input, arg('b', 'scalar', 1)], matrix, 'a * b'),
    )
    matrixMath.push(
      op(
        `scalarTimes${matrix}`,
        '标量乘矩阵',
        'Scalar × Matrix',
        matrixGroup,
        [arg('a', 'scalar', 1), arg('b', matrix, identity(cols, rows))],
        matrix,
        'a * b',
      ),
    )
    matrixMath.push(
      op(
        `${matrix}Transform`,
        '矩阵乘向量',
        'Matrix × Vector',
        matrixGroup,
        [input, arg('b', row, unit(cols))],
        column,
        'a * b',
      ),
    )
    matrixMath.push(
      op(
        `transform${matrix}`,
        '向量乘矩阵',
        'Vector × Matrix',
        matrixGroup,
        [arg('a', column, unit(rows)), arg('b', matrix, identity(cols, rows))],
        row,
        'a * b',
      ),
    )
    for (const outCols of widths) {
      const right = matrixTypes[outCols][cols]
      matrixMath.push(
        op(
          `${matrix}Times${right}`,
          '矩阵乘积',
          'Matrix × Matrix',
          matrixGroup,
          [input, arg('b', right, identity(outCols, cols))],
          matrixTypes[outCols][rows],
          'a * b',
        ),
      )
    }
  }
