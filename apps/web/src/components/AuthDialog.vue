<!-- 登录注册弹窗：自定义插槽内切换登录 / 注册表单 -->
<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ApiError } from '../api/http'
import BaseDialog from './BaseDialog.vue'
import { NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, useAuthStore } from '../stores/auth'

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

const title = computed(() => (mode.value === 'login' ? '登录' : '注册'))
const submitText = computed(() => (mode.value === 'login' ? '登录' : '注册'))
const toggleText = computed(() =>
  mode.value === 'login' ? '没有账号？去注册' : '已有账号？去登录',
)

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      errorMessage.value = ''
    } else {
      mode.value = 'login'
      form.password = ''
      errorMessage.value = ''
    }
  },
)

function switchMode(): void {
  mode.value = mode.value === 'login' ? 'register' : 'login'
  errorMessage.value = ''
}

function validate(): string | null {
  if (!form.name.trim()) return '请输入用户名'
  if (form.name.length > NAME_MAX_LENGTH) return `用户名最多 ${NAME_MAX_LENGTH} 个字符`
  if (!form.password) return '请输入密码'
  if (form.password.length > PASSWORD_MAX_LENGTH) return `密码最多 ${PASSWORD_MAX_LENGTH} 个字符`
  return null
}

async function onSubmit(): Promise<void> {
  const invalid = validate()
  if (invalid) {
    errorMessage.value = invalid
    return
  }
  submitting.value = true
  errorMessage.value = ''
  try {
    if (mode.value === 'login') {
      await authStore.login(form.name.trim(), form.password)
      emit('update:visible', false)
    } else {
      await authStore.register(form.name.trim(), form.password)
      // 注册成功切到登录并预填用户名
      mode.value = 'login'
      form.password = ''
      errorMessage.value = ''
    }
  } catch (err) {
    errorMessage.value = err instanceof ApiError ? err.message : '请求失败，请稍后再试'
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
        <span class="auth__label">用户名</span>
        <input
          v-model="form.name"
          class="auth__input"
          type="text"
          :maxlength="NAME_MAX_LENGTH"
          autocomplete="username"
          placeholder="最多 50 个字符"
        />
      </label>
      <label class="auth__field">
        <span class="auth__label">密码</span>
        <input
          v-model="form.password"
          class="auth__input"
          type="password"
          :maxlength="PASSWORD_MAX_LENGTH"
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
          placeholder="最多 24 个字符"
        />
      </label>
      <p v-if="errorMessage" class="auth__error">{{ errorMessage }}</p>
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

.auth__label {
  font-size: 13px;
  color: var(--color-text-muted);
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
