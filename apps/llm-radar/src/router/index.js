import { createRouter, createWebHashHistory } from 'vue-router'
import OverviewView from '../views/OverviewView.vue'
import CountriesView from '../views/CountriesView.vue'
import BenchmarksView from '../views/BenchmarksView.vue'
import CapabilitiesView from '../views/CapabilitiesView.vue'

/**
 * 基础路由结构：采用 Hash 模式，静态部署无需服务端 rewrite 配置。
 * 四个视图分别对应：全景总览、国家分类、模型测评分类、综合能力分类。
 */
export const routes = [
  {
    path: '/',
    name: 'overview',
    component: OverviewView,
    meta: { title: '全景总览', navLabel: '全景总览' }
  },
  {
    path: '/countries',
    name: 'countries',
    component: CountriesView,
    meta: { title: '国家分类', navLabel: '国家分类' }
  },
  {
    path: '/benchmarks',
    name: 'benchmarks',
    component: BenchmarksView,
    meta: { title: '模型测评', navLabel: '模型测评' }
  },
  {
    path: '/capabilities',
    name: 'capabilities',
    component: CapabilitiesView,
    meta: { title: '综合能力', navLabel: '综合能力' }
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior() {
    return { top: 0, behavior: 'smooth' }
  }
})

router.afterEach((to) => {
  document.title = `${to.meta.title || '大模型洞察'} · LLM Radar`
})

export default router
