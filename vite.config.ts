import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 相对路径便于静态部署到任意子目录
  base: './',
  build: {
    target: 'es2020',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
