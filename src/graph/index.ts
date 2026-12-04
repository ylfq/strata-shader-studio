// 编辑器和渲染器共享的节点图接口。内部模块直接引用定义处，避免循环依赖。
export type {
  BuiltinKind,
  Kind,
  PortType,
  ParamValue,
  Params,
  GNode,
  Edge,
  Graph,
  Param,
  RangeParam,
  ColorParam,
  TupleParam,
  NodeDefinition,
  InputPort,
  OutputPort,
} from './types'
export {
  catalog,
  definitionOf,
  isKind,
  nodeKinds,
  defaultGraph,
  defaultParams,
  makeNode,
  isPreviewEnabled,
  outputPorts,
  outputTypeOf,
} from './catalog'
export { canConnect, connectedEdges, overloadKinds, resolveGraph } from './inference'
export {
  affectedDescendants,
  ancestors,
  indexGraph,
  indexResolvedGraph,
  subgraphKey,
  usesTime,
  usesTimeFromIndex,
  type GraphIndex,
} from './topology'
export { compileGraph } from './compile'
export type { ScalarOps, Lanes, Sample } from './compile/operations'
