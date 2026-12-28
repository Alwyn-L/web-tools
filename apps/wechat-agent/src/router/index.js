import { createRouter, createWebHashHistory } from 'vue-router'

const routes = [
  {
    path: '/',
    name: 'dashboard',
    component: () => import('../views/DashboardView.vue'),
    meta: { title: '运行总览' }
  },
  {
    path: '/topics',
    name: 'topics',
    component: () => import('../views/TopicsView.vue'),
    meta: { title: '选题库' }
  },
  {
    path: '/drafts',
    name: 'drafts',
    component: () => import('../views/DraftsView.vue'),
    meta: { title: '草稿箱' }
  },
  {
    path: '/feishu',
    name: 'feishu',
    component: () => import('../views/FeishuView.vue'),
    meta: { title: '飞书集成' }
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('../views/SettingsView.vue'),
    meta: { title: '设置' }
  },
  {
    path: '/mock-feishu-authorize',
    name: 'mock-feishu-authorize',
    component: () => import('../views/MockFeishuAuthorizeView.vue'),
    meta: { title: '飞书授权（演示模式）', bare: true }
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    return { top: 0 }
  }
})

router.afterEach((to) => {
  document.title = to.meta?.title ? `${to.meta.title} · WeChat Agent` : 'WeChat Agent'
})

export default router
