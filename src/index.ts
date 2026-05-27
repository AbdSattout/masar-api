import { createApp } from './app';

export const app = createApp();

if (import.meta.main) {
  const server = app.listen(8080);

  console.log(`🦊 Elysia is running at ${server.server?.hostname}:${server.server?.port}`);
}
