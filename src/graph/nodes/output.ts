import { defineNode } from '../define'
import type { NodeDefinition } from '../types'

export const outputNode: NodeDefinition = defineNode({
  kind: 'output',
  label: '纹理输出',
  en: 'Texture Output',
  group: '输出',
  color: '#91ad82',
  description: '将连接的纹理呈现到预览窗口。',
  inputs: [{ key: 'surface', label: '颜色', type: 'color' }],
  output: null,
  broadcast: true,
  wrapOutput: true,
  compile({ ops, inputs: { color } }) {
    return color('surface', ops.zero('color'))
  },
})
