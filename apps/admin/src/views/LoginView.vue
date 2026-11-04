<!-- 登录页：管理员用户名密码登录，成功后进入面板 -->
<script setup lang="ts">
import { NButton, NCard, NForm, NFormItem, NInput, useMessage } from 'naive-ui'
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()
const message = useMessage()

const form = reactive({ name: '', password: '' })
const loading = ref(false)

async function submit(): Promise<void> {
  if (!form.name.trim()) {
    message.warning('请输入用户名')
    return
  }
  if (!form.password) {
    message.warning('请输入密码')
    return
  }
  loading.value = true
  try {
    await auth.login(form.name.trim(), form.password)
    message.success('登录成功')
    await router.replace({ name: 'home' })
  } catch (err) {
    message.error(err instanceof Error ? err.message : '登录失败')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login">
    <div class="login__box">
      <div class="login__brand">
        <span class="login__mark">月</span>
        <span>月饼映匠心 · 管理后台</span>
      </div>

      <NCard :bordered="true" class="login__card">
        <h1 class="login__title">管理员登录</h1>
        <p class="login__desc">请使用管理员账号登录后进入面板</p>

        <NForm label-placement="top" @submit.prevent>
          <NFormItem label="用户名">
            <NInput
              v-model:value="form.name"
              placeholder="请输入用户名"
              :maxlength="50"
              autofocus
              @keydown.enter="submit"
            />
          </NFormItem>
          <NFormItem label="密码">
            <NInput
              v-model:value="form.password"
              type="password"
              show-password-on="click"
              placeholder="请输入密码"
              :maxlength="24"
              @keydown.enter="submit"
            />
          </NFormItem>
          <NButton type="primary" block :loading="loading" @click="submit">登录</NButton>
        </NForm>
      </NCard>

      <p class="login__foot">管理员账号由其他管理员在面板内创建</p>
    </div>
  </div>
</template>

<style scoped>
.login {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: 24px;
  background: #f4f4f4;
}

.login__box {
  width: 100%;
  max-width: 380px;
}

.login__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
  font-size: 15px;
  font-weight: 600;
}

.login__mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  font-size: 14px;
  color: #ffffff;
  background: #8c4a2f;
}

.login__card {
  padding: 8px 12px;
}

.login__title {
  margin-bottom: 4px;
  font-size: 18px;
  font-weight: 600;
}

.login__desc {
  margin: 0 0 16px;
  font-size: 13px;
  color: #8c8c8c;
}

.login__foot {
  margin: 12px 0 0;
  font-size: 12px;
  color: #a0a0a0;
  text-align: center;
}
</style>
