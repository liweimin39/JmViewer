<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { SectionCarousel } from './SectionCarousel.js'
import { jmApi } from '@/api/JmcomicApi.js'
import { lazyLoader } from '@/components/general/LazyLoader.js'

const props = defineProps({
  section: { type: Object, required: true },
})

const router = useRouter()
const secRef = ref(null)
let carousel = null

function displayTitle(t) {
  return t.length > 10 ? t.substring(0, 4) : t
}
const coverUrl = (id) => jmApi.getCoverImageURL(id)

/** 当前 section 是否显示"查看更多"按钮 */
function showMoreLink() {
  const t = props.section?.type
  return t === 'promote' || t === 'category_id' || t === 'not_in_category_id'
}

/** 点击"查看更多" */
function onViewMore() {
  const s = props.section
  if (!s) return
  if (s.type === 'promote') {
    router.push({ name: 'promote-section', params: { id: s.id } })
  } else if (s.type === 'category_id' || s.type === 'not_in_category_id') {
    // filter_val 为空时不携带 cid，改用 slug（可能是中文分类名）定位
    const cid = String(s.filter_val ?? '').trim()
    router.push({
      name: 'categories',
      query: {
        ...(cid ? { cid } : {}),
        ...(s.slug ? { slug: s.slug } : {}),
      },
    })
  }
}

onMounted(() => {
  carousel = new SectionCarousel()
  carousel.init(secRef.value)
  secRef.value.querySelectorAll('.cover').forEach((c) => lazyLoader.addCover(c))
})
</script>

<template>
  <div class="section">
    <div class="s-title">
      <div class="s-title-main">
        <span>{{ displayTitle(section.title) }}</span>
        <h2 class="s-sr-title">{{ section.slug }}</h2>
      </div>
      <a v-if="showMoreLink()" class="s-more" @click.prevent="onViewMore">
        查看更多 <span class="s-more-arrow">›</span>
      </a>
    </div>
    <div class="sec-comics" ref="secRef">
      <div class="sc-inner">
        <div class="comic-item" v-for="(c, i) in section.content" :key="i">
          <a class="cover" :data-id="c.id" :data-src="coverUrl(c.id)" :href="`/chapter/${c.id}`">
            <img alt="封面" />
            <div class="tags"></div>
          </a>
          <h1 class="c-title">{{ c.name }}</h1>
          <h2 class="c-sr-title">{{ c.author }}</h2>
        </div>
      </div>
    </div>
    <div class="controls">
      <div class="l-btn">⇐</div>
      <div class="r-btn">⇒</div>
    </div>
  </div>
</template>

<style scoped>
.s-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.s-title-main {
  display: flex;
  align-items: center;
  min-width: 0;
}
.s-more {
  flex: none;
  margin-left: 12px;
  font-size: 16px;
  color: var(--theme-text-weak);
  text-decoration: none;
  cursor: pointer;
  user-select: none;
  transition: color 0.2s;
}
.s-more:hover {
  color: var(--theme-primary);
}
.s-more-arrow {
  font-size: 20px;
  line-height: 1;
  margin-left: 2px;
}

/* 移动端：缩小按钮字号 */
@media screen and (max-width: 600px) {
  .s-more {
    font-size: 13px;
  }
  .s-more-arrow {
    font-size: 16px;
  }
}
</style>
