/**
 * 类 TS 泛型签名 DSL 的递归下降语法解析器与子句缓存入口。
 * 支持泛型参数约束（`<N extends 2|3, T extends Num>`）、联合类型（`T | vec<N, T>`）、
 * 变长元组展开（`...Tuple<N, T>`）与多输出命名元组。
 */

import { argumentKeys } from '../math'
import { DIM_ALIASES, SCALAR_ALIASES, tokenizeSignature, type Token } from './SignatureLexer'
import {
  DIM_VEC,
  SCALAR_ALL,
  dimToBit,
  singleDimOf,
  singleScalarOf,
  type ClausePort,
  type DimExpr,
  type GenericClause,
  type GenWidth,
  type ScalarExpr,
  type TypeExpr,
  type TypeParamDecl,
  type TypeScheme,
} from './TypeAst'

/** 递归下降泛型签名解析器（每次实例化解析单条子句）。 */
class SignatureParser {
  private readonly source: string
  private readonly tokens: Token[]
  private pos = 0
  private readonly params = new Map<string, TypeParamDecl>()

  constructor(source: string) {
    this.source = source
    this.tokens = tokenizeSignature(source)
  }

  /** 前瞻偏移量 `offset` 处的记号（越界时固定返回末尾 `eof`）。 */
  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1]!
  }

  /** 消费并返回当前记号。 */
  private next(): Token {
    const t = this.peek()
    if (t.kind !== 'eof') this.pos++
    return t
  }

  /** 断言当前记号值等于 `value` 并消费，否则抛出语法错误。 */
  private expect(value: string): Token {
    const t = this.next()
    if (t.value !== value) {
      throw new Error(`类型签名语法错误：期望 '${value}'，实际得到 '${t.value || 'EOF'}' in "${this.source}"`)
    }
    return t
  }

  /** 若当前记号值匹配 `value` 则消费并返回 `true`。 */
  private match(value: string): boolean {
    if (this.peek().value === value) {
      this.pos++
      return true
    }
    return false
  }

  /** 解析完整泛型子句：`[<TypeParams>](inputs): output`。 */
  parseClause(index: number): GenericClause {
    const typeParams: TypeParamDecl[] = []
    if (this.match('<')) {
      while (this.peek().value !== '>' && this.peek().kind !== 'eof') {
        const nameTok = this.next()
        if (nameTok.kind !== 'ident') {
          throw new Error(`类型参数名非法：'${nameTok.value}' in "${this.source}"`)
        }
        const decl = this.parseTypeParam(nameTok.value)
        typeParams.push(decl)
        this.params.set(decl.name, decl)
        if (!this.match(',')) break
      }
      this.expect('>')
    }

    // 解析输入端口参数列表（支持命名参数与 `...Tuple<N, Elem>` 变长参数）
    this.expect('(')
    const inputs: ClausePort[] = []
    let variadicInputs = false
    let argIndex = 0
    while (this.peek().value !== ')' && this.peek().kind !== 'eof') {
      const variadic = this.peek().kind === 'ellipsis'
      if (variadic) {
        this.next()
        variadicInputs = true
      }
      let key: string | undefined
      if (this.peek().kind === 'ident' && this.peek(1).value === ':') {
        key = this.next().value
        this.next() // 跳过 ':'
      } else if (!variadic) {
        key = argumentKeys[argIndex] ?? `p${argIndex}`
      }
      const type = this.parseTypeExpr()
      inputs.push({ ...(key !== undefined ? { key } : {}), type, ...(variadic ? { variadic: true } : {}) })
      argIndex++
      if (!this.match(',')) break
    }
    this.expect(')')

    // 解析返回值声明（支持 void、单输出、变长 Tuple 输出与命名多输出）
    this.expect(':')
    const outputs: ClausePort[] = []
    let variadicOutputs = false

    if (this.peek().value === '(') {
      this.next()
      while (this.peek().value !== ')' && this.peek().kind !== 'eof') {
        let key: string | undefined
        if (this.peek().kind === 'ident' && this.peek(1).value === ':') {
          key = this.next().value
          this.next()
        }
        const type = this.parseTypeExpr()
        outputs.push({ ...(key !== undefined ? { key } : {}), type })
        if (!this.match(',')) break
      }
      this.expect(')')
    } else {
      const ret = this.parseTypeExpr()
      if (ret.kind === 'void') {
        // 无输出端口（例如最终纹理输出节点）
      } else if (ret.kind === 'tuple') {
        variadicOutputs = true
        outputs.push({ type: ret, variadic: true })
      } else {
        outputs.push({ type: ret })
      }
    }

    if (this.peek().kind !== 'eof') {
      throw new Error(`类型签名末尾存在多余标记 '${this.peek().value}' in "${this.source}"`)
    }

    return {
      index,
      source: this.source,
      typeParams,
      inputs,
      outputs,
      variadicInputs,
      variadicOutputs,
    }
  }

  /** 解析单个泛型类型参数声明及其可选的 `extends` 位掩码约束。 */
  private parseTypeParam(name: string): TypeParamDecl {
    if (!this.match('extends')) {
      // 惯例约定：N / D 默认为向量维度变量（2|3|4），其余名称默认为全标量族变量
      if (name === 'N' || name === 'D') {
        return { name, paramKind: 'dim', mask: DIM_VEC }
      }
      return { name, paramKind: 'scalar', mask: SCALAR_ALL }
    }

    let dimMask = 0
    let scalarMask = 0
    while (true) {
      const tok = this.next()
      if (tok.kind === 'number') {
        const n = Number(tok.value)
        if (n < 1 || n > 4) throw new Error(`维度约束仅支持 1..4，实际 '${tok.value}' in "${this.source}"`)
        dimMask |= dimToBit(n as GenWidth)
      } else if (tok.kind === 'ident' && tok.value in DIM_ALIASES) {
        dimMask |= DIM_ALIASES[tok.value]!
      } else if (tok.kind === 'ident' && tok.value in SCALAR_ALIASES) {
        scalarMask |= SCALAR_ALIASES[tok.value]!
      } else {
        throw new Error(`不支持的 extends 约束标记 '${tok.value}' in "${this.source}"`)
      }
      if (!this.match('|')) break
    }

    if (dimMask && scalarMask) {
      throw new Error(`类型参数 '${name}' 不能同时混用维度与标量约束 in "${this.source}"`)
    }
    if (dimMask) return { name, paramKind: 'dim', mask: dimMask }
    return { name, paramKind: 'scalar', mask: scalarMask }
  }

  /** 解析联合类型表达式（自动拍平嵌套联合分支）。 */
  private parseTypeExpr(): TypeExpr {
    const branches: TypeExpr[] = [this.parseAtomicType()]
    while (this.match('|')) {
      branches.push(this.parseAtomicType())
    }
    if (branches.length === 1) return branches[0]!
    const flat: TypeExpr[] = []
    for (const b of branches) {
      if (b.kind === 'union') flat.push(...b.branches)
      else flat.push(b)
    }
    return { kind: 'union', branches: flat }
  }

  /** 解析单个原子类型表达式（标量、泛型变量、vec/gen/mat/Tuple/void）。 */
  private parseAtomicType(): TypeExpr {
    const tok = this.next()
    if (tok.kind !== 'ident') {
      throw new Error(`期望类型名，实际得到 '${tok.value}' in "${this.source}"`)
    }
    const name = tok.value

    if (name === 'void') return { kind: 'void' }

    // 标量泛型变量引用
    const param = this.params.get(name)
    if (param) {
      if (param.paramKind !== 'scalar') {
        throw new Error(`维度变量 '${name}' 不能直接作为值类型使用 in "${this.source}"`)
      }
      return { kind: 'scalar', scalar: { kind: 'scalarVar', name } }
    }

    // 具体标量关键字或标量族别名（如 f32 / Num / Int）
    if (name in SCALAR_ALIASES) {
      const mask = SCALAR_ALIASES[name]!
      const single = singleScalarOf(mask)
      return {
        kind: 'scalar',
        scalar: single ? { kind: 'scalarConst', value: single } : { kind: 'scalarMask', mask },
      }
    }

    // 简写方阵类型 mat2 / mat3 / mat4
    if (name === 'mat2' || name === 'mat3' || name === 'mat4') {
      return { kind: 'mat', dim: { kind: 'dimConst', value: Number(name[3]) as 2 | 3 | 4 } }
    }

    // 固定维度向量 vec2<T> / vec3<T> / vec4<T>
    const fixedVec = name.match(/^vec([234])$/)
    if (fixedVec) {
      this.expect('<')
      const scalar = this.parseScalarExpr()
      this.expect('>')
      return {
        kind: 'vec',
        dim: { kind: 'dimConst', value: Number(fixedVec[1]) as 2 | 3 | 4 },
        scalar,
      }
    }

    // 泛型向量 vec<N, T> 或泛维度 gen<N, T>
    if (name === 'vec' || name === 'gen') {
      this.expect('<')
      const dim = this.parseDimExpr()
      this.expect(',')
      const scalar = this.parseScalarExpr()
      this.expect('>')
      return { kind: name, dim, scalar }
    }

    // 泛型方阵 mat<N> 或 mat<N, f32>
    if (name === 'mat') {
      this.expect('<')
      const dim = this.parseDimExpr()
      if (this.match(',')) {
        const s = this.parseScalarExpr()
        if (s.kind !== 'scalarConst' || s.value !== 'scalar') {
          throw new Error(`当前方阵仅支持 f32 元素 in "${this.source}"`)
        }
      }
      this.expect('>')
      return { kind: 'mat', dim }
    }

    // 变长元组 Tuple<N, Elem>
    if (name === 'Tuple') {
      this.expect('<')
      const dim = this.parseDimExpr()
      this.expect(',')
      const elem = this.parseTypeExpr()
      this.expect('>')
      return { kind: 'tuple', dim, elem }
    }

    throw new Error(`未知类型 '${name}' in "${this.source}"`)
  }

  /** 解析维度参数表达式（支持常量、维度变量或常量联合如 `2 | 3`）。 */
  private parseDimExpr(): DimExpr {
    let mask = 0
    let firstVar: string | null = null
    let count = 0
    while (true) {
      const tok = this.next()
      count++
      if (tok.kind === 'number') {
        const n = Number(tok.value)
        if (n < 1 || n > 4) throw new Error(`维度必须是 1..4，实际 '${tok.value}' in "${this.source}"`)
        mask |= dimToBit(n as GenWidth)
      } else if (tok.kind === 'ident') {
        const param = this.params.get(tok.value)
        if (param) {
          if (param.paramKind !== 'dim') throw new Error(`'${tok.value}' 不是维度类型参数 in "${this.source}"`)
          if (count > 1) throw new Error(`维度变量不能与常量做内联联合 in "${this.source}"`)
          firstVar = tok.value
        } else if (tok.value in DIM_ALIASES) {
          mask |= DIM_ALIASES[tok.value]!
        } else {
          throw new Error(`未知维度标记 '${tok.value}' in "${this.source}"`)
        }
      } else {
        throw new Error(`期望维度表达式，实际 '${tok.value}' in "${this.source}"`)
      }
      if (!this.match('|')) break
    }
    if (firstVar !== null) return { kind: 'dimVar', name: firstVar }
    const single = singleDimOf(mask)
    return single ? { kind: 'dimConst', value: single } : { kind: 'dimMask', mask }
  }

  /** 解析标量参数表达式（支持具体标量、标量变量或标量族联合）。 */
  private parseScalarExpr(): ScalarExpr {
    let mask = 0
    let firstVar: string | null = null
    let count = 0
    while (true) {
      const tok = this.next()
      count++
      if (tok.kind !== 'ident') {
        throw new Error(`期望标量类型表达式，实际 '${tok.value}' in "${this.source}"`)
      }
      const param = this.params.get(tok.value)
      if (param) {
        if (param.paramKind !== 'scalar') throw new Error(`'${tok.value}' 不是标量类型参数 in "${this.source}"`)
        if (count > 1) throw new Error(`标量变量不能与常量做内联联合 in "${this.source}"`)
        firstVar = tok.value
      } else if (tok.value in SCALAR_ALIASES) {
        mask |= SCALAR_ALIASES[tok.value]!
      } else {
        throw new Error(`未知标量类型 '${tok.value}' in "${this.source}"`)
      }
      if (!this.match('|')) break
    }
    if (firstVar !== null) return { kind: 'scalarVar', name: firstVar }
    const single = singleScalarOf(mask)
    return single ? { kind: 'scalarConst', value: single } : { kind: 'scalarMask', mask }
  }
}

/** 签名子句解析缓存，避免相同 DSL 字符串重复词法/语法分析。 */
const clauseCache = new Map<string, GenericClause>()

/** 解析单条类 TS 泛型签名字符串（带内存缓存）。 */
export function parseClause(source: string, index = 0): GenericClause {
  const key = `${index}|${source}`
  const hit = clauseCache.get(key)
  if (hit) return hit
  const parsed = new SignatureParser(source).parseClause(index)
  clauseCache.set(key, parsed)
  return parsed
}

/** 由一组类 TS 泛型签名字符串构造节点 `TypeScheme`。 */
export function parseScheme(sources: readonly string[], preferredFirst?: TypeScheme['preferredFirst']): TypeScheme {
  const clauses = sources.map((src, i) => parseClause(src, i))
  if (clauses.length === 0) throw new Error('TypeScheme 至少需要一条签名子句')
  return {
    clauses,
    ...(preferredFirst !== undefined ? { preferredFirst } : {}),
  }
}

/** 判断类型方案是否仅含单条无泛型参数、无联合/掩码分支的纯具体签名。 */
export function isSingleClauseConcrete(scheme: TypeScheme): boolean {
  if (scheme.clauses.length !== 1) return false
  const c = scheme.clauses[0]!
  if (c.typeParams.length > 0) return false
  const hasUnionOrMask = (expr: TypeExpr): boolean => {
    switch (expr.kind) {
      case 'void':
        return false
      case 'scalar':
        return expr.scalar.kind !== 'scalarConst'
      case 'vec':
      case 'gen':
        return expr.dim.kind !== 'dimConst' || expr.scalar.kind !== 'scalarConst'
      case 'mat':
        return expr.dim.kind !== 'dimConst'
      case 'union':
        return true
      case 'tuple':
        return expr.dim.kind !== 'dimConst' || hasUnionOrMask(expr.elem)
    }
  }
  return ![...c.inputs, ...c.outputs].some(p => hasUnionOrMask(p.type))
}
