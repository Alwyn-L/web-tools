<script setup>
const CHANNEL_ID = 'fae6244c-5432-434e-8ae3-70898b37d922'
const CHANNEL_TOKEN = 'em_nmRX9rbY0K6-Z32I2L96J6TDNqX0caDNtpllsGqNKJ0'
// 通过本站代理加载 WeKnora 嵌入页，便于统一优化内部排版样式
const embedSrc = `/embed/${CHANNEL_ID}#token=${CHANNEL_TOKEN}`
</script>

<template>
  <div class="page">
    <header class="topbar">
      <!-- 替换 public/brand/logo.jpg 即可更换公司 Logo -->
      <div class="brand-logo">
        <img src="/brand/logo.jpg" alt="公司 Logo" />
      </div>
    </header>

    <main class="embed-wrap">
      <iframe
        :src="embedSrc"
        allow="clipboard-write"
        title="智能助手"
      ></iframe>
    </main>
  </div>
</template>

<style scoped>
.page {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 20px 24px 24px;
}

.topbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  width: min(1080px, 100%);
}

.brand-logo {
  display: inline-flex;
  align-items: center;
  height: 46px;
  padding: 7px 14px;
  border: 1px solid rgba(255, 255, 255, 0.85);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 6px 20px rgba(31, 59, 122, 0.1);
  backdrop-filter: blur(10px);
}

.brand-logo img {
  display: block;
  width: auto;
  height: 100%;
}

.embed-wrap {
  position: relative;
  flex: 1 1 auto;
  width: min(1080px, 100%);
  min-height: 0;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.85);
  border-radius: 20px;
  background: #fff;
  box-shadow:
    0 1px 2px rgba(15, 23, 42, 0.04),
    0 12px 32px rgba(15, 23, 42, 0.08),
    0 32px 80px rgba(51, 112, 255, 0.12);
}

.embed-wrap::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 20px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9);
  pointer-events: none;
}

.embed-wrap iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: none;
  border-radius: 20px;
  background: #fff;
}

@media (max-width: 640px) {
  .page {
    gap: 10px;
    padding: 12px;
  }

  .brand-logo {
    height: 40px;
    padding: 6px 10px;
  }

  .embed-wrap,
  .embed-wrap::after,
  .embed-wrap iframe {
    border-radius: 14px;
  }
}
</style>
