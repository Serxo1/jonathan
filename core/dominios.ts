/**
 * Páginas que um agente pode abrir. Quem lê o projeto não pode abrir um endereço qualquer:
 * um texto malicioso poderia mandá-lo visitar um site levando o seu código na URL.
 * Fora desta lista ele ainda pesquisa e lê os resumos da busca.
 */
export const DOMINIOS = [
  'github.com', 'docs.github.com', 'raw.githubusercontent.com', 'www.npmjs.com', 'pypi.org', 'developer.mozilla.org', 'nodejs.org', 'www.python.org', 'docs.python.org', 'www.typescriptlang.org',
  'react.dev', 'nextjs.org', 'vite.dev', 'vuejs.org', 'svelte.dev', 'astro.build', 'docs.astro.build', 'expo.dev', 'docs.expo.dev', 'reactnative.dev', 'tailwindcss.com',
  'fastapi.tiangolo.com', 'docs.djangoproject.com', 'www.djangoproject.com', 'docs.nestjs.com', 'hono.dev', 'www.electronjs.org',
  'vercel.com', 'docs.netlify.com', 'www.netlify.com', 'developers.cloudflare.com', 'www.cloudflare.com', 'render.com', 'docs.render.com', 'railway.com', 'docs.railway.com', 'fly.io',
  'aws.amazon.com', 'docs.aws.amazon.com', 'cloud.google.com', 'firebase.google.com', 'azure.microsoft.com', 'learn.microsoft.com', 'www.digitalocean.com', 'docs.digitalocean.com', 'docs.hetzner.com', 'www.hetzner.com',
  'supabase.com', 'neon.com', 'www.postgresql.org', 'www.sqlite.org', 'redis.io', 'www.mongodb.com', 'turso.tech', 'planetscale.com', 'www.prisma.io', 'orm.drizzle.team',
  'clerk.com', 'auth0.com', 'www.better-auth.com', 'docs.stripe.com', 'stripe.com', 'resend.com', 'sentry.io', 'docs.sentry.io', 'posthog.com', 'opentelemetry.io', 'grafana.com',
  'www.docker.com', 'docs.docker.com', 'kubernetes.io', 'webkit.org', 'web.dev', 'developer.apple.com', 'developer.android.com', 'owasp.org', 'cheatsheetseries.owasp.org',
  'docs.langchain.com', 'www.langchain.com', 'ai-sdk.dev', 'modelcontextprotocol.io', 'agentskills.io', 'platform.claude.com', 'code.claude.com', 'www.anthropic.com', 'ai.google.dev', 'developers.openai.com', 'platform.openai.com', 'api-docs.deepseek.com', 'docs.ollama.com',
];
