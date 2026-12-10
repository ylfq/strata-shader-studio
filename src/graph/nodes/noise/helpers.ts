import { arg, op, type MathInput, type MathSpec, type WgslHelper } from '../../../math/types'
import { defineNode, rangeParam, type ParamSpec, type SignatureSpec } from '../../define'
import type { NodeCompiler, NodeDefinition } from '../../types'

export const noiseGroup = '噪声'

const helper = (code: string, includes?: readonly WgslHelper[]): WgslHelper => ({
  code,
  ...(includes?.length ? { includes } : {}),
})

// ── 共享底层哈希与插值原语（独立 FunctionNode，由 Three.js 自动去重与声明注册）──

export const pcgHelper = helper(`fn strataPcg(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}`)

export const hash21Helper = helper(`fn strataHash21(p: vec2<f32>, seed: f32) -> f32 {
  var q = fract(p * vec2<f32>(0.1031, 0.1030) + vec2<f32>(seed * 0.1731, seed * 0.2973));
  q = q + vec2<f32>(dot(q, q.yx + vec2<f32>(33.33)));
  return fract((q.x + q.y) * q.x);
}`)

export const hash22Helper = helper(`fn strataHash22(p: vec2<f32>, seed: f32) -> vec2<f32> {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * vec3<f32>(0.1031, 0.1030, 0.0973) + vec3<f32>(seed * 0.1731, seed * 0.2973, seed * 0.1193));
  p3 = p3 + vec3<f32>(dot(p3, p3.yzx + vec3<f32>(33.33)));
  return fract((p3.xx + p3.yz) * p3.zy);
}`)

export const quintic2Helper = helper(`fn strataQuintic2(t: vec2<f32>) -> vec2<f32> {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}`)

export const hash31Helper = helper(`fn strataHash31(p: vec3<f32>, seed: f32) -> f32 {
  var q = fract(p * 0.1031 + vec3<f32>(seed * 0.1731, seed * 0.2973, seed * 0.1193));
  q = q + vec3<f32>(dot(q, q.zyx + vec3<f32>(31.32)));
  return fract((q.x + q.y) * q.z);
}`)

export const hash33Helper = helper(`fn strataHash33(p: vec3<f32>, seed: f32) -> vec3<f32> {
  var q = fract(p * vec3<f32>(0.1031, 0.1030, 0.0973) + vec3<f32>(seed * 0.1731, seed * 0.2973, seed * 0.1193));
  q = q + vec3<f32>(dot(q, q.yxz + vec3<f32>(33.33)));
  return fract((q.xxy + q.yxx) * q.zyx);
}`)

export const quintic3Helper = helper(`fn strataQuintic3(t: vec3<f32>) -> vec3<f32> {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}`)

// ── 2D 噪声辅助函数 DAG ──

export const white2Helper = helper(
  `fn strataWhite2(p: vec2<f32>, seed: f32) -> f32 {
  let u = bitcast<vec2<u32>>(p + vec2<f32>(0.0));
  let s = bitcast<u32>(seed + 0.0);
  let h = strataPcg(strataPcg(u.x ^ strataPcg(u.y)) ^ s);
  return f32(h) * (1.0 / 4294967296.0);
}`,
  [pcgHelper],
)

export const value2Helper = helper(
  `fn strataValue2(p: vec2<f32>, seed: f32) -> f32 {
  let i = floor(p);
  let f = strataQuintic2(fract(p));
  let a = strataHash21(i, seed);
  let b = strataHash21(i + vec2<f32>(1.0, 0.0), seed);
  let c = strataHash21(i + vec2<f32>(0.0, 1.0), seed);
  let d = strataHash21(i + vec2<f32>(1.0, 1.0), seed);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`,
  [hash21Helper, quintic2Helper],
)

export const grad2Helper = helper(
  `fn strataGrad2(cell: vec2<f32>, offset: vec2<f32>, seed: f32) -> f32 {
  let a = 6.28318530718 * strataHash21(cell, seed);
  return dot(vec2<f32>(cos(a), sin(a)), offset);
}`,
  [hash21Helper],
)

export const perlin2Helper = helper(
  `fn strataPerlin2(p: vec2<f32>, seed: f32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = strataQuintic2(f);
  let n00 = strataGrad2(i, f, seed);
  let n10 = strataGrad2(i + vec2<f32>(1.0, 0.0), f - vec2<f32>(1.0, 0.0), seed);
  let n01 = strataGrad2(i + vec2<f32>(0.0, 1.0), f - vec2<f32>(0.0, 1.0), seed);
  let n11 = strataGrad2(i + vec2<f32>(1.0, 1.0), f - vec2<f32>(1.0, 1.0), seed);
  return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y) * 1.41421356;
}`,
  [quintic2Helper, grad2Helper],
)

export const simplex2Helper = helper(
  `fn strataSimplex2(p: vec2<f32>, seed: f32) -> f32 {
  let F2 = 0.3660254037844386;
  let G2 = 0.21132486540518713;
  let s = (p.x + p.y) * F2;
  let i = floor(p + vec2<f32>(s));
  let t = (i.x + i.y) * G2;
  let x0 = p - (i - vec2<f32>(t));
  let i1 = select(vec2<f32>(0.0, 1.0), vec2<f32>(1.0, 0.0), x0.x > x0.y);
  let x1 = x0 - i1 + vec2<f32>(G2);
  let x2 = x0 - vec2<f32>(1.0 - 2.0 * G2);
  let w0 = max(0.5 - dot(x0, x0), 0.0);
  let w1 = max(0.5 - dot(x1, x1), 0.0);
  let w2 = max(0.5 - dot(x2, x2), 0.0);
  let m0 = (w0 * w0) * (w0 * w0);
  let m1 = (w1 * w1) * (w1 * w1);
  let m2 = (w2 * w2) * (w2 * w2);
  let n = m0 * strataGrad2(i, x0, seed) + m1 * strataGrad2(i + i1, x1, seed) + m2 * strataGrad2(i + vec2<f32>(1.0), x2, seed);
  return 70.0 * n;
}`,
  [grad2Helper],
)

export const voronoi2Helper = helper(
  `fn strataVoronoi2(p: vec2<f32>, jitter: f32, seed: f32) -> vec3<f32> {
  let i = floor(p);
  let f = fract(p);
  let j = clamp(jitter, 0.0, 1.0);
  var d1 = 8.0;
  var d2 = 8.0;
  var cellId = 0.0;
  for (var y: i32 = -1; y <= 1; y = y + 1) {
    for (var x: i32 = -1; x <= 1; x = x + 1) {
      let g = vec2<f32>(f32(x), f32(y));
      let cell = i + g;
      let o = vec2<f32>(0.5) + (strataHash22(cell, seed) - vec2<f32>(0.5)) * j;
      let d = g + o - f;
      let dist2 = dot(d, d);
      if (dist2 < d1) {
        d2 = d1;
        d1 = dist2;
        cellId = strataHash21(cell, seed + 17.3);
      } else if (dist2 < d2) {
        d2 = dist2;
      }
    }
  }
  return vec3<f32>(sqrt(d1), sqrt(d2), cellId);
}`,
  [hash21Helper, hash22Helper],
)

// ── 3D 噪声辅助函数 DAG ──

export const white3Helper = helper(
  `fn strataWhite3(p: vec3<f32>, seed: f32) -> f32 {
  let u = bitcast<vec3<u32>>(p + vec3<f32>(0.0));
  let s = bitcast<u32>(seed + 0.0);
  let h = strataPcg(strataPcg(u.x ^ strataPcg(u.y ^ strataPcg(u.z))) ^ s);
  return f32(h) * (1.0 / 4294967296.0);
}`,
  [pcgHelper],
)

export const value3Helper = helper(
  `fn strataValue3(p: vec3<f32>, seed: f32) -> f32 {
  let i = floor(p);
  let f = strataQuintic3(fract(p));
  let n000 = strataHash31(i, seed);
  let n100 = strataHash31(i + vec3<f32>(1.0, 0.0, 0.0), seed);
  let n010 = strataHash31(i + vec3<f32>(0.0, 1.0, 0.0), seed);
  let n110 = strataHash31(i + vec3<f32>(1.0, 1.0, 0.0), seed);
  let n001 = strataHash31(i + vec3<f32>(0.0, 0.0, 1.0), seed);
  let n101 = strataHash31(i + vec3<f32>(1.0, 0.0, 1.0), seed);
  let n011 = strataHash31(i + vec3<f32>(0.0, 1.0, 1.0), seed);
  let n111 = strataHash31(i + vec3<f32>(1.0, 1.0, 1.0), seed);
  let nx00 = mix(n000, n100, f.x);
  let nx10 = mix(n010, n110, f.x);
  let nx01 = mix(n001, n101, f.x);
  let nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}`,
  [hash31Helper, quintic3Helper],
)

export const grad3Helper = helper(
  `fn strataGrad3(cell: vec3<f32>, offset: vec3<f32>, seed: f32) -> f32 {
  let v = strataHash33(cell, seed) * 2.0 - vec3<f32>(1.0);
  return dot(normalize(v + vec3<f32>(1e-5)), offset);
}`,
  [hash33Helper],
)

export const perlin3Helper = helper(
  `fn strataPerlin3(p: vec3<f32>, seed: f32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = strataQuintic3(f);
  let n000 = strataGrad3(i, f, seed);
  let n100 = strataGrad3(i + vec3<f32>(1.0, 0.0, 0.0), f - vec3<f32>(1.0, 0.0, 0.0), seed);
  let n010 = strataGrad3(i + vec3<f32>(0.0, 1.0, 0.0), f - vec3<f32>(0.0, 1.0, 0.0), seed);
  let n110 = strataGrad3(i + vec3<f32>(1.0, 1.0, 0.0), f - vec3<f32>(1.0, 1.0, 0.0), seed);
  let n001 = strataGrad3(i + vec3<f32>(0.0, 0.0, 1.0), f - vec3<f32>(0.0, 0.0, 1.0), seed);
  let n101 = strataGrad3(i + vec3<f32>(1.0, 0.0, 1.0), f - vec3<f32>(1.0, 0.0, 1.0), seed);
  let n011 = strataGrad3(i + vec3<f32>(0.0, 1.0, 1.0), f - vec3<f32>(0.0, 1.0, 1.0), seed);
  let n111 = strataGrad3(i + vec3<f32>(1.0, 1.0, 1.0), f - vec3<f32>(1.0, 1.0, 1.0), seed);
  let nx00 = mix(n000, n100, u.x);
  let nx10 = mix(n010, n110, u.x);
  let nx01 = mix(n001, n101, u.x);
  let nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z) * 1.15;
}`,
  [quintic3Helper, grad3Helper],
)

export const simplex3Helper = helper(
  `fn strataSimplex3(p: vec3<f32>, seed: f32) -> f32 {
  let F3 = 0.3333333333333333;
  let G3 = 0.16666666666666666;
  let s = (p.x + p.y + p.z) * F3;
  let i = floor(p + vec3<f32>(s));
  let t = (i.x + i.y + i.z) * G3;
  let x0 = p - (i - vec3<f32>(t));
  let g = step(x0.yzx, x0.xyz);
  let l = vec3<f32>(1.0) - g;
  let i1 = min(g.xyz, l.zxy);
  let i2 = max(g.xyz, l.zxy);
  let x1 = x0 - i1 + vec3<f32>(G3);
  let x2 = x0 - i2 + vec3<f32>(2.0 * G3);
  let x3 = x0 - vec3<f32>(1.0 - 3.0 * G3);
  let w = max(vec4<f32>(0.6) - vec4<f32>(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4<f32>(0.0));
  let m = (w * w) * (w * w);
  let n = vec4<f32>(
    strataGrad3(i, x0, seed),
    strataGrad3(i + i1, x1, seed),
    strataGrad3(i + i2, x2, seed),
    strataGrad3(i + vec3<f32>(1.0), x3, seed)
  );
  return 32.0 * dot(m, n);
}`,
  [grad3Helper],
)

export const voronoi3Helper = helper(
  `fn strataVoronoi3(p: vec3<f32>, jitter: f32, seed: f32) -> vec3<f32> {
  let i = floor(p);
  let f = fract(p);
  let j = clamp(jitter, 0.0, 1.0);
  var d1 = 8.0;
  var d2 = 8.0;
  var cellId = 0.0;
  for (var z: i32 = -1; z <= 1; z = z + 1) {
    for (var y: i32 = -1; y <= 1; y = y + 1) {
      for (var x: i32 = -1; x <= 1; x = x + 1) {
        let g = vec3<f32>(f32(x), f32(y), f32(z));
        let cell = i + g;
        let o = vec3<f32>(0.5) + (strataHash33(cell, seed) - vec3<f32>(0.5)) * j;
        let d = g + o - f;
        let dist2 = dot(d, d);
        if (dist2 < d1) {
          d2 = d1;
          d1 = dist2;
          cellId = strataHash31(cell, seed + 17.3);
        } else if (dist2 < d2) {
          d2 = dist2;
        }
      }
    }
  }
  return vec3<f32>(sqrt(d1), sqrt(d2), cellId);
}`,
  [hash31Helper, hash33Helper],
)

export const seedParam = (): ParamSpec =>
  rangeParam('seed', '随机种子', 0, 0, 100, 1, { softRange: true, description: '控制随机分布形态的种子偏移值' })
export const jitterParam = (): ParamSpec =>
  rangeParam('jitter', '随机度', 1, 0, 1, 0.01, { description: '特征点在网格单元内的随机偏移程度（0 为规则网格）' })

export interface NoiseNodeSpec {
  kind: string
  label: string
  en: string
  color: string
  description: string
  params: ParamSpec[]
  includes2D: readonly WgslHelper[]
  includes3D: readonly WgslHelper[]
  wgsl2D: string
  wgsl3D: string
  wgslBody?: boolean
}

function paramToMathInput(param: ParamSpec): MathInput {
  if (param.type === 'range') {
    return arg(param.key, param.valueType ?? 'scalar', param.default, param.label)
  }
  throw new Error(`噪声参数仅支持标量范围参数: ${param.key}`)
}

/**
 * 定义基础 2D / 3D 原生 WGSL 噪声节点（不内置任何坐标变换参数，辅助函数以标准 Three.js FunctionNode 按需引入）。
 */
export function defineNoiseNode(spec: NoiseNodeSpec): NodeDefinition {
  const paramInputs = spec.params.map(paramToMathInput)
  const dims: readonly { id: 'uv' | 'color'; dim: 2 | 3; includes: readonly WgslHelper[]; wgsl: string }[] = [
    { id: 'uv', dim: 2, includes: spec.includes2D, wgsl: spec.wgsl2D },
    { id: 'color', dim: 3, includes: spec.includes3D, wgsl: spec.wgsl3D },
  ]

  const signatures: SignatureSpec[] = dims.map(({ id, dim, includes, wgsl }) => {
    const mathSpec: MathSpec = op(
      `${spec.kind}:${id}`,
      spec.label,
      spec.en,
      noiseGroup,
      [arg('coord', id, 0, '坐标'), ...paramInputs],
      'scalar',
      wgsl,
      { wgslIncludes: includes, ...(spec.wgslBody ? { wgslBody: true } : {}) },
    )

    const compile: NodeCompiler = ({ uv, ops, inputs }) => {
      const defaultCoord = dim === 2 ? uv : ops.vec('color', ops.comp(uv, 'x'), ops.comp(uv, 'y'), ops.n(0))
      const coord = inputs.input('coord', defaultCoord)
      const args = [coord, ...paramInputs.map(p => inputs.typed(p.key, p.type, p.defaults))]
      return ops.math(mathSpec, args)
    }

    return {
      id,
      en: `${spec.en} ${dim}D`,
      inputs: [{ key: 'coord', label: '坐标', type: id }],
      output: 'scalar',
      params: spec.params,
      compile,
    }
  })

  return defineNode({
    kind: spec.kind,
    label: spec.label,
    en: spec.en,
    group: noiseGroup,
    color: spec.color,
    description: spec.description,
    defaultPreview: true,
    spatial: connected => !connected.has('coord'),
    readout: true,
    signatures,
    overloadable: true,
    signatureSelectable: true,
    compile({ ops }) {
      return ops.zero('scalar')
    },
  })
}
