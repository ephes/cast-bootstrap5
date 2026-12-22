import { resolve } from "path";
import { defineConfig } from "vitest/config";
import type { ViteUserConfig } from "vitest/config"

const vitestConfig: ViteUserConfig = {
  test: {
    globals: true,
    environment: "jsdom",
  },
}

export default defineConfig({
  plugins: [],
  test: vitestConfig.test,
  root: resolve("./"),
  base: "/static/",
  server: {
    host: "0.0.0.0",
    port: 5174,
    open: false,
    cors: true,
    watch: {
      usePolling: true,
    },
  },
  resolve: {
    extensions: [".js", ".json", ".ts"],
    alias: {
      "@": resolve("./src/"),
    },
  },
  build: {
    outDir: resolve("./dist"),
    assetsDir: "",
    manifest: true,
    emptyOutDir: true,
    target: "es2015",
    rollupOptions: {
      input: {
        main: resolve("./src/gallery/image-gallery-bs5.ts"),
        podlovePlayer: resolve("./src/audio/podlove-player.ts"),
        themeSwitcher: resolve("./src/theme/theme-switcher.ts"),
        scrollTop: resolve("./src/theme/scroll-top.ts"),
        pagingContentVisibility: resolve("./src/theme/paging-content-visibility.ts"),
        postLinkPrefetch: resolve("./src/theme/post-link-prefetch.ts"),
        spaHistory: resolve("./src/theme/spa-history.ts"),
        searchModal: resolve("./src/search/cast-search-modal.ts"),
        filterEnhancements: resolve("./src/filters/filter-enhancements-bootstrap.ts"),
        postContentEnhancements: resolve("./src/content/post-content-enhancements.ts"),
      },
      output: {
        chunkFileNames: undefined,
      },
    },
  },
})
