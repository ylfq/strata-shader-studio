<script setup lang="ts">
import { computed } from 'vue'
import { definitionOf, overloadKinds, type GNode, type Kind, type ParamValue, type RangeParam } from '../graph'
import { mathByKind } from '../math/registry'
import { isComponentKind, mathItems } from '../editor/mathLibrary'
import { normalizeNumber } from '../editor/parameters'
import Icon from './Icon.vue'
import TupleField from './TupleField.vue'

const props = defineProps<{ current: GNode | undefined; drivenInputs: ReadonlySet<string> }>()
const emit = defineEmits<{
  edit: [id: string, key: string, value: ParamValue]
  finish: []
  reset: []
  remove: []
}>()

const descriptions: Partial<Record<Kind, string>> = {
  uv: '提供纹理的二维采样坐标。',
  marble: '扭曲坐标域，生成层叠的有机流纹。相位端口可接入时间。',
  noise: '叠加多层值噪声，生成柔和的云雾与颗粒变化。',
  perlin: '经典二维柏林梯度噪声，过渡自然平滑，支持坐标域扭曲与相位演化。',
  simplex: '基于正三角晶格的单纯形噪声，消除网格轴向伪影，适合自然地形与云层。',
  ridged: '将梯度过零线反折为锐利山脊并叠加多重分形细节，适合山脉、裂隙与闪电纹理。',
  voronoi: '按特征点的最近距离生成晶胞结构。',
  crackle: '计算次近与最近特征点的距离差（F2 − F1），生成矿石切面、干裂泥土与冰裂纹。',
  white: '按颗粒密度量化坐标并输出无方向相关性的均匀散列噪声，适合颗粒感与随机掩膜。',
  wave: '沿指定方向生成明暗条纹。将时间连接到相位端口即可移动波纹。',
  checker: '在两个方向上交替生成网格。',
  ramp: '将输入强度映射到自定义色带。',
  mix: '按比例混合两种颜色。可用标量节点驱动混合系数。',
  multiply: '将两个颜色输入逐通道相乘。',
  output: '将连接的纹理呈现到预览窗口。',
  time: '输出播放时间（秒）× 速度 + 偏移。所有时间节点共用预览中的播放时钟。',
  value: '输出一个可编辑的标量常数。',
  add: '将 A 与 B 相加。',
  subtract: '计算 A 减去 B。',
  product: '将 A 与 B 相乘，可用于调整动画速度。',
  divide: '计算 A 除以 B。除数为零时输出零。',
  sin: '计算输入的正弦。角度单位为弧度。',
  cos: '计算输入的余弦。角度单位为弧度。',
  abs: '取输入的绝对值。',
  fract: '输出 A − floor(A)，结果在 0 到 1 之间，不含 1。',
  min: '取 A 和 B 中较小的值。',
  max: '取 A 和 B 中较大的值。',
}

const currentMath = computed(() => mathItems.find((item) => item.kind === props.current?.kind))
const inferredSignature = computed(() => {
  const item = currentMath.value
  return item && overloadKinds(item.kind).length > 1 ? item.signature : ''
})
const description = computed(() => {
  const kind = props.current?.kind
  if (!kind) return ''
  if (kind.startsWith('split.'))
    return '每个输出端口对应一个向量分量。可以独立连线，也可以把同一分量接到多个输入。'
  if (isComponentKind(kind)) return '按端口顺序把分量组合为向量。未连接的分量使用该端口的本地值。'
  return (
    descriptions[kind] ||
    mathByKind[kind]?.description ||
    (inferredSignature.value ? '' : currentMath.value?.signature)
  )
})

function param(key: string, value: ParamValue): void {
  if (props.current) emit('edit', props.current.id, key, value)
}

function editInput(key: string, event: Event): void {
  const input = event.currentTarget
  if (input instanceof HTMLInputElement) {
    param(key, input.type === 'range' ? input.valueAsNumber : input.value)
  }
}

function tupleValue(value: ParamValue | undefined): number[] {
  if (!Array.isArray(value)) throw new Error('向量或矩阵缺少分量')
  return value
}

function commitTuple(key: string, value: number[]): void {
  param(key, value)
  emit('finish')
}

function numberParam(field: RangeParam, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  const value = normalizeNumber(field, input.valueAsNumber)
  if (value !== null) param(field.key, value)
  input.value = String(value ?? props.current?.params[field.key] ?? 0)
}

function sliderFill(field: RangeParam, value: number): string {
  return Math.max(0, Math.min(100, ((value - field.min) / (field.max - field.min)) * 100)) + '%'
}
</script>
<template>
  <section class="properties">
    <header class="sub-head">
      <div class="title-pair">
        <div class="eyebrow">INSPECTOR</div>
        <h2>节点属性</h2>
      </div>
      <Icon name="sliders" :size="17" class="muted" />
    </header>
    <template v-if="current">
      <div class="selected-node">
        <span class="selected-icon kind-icon" :style="{ '--node-color': definitionOf(current.kind).color }">
          <Icon :name="current.kind" :size="20" />
        </span>
        <div>
          <strong>{{ definitionOf(current.kind).label }}</strong>
          <small>{{ definitionOf(current.kind).en }}</small>
        </div>
        <span class="selected-id">{{ definitionOf(current.kind).group }}</span>
      </div>
      <p v-if="description" class="node-description">{{ description }}</p>
      <p v-if="inferredSignature" class="node-description" aria-live="polite">
        自动推断
        <code>{{ inferredSignature }}</code>
      </p>
      <template v-if="definitionOf(current.kind).params.length">
        <div class="param-title">
          <strong>参数</strong>
          <button class="reset" title="恢复默认参数" @click="$emit('reset')">
            <Icon name="reset" :size="12" />
            重置
          </button>
        </div>
        <div
          v-for="f in definitionOf(current.kind).params"
          :key="current.id + current.kind + f.key"
          class="parameter"
          :class="{ driven: drivenInputs.has(f.key) }"
        >
          <template v-if="f.type === 'range'">
            <div class="field-line">
              <label :for="'field-' + f.key">
                {{ f.label }}
                <span v-if="drivenInputs.has(f.key)" class="driven-badge">
                  <Icon name="link" :size="10" />
                  连线驱动
                </span>
              </label>
              <input
                :disabled="drivenInputs.has(f.key)"
                type="number"
                class="value-box"
                :aria-label="f.label + '数值'"
                :value="
                  f.softRange
                    ? Number(current.params[f.key])
                    : Number(current.params[f.key]).toFixed(f.step >= 1 ? 0 : 2)
                "
                :step="f.softRange ? 'any' : f.step"
                :min="f.softRange ? undefined : f.min"
                :max="f.softRange ? undefined : f.max"
                @change="numberParam(f, $event)"
              />
            </div>
            <input
              :disabled="drivenInputs.has(f.key)"
              :id="'field-' + f.key"
              type="range"
              :aria-label="f.label"
              :style="{ '--fill': sliderFill(f, Number(current.params[f.key])) }"
              :min="f.min"
              :max="f.max"
              :step="f.step"
              :value="String(current.params[f.key])"
              @input="editInput(f.key, $event)"
              @change="$emit('finish')"
            />
          </template>
          <div v-else-if="f.type === 'tuple'" class="field-line">
            <span>
              {{ f.label }}
              <small v-if="drivenInputs.has(f.key)" class="driven-badge">连线驱动</small>
            </span>
            <TupleField
              :type="f.valueType"
              :value="tupleValue(current.params[f.key])"
              :label="f.label"
              :disabled="drivenInputs.has(f.key)"
              @change="commitTuple(f.key, $event)"
            />
          </div>
          <label v-else class="color-line">
            <span>
              {{ f.label }}
              <small v-if="drivenInputs.has(f.key)" class="driven-badge">
                <Icon name="link" :size="10" />
                连线驱动
              </small>
            </span>
            <span>
              {{ current.params[f.key] }}
              <input
                type="color"
                :disabled="drivenInputs.has(f.key)"
                :aria-label="f.label"
                :value="String(current.params[f.key])"
                @input="editInput(f.key, $event)"
                @change="$emit('finish')"
              />
            </span>
          </label>
        </div>
      </template>
      <div v-else class="output-note">
        <Icon name="link" :size="15" />
        {{ drivenInputs.size > 0 ? '已连接到材质预览' : '连接颜色或强度以显示纹理' }}
      </div>
      <button v-if="current.kind !== 'output'" class="remove-node" @click="$emit('remove')">
        <Icon name="trash" :size="13" />
        删除节点
      </button>
    </template>
    <p v-else class="empty-text">选择画布中的节点以查看参数。</p>
  </section>
</template>
