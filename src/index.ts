import { createApp } from './app';

if (import.meta.main) {
  const server = createApp().listen(8080);

  console.log(`🦊 Elysia is running at ${server.server?.hostname}:${server.server?.port}`);
}
