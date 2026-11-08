<!-- 登录注册弹窗：自定义插槽内切换登录 / 注册表单，字段错误贴着输入框展示 -->
<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ApiError } from '../api/http'
import BaseDialog from './BaseDialog.vue'
import { NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, useAuthStore } from '../stores/auth'
import { toast } from '../utils/toast'

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
}>()

const authStore = useAuthStore()

type Mode = 'login' | 'register'

const mode = ref<Mode>('login')
const form = reactive({ name: '', password: '' })
const submitting = ref(false)
const errorMessage = ref('')
/** 字段级错误：贴着用户名 / 密码输入框展示 */
const fieldErrors = reactive({ name: '', password: '' })

const title = computed(() => (mode.value === 'login' ? '登录' : '注册'))
const submitText = computed(() => (mode.value === 'login' ? '登录' : '注册'))
const toggleText = computed(() =>
  mode.value === 'login' ? '没有账号？去注册' : '已有账号？去登录',
)

/** 按 Unicode 码点计数，与后端约束一致 */
const nameLength = computed(() => [...form.name.trim()].length)
const passwordLength = computed(() => form.password.length)
const nameAtLimit = computed(() => nameLength.value >= NAME_MAX_LENGTH)
const passwordAtLimit = computed(() => passwordLength.value >= PASSWORD_MAX_LENGTH)

/** 清空所有提示 */
function resetFeedback(): void {
  errorMessage.value = ''
  fieldErrors.name = ''
  fieldErrors.password = ''
}

watch(
  () => props.visible,
  (visible) => {
    resetFeedback()
    if (!visible) {
      mode.value = 'login'
      form.password = ''
    }
  },
)

function switchMode(): void {
  mode.value = mode.value === 'login' ? 'register' : 'login'
  resetFeedback()
}

/** 校验用户名；未提交时可跳过空值提示 */
function checkName(showEmpty = true): string {
  if (!form.name.trim()) return showEmpty ? '请输入用户名' : ''
  if (nameLength.value > NAME_MAX_LENGTH) return `用户名最多 ${NAME_MAX_LENGTH} 个字符`
  return ''
}

/** 校验密码；未提交时可跳过空值提示 */
function checkPassword(showEmpty = true): string {
  if (!form.password) return showEmpty ? '请输入密码' : ''
  if (passwordLength.value > PASSWORD_MAX_LENGTH) return `密码最多 ${PASSWORD_MAX_LENGTH} 个字符`
  return ''
}

function onNameBlur(): void {
  fieldErrors.name = checkName()
}

function onPasswordBlur(): void {
  fieldErrors.password = checkPassword()
}

function onNameInput(): void {
  if (fieldErrors.name) fieldErrors.name = checkName(false)
}

function onPasswordInput(): void {
  if (fieldErrors.password) fieldErrors.password = checkPassword(false)
}

async function onSubmit(): Promise<void> {
  fieldErrors.name = checkName()
  fieldErrors.password = checkPassword()
  errorMessage.value = ''
  if (fieldErrors.name || fieldErrors.password) return

  submitting.value = true
  try {
    if (mode.value === 'login') {
      await authStore.login(form.name.trim(), form.password)
      toast.success(`登录成功，欢迎回来，${form.name.trim()}`)
      emit('update:visible', false)
    } else {
      await authStore.register(form.name.trim(), form.password)
      toast.success('注册成功，请登录')
      // 注册成功切到登录并预填用户名
      mode.value = 'login'
      form.password = ''
      resetFeedback()
    }
  } catch (err) {
    const message = err instanceof ApiError ? err.message : '请求失败，请稍后再试'
    // 注册时用户名冲突贴着输入框展示，其余服务端错误保留表单级提示
    if (mode.value === 'register' && message.includes('用户名已存在')) {
      fieldErrors.name = message
    } else {
      errorMessage.value = message
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <BaseDialog :visible="visible" @update:visible="emit('update:visible', $event)">
    <h3 class="auth__title">{{ title }}</h3>
    <form class="auth__form" @submit.prevent="onSubmit">
      <label class="auth__field">
        <span class="auth__label-row">
          <span class="auth__label">用户名</span>
          <span class="auth__counter" :class="{ 'auth__counter--limit': nameAtLimit }">
            {{ nameLength }} / {{ NAME_MAX_LENGTH }}
          </span>
        </span>
        <input
          v-model="form.name"
          class="auth__input"
          :class="{ 'auth__input--invalid': fieldErrors.name }"
          type="text"
          :maxlength="NAME_MAX_LENGTH"
          autocomplete="username"
          placeholder="请输入用户名"
          :aria-invalid="Boolean(fieldErrors.name)"
          @blur="onNameBlur"
          @input="onNameInput"
        />
        <span v-if="fieldErrors.name" class="auth__field-error" role="alert">
          {{ fieldErrors.name }}
        </span>
      </label>
      <label class="auth__field">
        <span class="auth__label-row">
          <span class="auth__label">密码</span>
          <span class="auth__counter" :class="{ 'auth__counter--limit': passwordAtLimit }">
            {{ passwordLength }} / {{ PASSWORD_MAX_LENGTH }}
          </span>
        </span>
        <input
          v-model="form.password"
          class="auth__input"
          :class="{ 'auth__input--invalid': fieldErrors.password }"
          type="password"
          :maxlength="PASSWORD_MAX_LENGTH"
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
          placeholder="请输入密码"
          :aria-invalid="Boolean(fieldErrors.password)"
          @blur="onPasswordBlur"
          @input="onPasswordInput"
        />
        <span v-if="fieldErrors.password" class="auth__field-error" role="alert">
          {{ fieldErrors.password }}
        </span>
      </label>
      <p v-if="errorMessage" class="auth__error" role="alert">{{ errorMessage }}</p>
      <button class="btn auth__submit" type="submit" :disabled="submitting">
        {{ submitting ? '提交中…' : submitText }}
      </button>
      <button type="button" class="auth__toggle" @click="switchMode">{{ toggleText }}</button>
    </form>
  </BaseDialog>
</template>

<style scoped>
.auth__title {
  margin: 0 0 18px;
  font-size: 18px;
  text-align: center;
}

.auth__form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.auth__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.auth__label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.auth__label {
  font-size: 13px;
  color: var(--color-text-muted);
}

/* 字数计数：贴着输入框标签，达到上限时变色 */
.auth__counter {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}

.auth__counter--limit {
  color: #b4552d;
}

.auth__input {
  padding: 9px 12px;
  font-size: 14px;
  color: var(--color-text);
  background: #fff;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  outline: none;
  transition: border-color var(--duration) var(--ease);
}

.auth__input:focus {
  border-color: var(--color-primary-deep);
}

.auth__input--invalid,
.auth__input--invalid:focus {
  border-color: #b4552d;
}

.auth__field-error {
  font-size: 12px;
  color: #b4552d;
}

.auth__error {
  margin: 0;
  font-size: 13px;
  color: #b4552d;
}

.auth__submit {
  margin-top: 4px;
}

.auth__toggle {
  padding: 0;
  font-size: 13px;
  color: var(--color-text-muted);
  background: transparent;
  border: none;
  cursor: pointer;
  text-align: center;
}

.auth__toggle:hover {
  color: var(--color-primary-deep);
  text-decoration: underline;
}
</style>
