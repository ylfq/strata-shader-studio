import { arg, typeName } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

const sigs = vectorizeSignatures([
  ...intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: 'a' })),
  { inputs: [arg('a', 'bool', 1)], output: 'bool', wgsl: 'a' },
]).map(sig => ({
  ...sig,
  en: typeName(sig.output),
}))

export const typedValueNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.value',
  label: '类型常量',
  name: 'value',
  group: bitMathGroup,
  libraryName: 'value',
  libraryGroup: '构造与转换',
  overloadable: false,
  search: ['构造与转换', 'i32', 'u32', 'bool', 'ivec2', 'ivec3', 'ivec4', 'uvec2', 'uvec3', 'uvec4', 'bvec2', 'bvec3', 'bvec4', '整数', '布尔值'],
  signatures: sigs,
})
