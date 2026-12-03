import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import AdminView from '../views/AdminView.vue'
import RulesView from '../views/RulesView.vue'
import StatisticsView from '../views/StatisticsView.vue'
import FeedView from '../views/FeedView.vue'
import PortSarimView from '../views/PortSarimView.vue'

const routes = [
    { path: '/', name: 'Home', component: HomeView },
    // Tasks live in the Live Feed now; old links land on the board.
    { path: '/tasks', redirect: '/' },
    { path: '/challenges', redirect: '/' },
    { path: '/port-sarim', name: 'PortSarim', component: PortSarimView },
    { path: '/rules', name: 'Rules', component: RulesView },
    { path: '/stats', name: 'Statistics', component: StatisticsView },
    // Not in the nav: organisers go here directly.
    { path: '/admin', name: 'Admin', component: AdminView },
    // Standalone pop-out feed window — no nav chrome, no board, no sound.
    { path: '/feed', name: 'Feed', component: FeedView, meta: { bare: true } },
    // Dev only: the OSRS character renderer on its own. Lazy, so three.js stays out of the main bundle.
    ...(import.meta.env.DEV
        ? [{ path: '/characters', name: 'CharactersLab', component: () => import('../views/CharactersLabView.vue') }]
        : []),
]

const router = createRouter({
    history: createWebHistory(),
    routes,
})

export default router
