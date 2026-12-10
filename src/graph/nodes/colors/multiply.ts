import { defineNode, rangeParam } from '../../define'
import type { NodeDefinition } from '../../types'

export const multiplyNode: NodeDefinition = defineNode({
  kind: 'multiply',
  label: '正片叠底',
  en: 'Multiply',
  group: '运算',
  color: '#b398c4',
  description: '将两个颜色输入逐通道相乘。',
  inputs: [
    { key: 'a', label: '颜色 A', type: 'color' },
    { key: 'b', label: '颜色 B', type: 'color' },
  ],
  output: 'color',
  broadcast: true,
  wrapOutput: true,
  params: [rangeParam('gain', '增益', 1, 0, 3, 0.01, { description: '逐通道相乘后的整体亮度缩放倍数' })],
  compile({ ops: { n, vec, mul, min, max }, inputs: { color, scalar } }) {
    const a = color('a', vec('color', n(1))),
      b = color('b', vec('color', n(1))),
      gain = scalar('gain')
    return min(1, max(0, mul(mul(a, b), gain)))
  },
})
