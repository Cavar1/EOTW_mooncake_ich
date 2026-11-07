<!-- 前台首页：月饼背景铺底 + 非遗传承介绍卡 -->
<script setup lang="ts">
import { useRouter } from 'vue-router'

const router = useRouter()

function goDocs(): void {
  void router.push('/docs')
}
</script>

<template>
  <section class="home">
    <div class="home__intro fade-up">
      <h1 class="home__title">月饼的非遗传承</h1>
      <p class="home__text">
        在中秋佳节丰富多彩的传统民俗中，月饼是最具象征意义的文化符号之一。圆圆的月饼，呼应当空的圆月；甜美的滋味，又与月圆家圆人团圆的美好心情相宜。月饼是中秋不可或缺的专属味道。
      </p>
      <p class="home__text">
        而在这个网站，我们将会了解月饼的由来，如今的意义，还有如今月饼的做法。甚至可以问点有关月饼的知识。
      </p>
      <div class="home__actions">
        <button type="button" class="btn home__start" @click="goDocs">开始 &gt;</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.home {
  position: relative;
  flex: 1;
  min-height: calc(100vh - 56px);
  padding: 8vh 7vw;
  background:
    linear-gradient(90deg, rgb(30 26 18 / 55%), rgb(30 26 18 / 15%) 55%, rgb(30 26 18 / 30%)),
    url('/index/mooncake_bg.jpg') center / cover no-repeat;
}

.home__intro {
  max-width: 460px;
  padding: 40px 44px;
  background: rgb(43 38 28 / 72%);
  border-radius: var(--radius);
  color: #f4ecd9;
}

.home__title {
  margin: 0 0 22px;
  font-size: 34px;
  letter-spacing: 2px;
}

.home__text {
  margin: 0 0 14px;
  font-size: 15px;
  line-height: 1.9;
}

.home__actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 28px;
}

.home__start {
  min-width: 120px;
  padding: 10px 28px;
  font-size: 16px;
  font-weight: 600;
  color: #3a2c10;
  background: #f2c94c;
}

.home__start:hover {
  color: #3a2c10;
  background: #f7d66e;
}
</style>
