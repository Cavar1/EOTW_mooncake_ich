<!-- 智能问答页：左侧会话列表 + 右侧流式 Markdown 对话 -->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import MarkdownRender from 'markstream-vue'
import 'markstream-vue/index.css'
import BaseDialog from '../components/BaseDialog.vue'
import BaseSpinner from '../components/BaseSpinner.vue'
import { useAuthStore } from '../stores/auth'
import { useChatStore } from '../stores/chat'
import type { ChatMessage } from '@mooncake/shared'

/** 单条提问字数上限（对齐后端） */
const QUESTION_MAX_LENGTH = 2000

const authStore = useAuthStore()
const chatStore = useChatStore()

const draft = ref('')
const sidebarOpen = ref(false)
const scroller = ref<HTMLElement | null>(null)

const currentTitle = computed(() => chatStore.currentSession?.title ?? '智能问答')

const questionLength = computed(() => draft.value.length)
const questionAtLimit = computed(() => questionLength.value >= QUESTION_MAX_LENGTH)

/** 发送按钮禁用时的原因，贴着输入区展示 */
const sendHint = computed(() => {
  if (!authStore.loggedIn) return '请先登录后再提问'
  if (chatStore.currentSessionId == null) return '请先选择或新建会话'
  if (chatStore.currentSession?.banned) return '会话已终止，请新建会话'
  if (chatStore.streaming) return '正在回答，请稍候'
  return ''
})

/** 新建按钮禁用时的原因 */
const newSessionHint = computed(() => {
  if (!authStore.loggedIn) return '请先登录'
  if (chatStore.streaming) return '回答进行中，暂不能新建会话'
  return '新建一个会话'
})

const canSend = computed(
  () =>
    authStore.loggedIn &&
    chatStore.currentSessionId != null &&
    !chatStore.currentSession?.banned &&
    !chatStore.streaming &&
    !chatStore.loadingSession &&
    draft.value.trim().length > 0,
)

/** 进行中且正文为空时按阶段给出提示（不展示思维链与工具过程） */
const phaseText = computed(() => {
  if (chatStore.phase === 'thinking') return '想一下…'
  if (chatStore.phase === 'tool') return '看看文章…'
  return '正在回答…'
})

const tailSignature = computed(() => {
  const last = chatStore.messages[chatStore.messages.length - 1]
  return `${chatStore.currentSessionId}:${chatStore.messages.length}:${last?.content.length ?? 0}:${
    chatStore.streaming ? 1 : 0
  }`
})

watch(tailSignature, () => {
  void nextTick(() => {
    const element = scroller.value
    if (element) element.scrollTop = element.scrollHeight
  })
})

watch(
  () => authStore.loggedIn,
  (loggedIn) => {
    if (loggedIn) {
      void chatStore.loadSessions()
    } else {
      chatStore.reset()
    }
  },
  { immediate: true },
)

function isStreamingMessage(message: ChatMessage): boolean {
  return message.role === 'assistant' && message.status === 'streaming'
}

async function onSelectSession(id: number): Promise<void> {
  sidebarOpen.value = false
  await chatStore.selectSession(id)
}

async function onCreateSession(): Promise<void> {
  sidebarOpen.value = false
  await chatStore.createSession()
}

/** 拒绝弹窗确认：会话已终止时直接新建会话继续 */
async function onRejectionConfirm(): Promise<void> {
  if (chatStore.rejection?.kind === 'banned') {
    await chatStore.createSession()
  }
}

async function onSend(): Promise<void> {
  if (!canSend.value) return
  const content = draft.value.trim()
  draft.value = ''
  const accepted = await chatStore.sendMessage(content)
  if (!accepted) {
    draft.value = content
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.isComposing) {
    return
  }
  event.preventDefault()
  void onSend()
}
</script>

<template>
  <div class="chat fade-up">
    <aside class="chat__sidebar" :class="{ 'chat__sidebar--open': sidebarOpen }">
      <div class="chat__sidebar-head">
        <h2 class="chat__sidebar-title">对话</h2>
        <button
          type="button"
          class="chat__new"
          :disabled="!authStore.loggedIn || chatStore.streaming"
          :title="newSessionHint"
          @click="onCreateSession"
        >
          新建
        </button>
      </div>
      <p v-if="chatStore.loadingSessions" class="chat__sidebar-hint">加载中…</p>
      <ul v-else-if="chatStore.sessions.length > 0" class="chat__session-list">
        <li v-for="session in chatStore.sessions" :key="session.id">
          <button
            type="button"
            class="chat__session"
            :class="{ 'chat__session--active': session.id === chatStore.currentSessionId }"
            @click="onSelectSession(session.id)"
          >
            {{ session.title }}
          </button>
        </li>
      </ul>
      <p v-else class="chat__sidebar-hint">暂无会话</p>
    </aside>

    <section class="chat__main">
      <div v-if="!authStore.loggedIn" class="chat__login">
        <img class="chat__login-icon" src="/mooncake_dish.svg" alt="" aria-hidden="true" />
        <h1 class="chat__login-title">智能问答</h1>
        <p class="chat__login-text">请先登录后再提问，点击右上角用户入口即可登录。</p>
      </div>

      <template v-else>
        <header class="chat__topbar">
          <button
            type="button"
            class="chat__toggle"
            :aria-expanded="sidebarOpen"
            @click="sidebarOpen = !sidebarOpen"
          >
            会话
          </button>
          <span class="chat__topbar-title">{{ currentTitle }}</span>
        </header>

        <div ref="scroller" class="chat__scroll">
          <div v-if="chatStore.loadingSession" class="chat__state">
            <BaseSpinner label="正在加载对话…" />
          </div>

          <p v-else-if="!chatStore.currentSessionId" class="chat__state">
            请在左侧选择会话，或新建一个会话开始提问。
          </p>

          <p v-else-if="chatStore.messages.length === 0" class="chat__state">聊聊月饼跟中秋节...</p>

          <div v-else class="chat__messages">
            <div
              v-for="message in chatStore.messages"
              :key="`${message.id}-${message.role}`"
              class="chat__message"
              :class="`chat__message--${message.role}`"
            >
              <div class="chat__bubble">
                <template v-if="message.role === 'user'">{{ message.content }}</template>
                <template v-else-if="message.content">
                  <MarkdownRender
                    :content="message.content"
                    :final="!isStreamingMessage(message)"
                  />
                </template>
                <template v-else-if="isStreamingMessage(message)">
                  <span class="chat__phase">{{ phaseText }}</span>
                </template>
                <template v-else>
                  <span class="chat__phase">（思索了一下...）</span>
                </template>
              </div>
            </div>
          </div>
        </div>

        <footer class="chat__composer">
          <p v-if="chatStore.currentSession?.banned" class="chat__notice" role="alert">
            该会话已终止，请新建会话继续提问。
            <button type="button" class="chat__notice-action" @click="onCreateSession">
              新建会话
            </button>
          </p>
          <textarea
            v-model="draft"
            class="chat__input"
            rows="3"
            placeholder="问问月饼或中秋的事…"
            :maxlength="QUESTION_MAX_LENGTH"
            :disabled="
              chatStore.streaming ||
              chatStore.currentSessionId == null ||
              chatStore.currentSession?.banned
            "
            @keydown="onKeydown"
          ></textarea>
          <div class="chat__composer-foot">
            <span class="chat__tip" :class="{ 'chat__tip--warn': questionAtLimit || sendHint }">
              <template v-if="questionAtLimit">已达 {{ QUESTION_MAX_LENGTH }} 字上限</template>
              <template v-else-if="sendHint">{{ sendHint }}</template>
              <template v-else-if="questionLength > 0">
                {{ questionLength }} / {{ QUESTION_MAX_LENGTH }} 字
              </template>
              <template v-else>Ctrl / ⌘ + Enter 发送</template>
            </span>
            <button
              type="button"
              class="btn chat__send"
              :disabled="!canSend"
              :title="sendHint"
              @click="onSend"
            >
              {{ chatStore.streaming ? '正在回答…' : '发送' }}
            </button>
          </div>
        </footer>

        <BaseDialog
          :visible="chatStore.rejection != null"
          :preset="chatStore.rejection?.kind === 'banned' ? 'confirm' : 'tip'"
          :title="chatStore.rejection?.title ?? ''"
          :message="chatStore.rejection?.message ?? ''"
          :confirm-text="chatStore.rejection?.kind === 'banned' ? '新建会话' : '知道了'"
          cancel-text="暂不"
          @confirm="onRejectionConfirm"
          @cancel="chatStore.clearRejection()"
          @update:visible="chatStore.clearRejection()"
        />
      </template>
    </section>
  </div>
</template>

<style scoped>
.chat {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
}

.chat__sidebar {
  width: 240px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  padding: 18px 12px;
  background: var(--color-sidebar);
  border-right: 1px solid var(--color-border);
  overflow-y: auto;
  scrollbar-color: var(--color-text-muted) var(--color-sidebar);
}

.chat__sidebar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 6px 12px;
}

.chat__sidebar-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.chat__new {
  padding: 4px 12px;
  font-size: 13px;
  color: var(--color-accent-dark);
  background: var(--color-primary);
  border: none;
  border-radius: var(--radius);
  cursor: pointer;
}

.chat__new:hover:not(:disabled) {
  color: #fff;
  background: var(--color-primary-deep);
}

.chat__new:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.chat__session-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.chat__session {
  display: block;
  width: 100%;
  padding: 9px 12px;
  font-size: 14px;
  text-align: left;
  color: var(--color-text-muted);
  background: transparent;
  border: none;
  border-radius: var(--radius);
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background var(--duration) var(--ease);
}

.chat__session:hover {
  background: rgb(61 54 41 / 8%);
}

.chat__session--active {
  color: var(--color-text);
  background: rgb(61 54 41 / 12%);
}

.chat__sidebar-hint {
  margin: 4px 12px;
  font-size: 13px;
  color: var(--color-text-muted);
}

.chat__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.chat__topbar {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 12px;
  height: 48px;
  padding: 0 24px;
  border-bottom: 1px solid var(--color-border);
}

.chat__toggle {
  display: none;
  padding: 4px 10px;
  font-size: 13px;
  color: var(--color-text-muted);
  background: transparent;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  cursor: pointer;
}

.chat__topbar-title {
  font-size: 15px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat__scroll {
  flex: 1;
  min-height: 0;
  padding: 24px;
  overflow-y: auto;
  scrollbar-color: var(--color-text-muted) var(--color-bg);
}

.chat__notice {
  max-width: 760px;
  margin: 0 auto 16px;
  padding: 9px 14px;
  font-size: 13px;
  color: #8a3d22;
  background: #fbece4;
  border: 1px solid #f0d0c0;
  border-radius: var(--radius);
}

/* 终止提示旁的直接操作入口 */
.chat__notice-action {
  margin-left: 8px;
  padding: 0;
  font-size: 13px;
  color: #8a3d22;
  background: transparent;
  border: none;
  text-decoration: underline;
  cursor: pointer;
}

.chat__state {
  display: flex;
  justify-content: center;
  padding-top: 48px;
  color: var(--color-text-muted);
  text-align: center;
}

.chat__messages {
  max-width: 760px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.chat__message {
  display: flex;
}

.chat__message--user {
  justify-content: flex-end;
}

.chat__message--assistant {
  justify-content: flex-start;
}

.chat__bubble {
  max-width: 78%;
  padding: 10px 16px;
  font-size: 14px;
  line-height: 1.75;
  border-radius: var(--radius);
}

.chat__message--user .chat__bubble {
  color: #3a2c10;
  background: var(--color-primary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.chat__message--assistant .chat__bubble {
  width: 100%;
  color: var(--color-text);
  background: var(--color-card);
  border: 1px solid var(--color-border);
}

.chat__phase {
  color: var(--color-text-muted);
  font-size: 13px;
}

.chat__composer {
  flex-shrink: 0;
  padding: 12px 24px 16px;
  border-top: 1px solid var(--color-border);
}

.chat__input {
  display: block;
  width: 100%;
  max-width: 760px;
  min-height: 72px;
  margin: 0 auto;
  padding: 10px 12px;
  font-family: inherit;
  font-size: 14px;
  line-height: 1.6;
  color: var(--color-text);
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  resize: none;
}

.chat__input:focus {
  outline: none;
  border-color: var(--color-primary-deep);
}

.chat__input:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.chat__composer-foot {
  max-width: 760px;
  margin: 8px auto 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.chat__tip {
  font-size: 12px;
  color: var(--color-text-muted);
}

/* 禁用原因 / 字数达到上限时的强调色 */
.chat__tip--warn {
  color: #b4552d;
}

.chat__send {
  min-width: 96px;
}

.chat__login {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 48px 24px;
  text-align: center;
}

.chat__login-icon {
  width: 120px;
  height: 120px;
  margin-bottom: 8px;
}

.chat__login-title {
  margin: 0;
  font-size: 24px;
}

.chat__login-text {
  margin: 0;
  color: var(--color-text-muted);
}

@media (max-width: 760px) {
  .chat {
    position: relative;
  }

  .chat__toggle {
    display: block;
  }

  .chat__sidebar {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 10;
    transform: translateX(-100%);
    transition: transform var(--duration) var(--ease);
  }

  .chat__sidebar--open {
    transform: none;
    box-shadow: 4px 0 18px rgb(61 54 41 / 12%);
  }

  .chat__scroll {
    padding: 16px;
  }

  .chat__composer {
    padding: 10px 16px 14px;
  }

  .chat__bubble {
    max-width: 88%;
  }
}
</style>
