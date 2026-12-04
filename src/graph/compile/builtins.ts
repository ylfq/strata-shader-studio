import type { BinaryMathKind, UnaryMathKind, BuiltinKind } from '../types'
import type { NodeInputs } from './inputs'
import { gray, setGray, type Binary, type Unary, type Lanes, type ScalarOps, type Step } from './operations'

const TAU = 2 * Math.PI
const SIMPLEX_F2 = 0.3660254037844386
const SIMPLEX_G2 = 0.21132486540518713
const SIMPLEX_G2_2 = 1 - 2 * SIMPLEX_G2

type CompileBuiltin<T> = (kind: BuiltinKind, inputs: NodeInputs<T>) => Lanes<T>

/** 每张图只创建一次共用的噪声、插值和标量算子。各节点把求值步骤追加到同一队列。 */
export function createBuiltinCompiler<T>(
  ops: ScalarOps<T>,
  uv: Lanes<T>,
  time: () => T,
  steps: Step[],
): CompileBuiltin<T> {
  const { n, let: v, add, sub, mul, div, min, max, pow, fract, floor, sin, cos, sqrt } = ops
  const mix = (a: T | number, b: T | number, f: T | number) => add(a, mul(sub(b, a), f))
  const clamp = (value: T | number) => min(1, max(0, value))
  const smooth = (value: T) => mul(mul(value, value), sub(3, mul(2, value)))
  const quintic = (t: T) => {
    const t2 = v(mul(t, t))
    return v(mul(mul(t2, t), add(mul(t, sub(mul(t, 6), 15)), 10)))
  }
  const oscillator = (phase: T) => add(0.5, mul(0.5, cos(phase)))
  const black = gray(n(0)),
    white = gray(n(1))
  const safeDivide: Binary<T> = (numerator, denominator) => {
    // 分母为零时同时屏蔽分子、修正分母，避免着色器先执行无效除法。
    const isZero = max(0, add(1, floor(mul(-1, ops.abs(denominator)))))
    return add(div(mul(numerator, sub(1, isZero)), add(denominator, isZero)), 0)
  }
  const binary: Record<BinaryMathKind, Binary<T>> = {
    add,
    subtract: sub,
    product: mul,
    divide: safeDivide,
    min,
    max,
  }
  const unary: Record<UnaryMathKind, Unary<T>> = { sin, cos, abs: ops.abs, fract }

  // 值噪声与细胞纹理沿用原有散列，保持既有预设像素一致。
  const hash = (x: T, y: T) => {
    const f = v(fract(add(mul(x, 0.1031), mul(y, 0.11369))))
    const h = v(mul(f, add(f, 19.19)))
    return v(fract(mul(h, add(h, 7.17))))
  }

  // 无方向相关性的二维多项式散列，用于梯度噪声、单纯形噪声与白噪声。
  const hash2 = (x: T, y: T) => {
    const px = v(fract(mul(x, 0.1031)))
    const py = v(fract(mul(y, 0.1031)))
    const pz = v(fract(mul(add(x, mul(y, 1.37)), 0.0973)))
    const d = v(mul(add(px, add(py, pz)), add(add(mul(px, py), mul(py, pz)), 33.33)))
    return v(fract(mul(add(px, d), add(py, add(pz, d)))))
  }

  const valueNoise = (x: T, y: T) => {
    const ix = v(floor(x)),
      iy = v(floor(y)),
      fx = v(smooth(v(fract(x)))),
      fy = v(smooth(v(fract(y))))
    const ix1 = v(add(ix, 1)),
      iy1 = v(add(iy, 1))
    return v(mix(mix(hash(ix, iy), hash(ix1, iy), fx), mix(hash(ix, iy1), hash(ix1, iy1), fx), fy))
  }

  const gradDot = (gx: T, gy: T, dx: T, dy: T, phase: T) => {
    const angle = v(add(mul(TAU, hash2(gx, gy)), phase))
    return add(mul(cos(angle), dx), mul(sin(angle), dy))
  }

  // 二维柏林梯度噪声，返回值约在 [-0.7, 0.7] 之间。
  const gradNoise = (x: T, y: T, phase: T = n(0)) => {
    const ix = v(floor(x)),
      iy = v(floor(y))
    const fx = v(fract(x)),
      fy = v(fract(y))
    const ux = quintic(fx),
      uy = quintic(fy)
    const ix1 = v(add(ix, 1)),
      iy1 = v(add(iy, 1))
    const fx1 = v(sub(fx, 1)),
      fy1 = v(sub(fy, 1))
    const n00 = gradDot(ix, iy, fx, fy, phase)
    const n10 = gradDot(ix1, iy, fx1, fy, phase)
    const n01 = gradDot(ix, iy1, fx, fy1, phase)
    const n11 = gradDot(ix1, iy1, fx1, fy1, phase)
    return v(mix(mix(n00, n10, ux), mix(n01, n11, ux), uy))
  }

  // 二维单纯形噪声（三角网格径向衰减），返回值约在 [-1, 1] 之间。
  const simplexNoise = (x: T, y: T, phase: T) => {
    const s = v(mul(add(x, y), SIMPLEX_F2))
    const ix = v(floor(add(x, s))),
      iy = v(floor(add(y, s)))
    const t = v(mul(add(ix, iy), SIMPLEX_G2))
    const x0 = v(sub(x, sub(ix, t))),
      y0 = v(sub(y, sub(iy, t)))
    // x0 - y0 严格落在 (-1, 1) 内，floor(1 + x0 - y0) 在 x0 >= y0 时为 1，否则为 0。
    const i1 = v(floor(add(1, sub(x0, y0)))),
      j1 = v(sub(1, i1))
    const x1 = v(add(sub(x0, i1), SIMPLEX_G2)),
      y1 = v(add(sub(y0, j1), SIMPLEX_G2))
    const x2 = v(sub(x0, SIMPLEX_G2_2)),
      y2 = v(sub(y0, SIMPLEX_G2_2))
    const corner = (gx: T, gy: T, dx: T, dy: T) => {
      const falloff = v(max(0, sub(0.5, add(mul(dx, dx), mul(dy, dy)))))
      const f2 = v(mul(falloff, falloff))
      return mul(mul(f2, f2), gradDot(gx, gy, dx, dy, phase))
    }
    const sum = add(
      corner(ix, iy, x0, y0),
      add(corner(v(add(ix, i1)), v(add(iy, j1)), x1, y1), corner(v(add(ix, 1)), v(add(iy, 1)), x2, y2)),
    )
    return v(mul(70, sum))
  }

  return (kind, { input, operand, derive, swatch }) => {
    let out = gray(n(0))
    const coordinate = input('uv', uv)
    const frequency = (key: string) =>
      derive(key, (scale, result) => {
        result[0] = mul(TAU, scale)
      })
    const direction = (key: string) =>
      derive(key, (degrees, result) => {
        const radians = mul(degrees, Math.PI / 180)
        result[0] = cos(radians)
        result[1] = sin(radians)
      })
    switch (kind) {
      case 'time': {
        const speed = operand('speed'),
          offset = operand('offset')
        steps.push(() => setGray(out, add(mul(time(), speed[0]), offset[0])))
        break
      }
      case 'value': {
        out = operand('value')
        break
      }
      case 'add':
      case 'subtract':
      case 'product':
      case 'divide':
      case 'min':
      case 'max': {
        const a = operand('a'),
          b = operand('b'),
          operation = binary[kind]
        steps.push(() => setGray(out, operation(a[0], b[0])))
        break
      }
      case 'sin':
      case 'cos':
      case 'abs':
      case 'fract': {
        const a = operand('a'),
          operation = unary[kind]
        steps.push(() => setGray(out, operation(a[0])))
        break
      }
      case 'uv': {
        const scale = operand('scale'),
          angle = direction('rotation')
        steps.push(() => {
          const x = sub(uv[0], 0.5),
            y = sub(uv[1], 0.5)
          const [c, s] = angle
          out[0] = add(0.5, mul(scale[0], sub(mul(c, x), mul(s, y))))
          out[1] = add(0.5, mul(scale[0], add(mul(s, x), mul(c, y))))
        })
        break
      }
      case 'marble': {
        // 先扭曲坐标域，再叠加主纹、细丝和高光。相位输入只平移条纹。
        const frequencySlot = frequency('scale'),
          distortion = operand('distortion')
        const details = derive('detail', (value, result) => {
          result[0] = value
          result[1] = add(23, mul(value, 18))
        })
        const phaseOffset = input('phase', black)
        steps.push(() => {
          const scale = frequencySlot[0],
            bend = distortion[0],
            [detail, bands] = details
          const x = v(mul(sub(coordinate[0], 0.5), scale)),
            y = v(mul(sub(coordinate[1], 0.5), scale))
          const a = v(mul(bend, sin(add(x, mul(0.8, sin(add(mul(y, 1.35), 0.45))))))),
            b = v(mul(bend, cos(sub(mul(y, 0.9), mul(1.1, cos(sub(x, 0.32))))))),
            wx = v(add(x, add(mul(2.15, a), mul(0.8, b)))),
            wy = v(add(y, sub(mul(1.55, b), mul(0.65, a))))
          const innerFold = sin(add(wy, mul(0.4, cos(add(wx, wy)))))
          const fold = sin(add(wx, mul(0.59, innerFold)))
          const field = add(
            add(mul(0.61, fold), mul(0.42, cos(sub(wy, mul(0.37, sin(wx)))))),
            add(mul(0.25, sin(add(mul(wx, 2), mul(wy, 0.6)))), mul(y, 0.24)),
          )
          const fineWarp = sin(add(mul(wx, 11), mul(2.8, cos(mul(wy, 3)))))
          const grain = add(
            mul(0.28, sin(add(mul(wx, 5), mul(2, sin(wy))))),
            mul(mul(0.23, detail), fineWarp),
          )
          const phase = v(add(add(mul(field, bands), grain), phaseOffset[0]))
          const core = pow(oscillator(phase), 2.8)
          const filament = pow(oscillator(add(mul(phase, 2), add(1.1, mul(0.22, sin(add(wx, wy)))))), 5)
          const glint = pow(oscillator(add(mul(phase, 4), 0.83)), 7)
          const cloud = v(oscillator(add(wx, mul(wy, 0.47))))
          const brightness = add(0.51, mul(0.58, cloud))
          const ribbons = add(mul(0.77, core), add(mul(0.17, filament), mul(mul(0.16, detail), glint)))
          setGray(out, clamp(add(add(0.035, mul(0.055, cloud)), mul(brightness, ribbons))))
        })
        break
      }
      case 'noise': {
        // 三层倍频噪声共用归一化权重，细节变化时保持亮度范围。
        const scale = operand('scale')
        const weights = derive('detail', (detail, result) => {
          result[0] = mul(detail, 0.6)
          result[1] = mul(mul(detail, detail), 0.35)
          result[2] = add(1, add(result[0], result[1]))
        })
        steps.push(() => {
          const x = v(mul(coordinate[0], scale[0])),
            y = v(mul(coordinate[1], scale[0]))
          const broad = valueNoise(x, y),
            medium = valueNoise(add(mul(x, 2), 8), mul(y, 2))
          const fine = valueNoise(mul(x, 4), add(mul(y, 4), 3))
          setGray(out, div(add(broad, add(mul(weights[0], medium), mul(weights[1], fine))), weights[2]))
        })
        break
      }
      case 'perlin': {
        // 经典二维柏林梯度噪声，支持坐标域扭曲与相位旋转梯度方向。
        const scale = operand('scale'),
          distortion = operand('distortion')
        const weights = derive('detail', (detail, result) => {
          result[0] = mul(detail, 0.55)
          result[1] = mul(mul(detail, detail), 0.3)
          result[2] = add(1, add(result[0], result[1]))
        })
        const phaseOffset = input('phase', black)
        steps.push(() => {
          const bx = v(mul(coordinate[0], scale[0])),
            by = v(mul(coordinate[1], scale[0])),
            phase = phaseOffset[0],
            warp = distortion[0]
          const wx = v(add(bx, mul(warp, gradNoise(add(mul(bx, 0.75), 5.2), add(mul(by, 0.75), 1.3), phase))))
          const wy = v(add(by, mul(warp, gradNoise(sub(mul(bx, 0.75), 3.7), add(mul(by, 0.75), 8.1), phase))))
          const o1 = gradNoise(wx, wy, phase)
          const o2 = gradNoise(add(mul(wx, 2.03), 11.7), add(mul(wy, 2.03), 4.3), phase)
          const o3 = gradNoise(add(mul(wx, 4.07), 23.1), sub(mul(wy, 4.07), 9.5), phase)
          const combined = div(add(o1, add(mul(weights[0], o2), mul(weights[1], o3))), weights[2])
          setGray(out, clamp(add(0.5, mul(combined, 0.85))))
        })
        break
      }
      case 'simplex': {
        // 三角晶格二维单纯形噪声，消除轴向网格伪影。
        const scale = operand('scale')
        const weights = derive('detail', (detail, result) => {
          result[0] = mul(detail, 0.5)
          result[1] = mul(mul(detail, detail), 0.25)
          result[2] = add(1, add(result[0], result[1]))
        })
        const phaseOffset = input('phase', black)
        steps.push(() => {
          const x = v(mul(coordinate[0], scale[0])),
            y = v(mul(coordinate[1], scale[0])),
            phase = phaseOffset[0]
          const o1 = simplexNoise(x, y, phase)
          const o2 = simplexNoise(add(mul(x, 2.05), 7.3), add(mul(y, 2.05), 2.9), phase)
          const o3 = simplexNoise(sub(mul(x, 4.13), 4.1), add(mul(y, 4.13), 13.7), phase)
          const combined = div(add(o1, add(mul(weights[0], o2), mul(weights[1], o3))), weights[2])
          setGray(out, clamp(add(0.5, mul(combined, 0.52))))
        })
        break
      }
      case 'ridged': {
        // 多重分形山脊噪声：将梯度噪声过零线折叠为尖锐山脊，并让低谷抑制高频细节。
        const scale = operand('scale'),
          sharpness = operand('sharpness')
        const weights = derive('detail', (detail, result) => {
          result[0] = mul(detail, 0.65)
          result[1] = mul(mul(detail, detail), 0.4)
          result[2] = add(1, add(mul(detail, 0.5), mul(mul(detail, detail), 0.25)))
        })
        steps.push(() => {
          const x = v(mul(coordinate[0], scale[0])),
            y = v(mul(coordinate[1], scale[0])),
            sharp = v(max(0.2, sharpness[0]))
          const ridge = (nx: T, ny: T) =>
            v(pow(clamp(sub(1, mul(ops.abs(gradNoise(nx, ny)), 1.65))), sharp))
          const r1 = ridge(x, y)
          const r2 = v(mul(r1, ridge(add(mul(x, 2.07), 5.3), add(mul(y, 2.07), 9.1))))
          const r3 = v(mul(r2, ridge(sub(mul(x, 4.19), 7.7), add(mul(y, 4.19), 3.4))))
          setGray(out, clamp(div(add(r1, add(mul(weights[0], r2), mul(weights[1], r3))), weights[2])))
        })
        break
      }
      case 'voronoi': {
        // 在周围九格中寻找最近特征点，最后统一开方。
        const scale = operand('scale'),
          jitter = operand('jitter')
        steps.push(() => {
          const x = v(mul(coordinate[0], scale[0])),
            y = v(mul(coordinate[1], scale[0])),
            ix = v(floor(x)),
            iy = v(floor(y))
          const fx = v(fract(x)),
            fy = v(fract(y))
          let nearest = n(8)
          for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
              const cx = v(add(ix, i)),
                cy = v(add(iy, j))
              const dx = v(sub(add(i + 0.5, mul(jitter[0], sub(hash(cx, cy), 0.5))), fx))
              const dy = v(sub(add(j + 0.5, mul(jitter[0], sub(hash(add(cx, 9), add(cy, 17)), 0.5))), fy))
              nearest = v(min(nearest, add(mul(dx, dx), mul(dy, dy))))
            }
          setGray(out, clamp(sqrt(nearest)))
        })
        break
      }
      case 'crackle': {
        // Worley F2 - F1 晶格裂纹噪声：同时追踪最近与次近特征点距离差。
        const scale = operand('scale'),
          jitter = operand('jitter'),
          sharpness = operand('sharpness')
        steps.push(() => {
          const x = v(mul(coordinate[0], scale[0])),
            y = v(mul(coordinate[1], scale[0])),
            ix = v(floor(x)),
            iy = v(floor(y))
          const fx = v(fract(x)),
            fy = v(fract(y))
          let d1 = n(8),
            d2 = n(8)
          for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
              const cx = v(add(ix, i)),
                cy = v(add(iy, j))
              const dx = v(sub(add(i + 0.5, mul(jitter[0], sub(hash2(cx, cy), 0.5))), fx))
              const dy = v(sub(add(j + 0.5, mul(jitter[0], sub(hash2(add(cx, 13.7), add(cy, 27.3)), 0.5))), fy))
              const dist2 = v(add(mul(dx, dx), mul(dy, dy)))
              d2 = v(min(d2, max(d1, dist2)))
              d1 = v(min(d1, dist2))
            }
          const edge = v(clamp(mul(sub(sqrt(d2), sqrt(d1)), 1.35)))
          setGray(out, clamp(pow(edge, max(0.1, sharpness[0]))))
        })
        break
      }
      case 'white': {
        // 按颗粒密度量化的无相关性二维散列白噪声。
        const scale = operand('scale'),
          seed = operand('seed')
        steps.push(() => {
          const density = v(max(1, scale[0]))
          const gx = v(add(floor(mul(coordinate[0], density)), mul(seed[0], 17.13)))
          const gy = v(add(floor(mul(coordinate[1], density)), mul(seed[0], 31.79)))
          setGray(out, hash2(gx, gy))
        })
        break
      }
      case 'wave': {
        const freq = frequency('scale'),
          angle = direction('angle'),
          bend = operand('distortion')
        const phaseOffset = input('phase', black)
        steps.push(() => {
          const x = v(mul(TAU, coordinate[0])),
            y = v(mul(TAU, coordinate[1]))
          const flow = sin(add(add(mul(x, 1.1), mul(y, 0.65)), mul(1.4, sin(y))))
          const ripple = sin(sub(mul(y, 1.4), mul(0.53, cos(x))))
          const warp = mul(bend[0], add(mul(0.085, flow), mul(0.09, ripple)))
          const axis = add(mul(angle[0], coordinate[0]), mul(angle[1], coordinate[1]))
          setGray(out, oscillator(add(mul(add(axis, warp), freq[0]), phaseOffset[0])))
        })
        break
      }
      case 'checker': {
        const scale = operand('scale')
        steps.push(() =>
          setGray(
            out,
            mul(
              2,
              fract(mul(0.5, add(floor(mul(coordinate[0], scale[0])), floor(mul(coordinate[1], scale[0]))))),
            ),
          ),
        )
        break
      }
      case 'ramp': {
        const source = input('factor', uv),
          low = swatch('shadow'),
          mid = swatch('mid'),
          high = swatch('highlight')
        const contrast = operand('contrast')
        steps.push(() => {
          const f = v(clamp(add(0.5, mul(sub(source[0], 0.5), contrast[0]))))
          const a = v(clamp(mul(2, f))),
            b = v(clamp(sub(mul(2, f), 1)))
          for (const i of [0, 1, 2] as const) out[i] = mix(mix(low[i], mid[i], a), high[i], b)
        })
        break
      }
      case 'mix': {
        const a = input('a', black),
          b = input('b', white),
          factor = operand('factor')
        steps.push(() => {
          for (const i of [0, 1, 2] as const) out[i] = mix(a[i], b[i], factor[0])
        })
        break
      }
      case 'multiply': {
        const a = input('a', white),
          b = input('b', white),
          gain = operand('gain')
        steps.push(() => {
          for (const i of [0, 1, 2] as const) out[i] = clamp(mul(mul(a[i], b[i]), gain[0]))
        })
        break
      }
      case 'output': {
        const source = input('surface', black)
        steps.push(() => {
          out[0] = source[0]
          out[1] = source[1]
          out[2] = source[2]
        })
        break
      }
      default: {
        const unsupported: never = kind
        throw new Error(`未实现的内置节点 ${unsupported}`)
      }
    }

    return out
  }
}
